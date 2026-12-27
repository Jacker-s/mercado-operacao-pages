import {
  state,
  productStock,
  productPackSummary,
  isPromotionActive,
} from "../core/store.js";
import { fmt, h, productVisual } from "../core/utils.js";
import { persist, enrichCatalogProducts } from "../core/api.js";
import { icon } from "../core/icons.js";

export function renderProducts(container, ctx) {
  let search = "";
  let catFilter = "";

  const draw = () => {
    const cats = [
      ...new Set(state.products.map((p) => p.cat).filter(Boolean)),
    ].sort((a, b) => a.localeCompare(b, "pt-BR"));
    const q = search.trim().toLocaleLowerCase("pt-BR");

    const shown = state.products
      .map((p, index) => ({ p, index }))
      .filter(
        ({ p }) =>
          (!catFilter || p.cat === catFilter) &&
          (!q ||
            [p.name, p.sku, p.cat, p.brand, p.packBarcode, p.unitBarcode].some(
              (v) =>
                String(v || "")
                  .toLocaleLowerCase("pt-BR")
                  .includes(q),
            )),
      );

    container.innerHTML = `
      <div class="toolbar">
        <div class="toolbar-group">
          <div class="search-box">
            ${icon("search", 16)}
            <input type="search" id="prod-search" placeholder="Buscar produto, SKU ou EAN..." value="${h(search)}" />
          </div>
          <select id="prod-cat" style="width:auto">
            <option value="">Todas as categorias</option>
            ${cats.map((c) => `<option value="${h(c)}" ${catFilter === c ? "selected" : ""}>${h(c)}</option>`).join("")}
          </select>
        </div>
        <div class="toolbar-group">
          <button class="btn" id="prod-enrich-btn">${icon("refresh", 15)} Atualizar Catálogo</button>
          <button class="btn ai" id="prod-ai-btn">${icon("sparkles", 15)} IA Produtos</button>
          <button class="btn primary" id="prod-new-btn">${icon("plus", 16)} Novo Produto</button>
        </div>
      </div>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Produto</th>
              <th>SKU / Código</th>
              <th>Categoria</th>
              <th>Custo</th>
              <th>Venda</th>
              <th>Estoque</th>
              <th>Ações</th>
            </tr>
          </thead>
          <tbody>
            ${
              shown.length
                ? shown
                    .map(({ p, index }) => {
                      const stock = productStock(p);
                      const low = stock <= Number(p.min || 0);
                      const promo = isPromotionActive(p);
                      const unit =
                        p.linkedPackSku || Number(p.packQty) > 1
                          ? "un."
                          : p.unit || "un.";
                      return `
                        <tr>
                          <td>
                            <div class="product-cell">
                              <span class="product-thumb">${productVisual(p)}</span>
                              <div>
                                <span class="product-title">${h(p.name)}</span>
                                ${productPackSummary(p)}
                              </div>
                            </div>
                          </td>
                          <td class="mono">${h(p.sku || "—")}</td>
                          <td>${h(p.cat || "Outros")}</td>
                          <td class="mono">${fmt(p.cost)}</td>
                          <td class="mono">
                            <strong>${fmt(p.price)}</strong>
                            ${promo ? `<br><span class="pill pill-warn">Promo ${fmt(p.promoPrice)}</span>` : ""}
                          </td>
                          <td>
                            <span class="pill ${stock <= 0 ? "pill-low" : low ? "pill-warn" : "pill-ok"}">
                              ${stock} ${h(unit)}
                            </span>
                          </td>
                          <td>
                            <div class="toolbar-group" style="gap:6px">
                              <button class="btn sm" data-edit="${index}" title="Editar">${icon("edit", 13)}</button>
                              <button class="btn sm" data-promo="${index}" title="Promoção">${icon("tag", 13)}</button>
                              <button class="btn sm danger" data-del="${index}" title="Remover">${icon("trash", 13)}</button>
                            </div>
                          </td>
                        </tr>
                      `;
                    })
                    .join("")
                : `<tr><td colspan="7" class="empty-state">Nenhum produto encontrado.</td></tr>`
            }
          </tbody>
        </table>
      </div>
    `;

    container.querySelector("#prod-search")?.addEventListener("input", (e) => {
      search = e.target.value;
      draw();
      const inp = container.querySelector("#prod-search");
      if (inp) {
        inp.focus();
        inp.setSelectionRange(inp.value.length, inp.value.length);
      }
    });
    container.querySelector("#prod-cat")?.addEventListener("change", (e) => {
      catFilter = e.target.value;
      draw();
    });
    container.querySelector("#prod-new-btn")?.addEventListener("click", () => {
      ctx.modals.openProductModal();
    });
    container.querySelector("#prod-ai-btn")?.addEventListener("click", () => {
      ctx.modals.openProductAI();
    });
    container.querySelector("#prod-enrich-btn")?.addEventListener("click", async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = "Atualizando…";
      try {
        const res = await enrichCatalogProducts((done, total) => {
          btn.textContent = `Atualizando ${done}/${total}`;
        });
        ctx.toast(
          res.updated
            ? `${res.updated} produto(s) atualizado(s) com o catálogo!`
            : "Nenhuma atualização nova encontrada.",
        );
        draw();
      } finally {
        btn.disabled = false;
      }
    });
    container.querySelectorAll("[data-edit]").forEach((btn) => {
      btn.addEventListener("click", () =>
        ctx.modals.openProductModal(Number(btn.dataset.edit)),
      );
    });
    container.querySelectorAll("[data-promo]").forEach((btn) => {
      btn.addEventListener("click", () =>
        ctx.modals.openPromotionModal(Number(btn.dataset.promo)),
      );
    });
    container.querySelectorAll("[data-del]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const idx = Number(btn.dataset.del);
        if (!confirm("Remover este produto do catálogo?")) return;
        const removed = state.products[idx];
        state.products.splice(idx, 1);
        if (removed && !removed.linkedPackSku) {
          for (let i = state.products.length - 1; i >= 0; i--) {
            if (state.products[i].linkedPackSku === removed.sku) {
              state.products.splice(i, 1);
            }
          }
        }
        await persist("products", state.products);
        ctx.toast("Produto removido");
        draw();
      });
    });
  };

  draw();
}
