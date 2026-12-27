import { state } from "../core/store.js";
import { h, validBrandColor } from "../core/utils.js";
import { persist } from "../core/api.js";
import { icon } from "../core/icons.js";

export function renderSettings(container, ctx) {
  const b = state.business || {};
  const gtinKey = localStorage.getItem("mc-gtin-api-key") || "";

  container.innerHTML = `
    <div class="settings-grid">
      <div class="card">
        <div class="card-head">
          <div>
            <h3>Dados da Loja</h3>
            <p>Informações exibidas no sistema e nos cupons</p>
          </div>
        </div>
        <form id="set-profile-form">
          <div class="field">
            <label>Nome do Mercado / Loja *</label>
            <input id="set-name" value="${h(b.name || "")}" required />
          </div>
          <div class="field-grid-2">
            <div class="field">
              <label>CNPJ / CPF</label>
              <input id="set-cnpj" value="${h(b.cnpj || "")}" />
            </div>
            <div class="field">
              <label>Telefone / WhatsApp</label>
              <input id="set-phone" value="${h(b.phone || "")}" />
            </div>
          </div>
          <div class="field">
            <label>Endereço</label>
            <input id="set-addr" value="${h(b.address || "")}" />
          </div>
          <button type="submit" class="btn primary">${icon("check", 16)} Salvar Dados da Loja</button>
        </form>
      </div>

      <div class="card">
        <div class="card-head">
          <div>
            <h3>Identidade Visual & Tema</h3>
            <p>Cor principal da marca, logo e modo claro/escuro</p>
          </div>
        </div>
        <div class="field">
          <label>Cor principal da marca</label>
          <div class="toolbar-group">
            <input type="color" id="set-brand-color" value="${validBrandColor(b.brandColor)}" style="width:54px;height:40px;padding:3px" />
            <input type="text" id="set-brand-hex" value="${validBrandColor(b.brandColor)}" style="width:120px" class="mono" />
            <button type="button" class="btn" id="set-brand-save">Aplicar Cor</button>
          </div>
        </div>
        <div class="field">
          <label>Logo da Loja (PNG/JPG/SVG)</label>
          <input type="file" id="set-brand-logo" accept="image/*" />
          <div class="toolbar-group" style="margin-top:6px">
            <button type="button" class="btn sm danger" id="set-brand-clear">Remover Logo</button>
          </div>
        </div>
        <div class="field">
          <label>Tema da Interface</label>
          <div class="toolbar-group">
            <button type="button" class="btn ${state.appearance.theme === "light" ? "primary" : ""}" id="set-theme-light">${icon("sun", 15)} Claro</button>
            <button type="button" class="btn ${state.appearance.theme === "dark" ? "primary" : ""}" id="set-theme-dark">${icon("moon", 15)} Escuro</button>
          </div>
        </div>
        <div class="field" style="margin-bottom:0">
          <label>Tamanho das Letras e Interface</label>
          <div class="seg-tabs">
            ${[
              [0.9, "Compacto"],
              [1, "Padrão"],
              [1.12, "Grande"],
              [1.25, "Extra Grande"],
            ]
              .map(
                ([val, label]) =>
                  `<button type="button" class="seg-tab ${(Number(state.appearance.scale) || 1) === val ? "active" : ""}" data-set-scale="${val}">${label}</button>`,
              )
              .join("")}
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <div>
            <h3>Consulta GTIN / Código de Barras</h3>
            <p>Chave opcional da API Kodebar (salva apenas neste PC)</p>
          </div>
        </div>
        <div class="field">
          <label>Chave API Kodebar (X-API-Key)</label>
          <input id="set-gtin-key" type="password" value="${h(gtinKey)}" placeholder="Opcional" />
        </div>
        <button type="button" class="btn primary" id="set-gtin-save">Salvar Chave GTIN</button>
      </div>
    </div>
  `;

  container.querySelector("#set-profile-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    state.business = {
      ...state.business,
      name: container.querySelector("#set-name").value.trim() || "Mercado Operação",
      cnpj: container.querySelector("#set-cnpj").value.trim(),
      phone: container.querySelector("#set-phone").value.trim(),
      address: container.querySelector("#set-addr").value.trim(),
    };
    await persist("business", state.business);
    ctx.applyBranding();
    ctx.toast("Dados da loja salvos e sincronizados!");
  });

  const colorInp = container.querySelector("#set-brand-color");
  const hexInp = container.querySelector("#set-brand-hex");
  colorInp?.addEventListener("input", () => (hexInp.value = colorInp.value));
  hexInp?.addEventListener("input", () => {
    if (/^#[0-9a-f]{6}$/i.test(hexInp.value)) colorInp.value = hexInp.value;
  });

  container.querySelector("#set-brand-save")?.addEventListener("click", async () => {
    state.business = {
      ...state.business,
      brandColor: validBrandColor(hexInp.value),
    };
    await persist("business", state.business);
    ctx.applyBranding();
    ctx.toast("Cor da marca atualizada!");
  });

  container.querySelector("#set-brand-logo")?.addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      state.business = { ...state.business, brandLogo: String(reader.result || "") };
      await persist("business", state.business);
      ctx.applyBranding();
      ctx.toast("Logo atualizada!");
    };
    reader.readAsDataURL(file);
  });

  container.querySelector("#set-brand-clear")?.addEventListener("click", async () => {
    state.business = { ...state.business, brandLogo: "" };
    await persist("business", state.business);
    ctx.applyBranding();
    ctx.toast("Logo removida");
  });

  container.querySelector("#set-theme-light")?.addEventListener("click", () => {
    ctx.setTheme("light");
    renderSettings(container, ctx);
  });
  container.querySelector("#set-theme-dark")?.addEventListener("click", () => {
    ctx.setTheme("dark");
    renderSettings(container, ctx);
  });

  container.querySelectorAll("[data-set-scale]").forEach((btn) => {
    btn.addEventListener("click", () => {
      ctx.setScale(Number(btn.dataset.setScale));
      renderSettings(container, ctx);
      ctx.toast("Tamanho da interface atualizado!");
    });
  });

  container.querySelector("#set-gtin-save")?.addEventListener("click", () => {
    const val = container.querySelector("#set-gtin-key").value.trim();
    if (val) localStorage.setItem("mc-gtin-api-key", val);
    else localStorage.removeItem("mc-gtin-api-key");
    ctx.toast(val ? "Chave GTIN salva neste dispositivo" : "Chave GTIN removida");
  });
}
