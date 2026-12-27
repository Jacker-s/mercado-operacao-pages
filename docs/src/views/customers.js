import { state, customerDebt, getCustomerSales } from "../core/store.js";
import { fmt, h } from "../core/utils.js";
import { persist } from "../core/api.js";
import { icon } from "../core/icons.js";

export function renderCustomers(container, ctx) {
  let search = "";

  const draw = () => {
    const q = search.trim().toLocaleLowerCase("pt-BR");
    const list = state.customers
      .map((c, index) => ({ c, index }))
      .filter(
        ({ c }) =>
          !q ||
          [c.name, c.cpf, c.phone].some((v) =>
            String(v || "")
              .toLocaleLowerCase("pt-BR")
              .includes(q),
          ),
      );

    const totalReceivable = state.customers.reduce(
      (s, c) => s + customerDebt(c),
      0,
    );

    container.innerHTML = `
      <div class="toolbar">
        <div class="toolbar-group">
          <div class="search-box">
            ${icon("search", 16)}
            <input type="search" id="cust-search" placeholder="Buscar cliente, CPF ou telefone..." value="${h(search)}" />
          </div>
          <span class="pill ${totalReceivable > 0 ? "pill-warn" : "pill-ok"}">
            Fiado em aberto: <span class="mono">${fmt(totalReceivable)}</span>
          </span>
        </div>
        <button class="btn primary" id="cust-new-btn">${icon("plus", 16)} Novo Cliente</button>
      </div>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Cliente</th>
              <th>CPF</th>
              <th>Telefone</th>
              <th>Compras</th>
              <th>Saldo Fiado</th>
              <th>Ações</th>
            </tr>
          </thead>
          <tbody>
            ${
              list.length
                ? list
                    .map(({ c, index }) => {
                      const debt = customerDebt(c);
                      const count = getCustomerSales(c).length;
                      return `
                        <tr>
                          <td><strong>${h(c.name)}</strong></td>
                          <td class="mono">${h(c.cpf || "—")}</td>
                          <td class="mono">${h(c.phone || "—")}</td>
                          <td>${count} venda(s)</td>
                          <td class="mono">
                            <span class="pill ${debt > 0 ? "pill-warn" : "pill-ok"}">${fmt(debt)}</span>
                          </td>
                          <td>
                            <div class="toolbar-group" style="gap:6px">
                              <button class="btn sm" data-cust-view="${index}">${icon("eye", 13)} Detalhes</button>
                              <button class="btn sm danger" data-cust-del="${index}">${icon("trash", 13)}</button>
                            </div>
                          </td>
                        </tr>
                      `;
                    })
                    .join("")
                : `<tr><td colspan="6" class="empty-state">Nenhum cliente cadastrado.</td></tr>`
            }
          </tbody>
        </table>
      </div>
    `;

    container.querySelector("#cust-search")?.addEventListener("input", (e) => {
      search = e.target.value;
      draw();
      const inp = container.querySelector("#cust-search");
      if (inp) {
        inp.focus();
        inp.setSelectionRange(inp.value.length, inp.value.length);
      }
    });
    container.querySelector("#cust-new-btn")?.addEventListener("click", () => {
      ctx.modals.openCustomerModal();
    });
    container.querySelectorAll("[data-cust-view]").forEach((btn) => {
      btn.addEventListener("click", () => {
        ctx.modals.openCustomerDetailsModal(Number(btn.dataset.custView));
      });
    });
    container.querySelectorAll("[data-cust-del]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!confirm("Remover este cliente?")) return;
        state.customers.splice(Number(btn.dataset.custDel), 1);
        await persist("customers", state.customers);
        ctx.toast("Cliente removido");
        draw();
      });
    });
  };

  draw();
}
