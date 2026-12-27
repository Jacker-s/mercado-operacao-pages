import { state } from "../core/store.js";
import { h } from "../core/utils.js";
import { persist } from "../core/api.js";
import { icon } from "../core/icons.js";

export function renderSuppliers(container, ctx) {
  let search = "";

  const draw = () => {
    const q = search.trim().toLocaleLowerCase("pt-BR");
    const list = state.suppliers
      .map((s, index) => ({ s, index }))
      .filter(
        ({ s }) =>
          !q ||
          [s.name, s.cnpj, s.phone, s.category].some((v) =>
            String(v || "")
              .toLocaleLowerCase("pt-BR")
              .includes(q),
          ),
      );

    container.innerHTML = `
      <div class="toolbar">
        <div class="search-box">
          ${icon("search", 16)}
          <input type="search" id="sup-search" placeholder="Buscar fornecedor..." value="${h(search)}" />
        </div>
        <button class="btn primary" id="sup-new-btn">${icon("plus", 16)} Novo Fornecedor</button>
      </div>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Fornecedor</th>
              <th>CNPJ / CPF</th>
              <th>Telefone</th>
              <th>Categoria</th>
              <th>Ações</th>
            </tr>
          </thead>
          <tbody>
            ${
              list.length
                ? list
                    .map(
                      ({ s, index }) => `
                  <tr>
                    <td><strong>${h(s.name)}</strong></td>
                    <td class="mono">${h(s.cnpj || "—")}</td>
                    <td class="mono">${h(s.phone || "—")}</td>
                    <td>${h(s.category || "—")}</td>
                    <td>
                      <button class="btn sm danger" data-sup-del="${index}">${icon("trash", 13)}</button>
                    </td>
                  </tr>
                `,
                    )
                    .join("")
                : `<tr><td colspan="5" class="empty-state">Nenhum fornecedor cadastrado.</td></tr>`
            }
          </tbody>
        </table>
      </div>
    `;

    container.querySelector("#sup-search")?.addEventListener("input", (e) => {
      search = e.target.value;
      draw();
      const inp = container.querySelector("#sup-search");
      if (inp) {
        inp.focus();
        inp.setSelectionRange(inp.value.length, inp.value.length);
      }
    });
    container.querySelector("#sup-new-btn")?.addEventListener("click", () => {
      ctx.modals.openSupplierModal();
    });
    container.querySelectorAll("[data-sup-del]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!confirm("Remover este fornecedor?")) return;
        state.suppliers.splice(Number(btn.dataset.supDel), 1);
        await persist("suppliers", state.suppliers);
        ctx.toast("Fornecedor removido");
        draw();
      });
    });
  };

  draw();
}
