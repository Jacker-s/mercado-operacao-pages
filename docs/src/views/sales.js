import { state } from "../core/store.js";
import { fmt, h, localDateKey, formatDateTime } from "../core/utils.js";
import { icon } from "../core/icons.js";

export function renderSales(container, ctx) {
  const knownOps = new Map([["admin", "Administrador"]]);
  state.operators.forEach((o) => knownOps.set(o.username, o.displayName));
  state.sales.forEach((s) =>
    knownOps.set(
      s.operatorUsername || "admin",
      s.operatorName || s.operatorUsername || "Administrador",
    ),
  );

  let search = "";
  const draw = () => {
    const day = state.salesDateFilter;
    const op = state.salesOperatorFilter;
    const q = search.trim().toLocaleLowerCase("pt-BR");

    const list = state.sales
      .filter((s) => {
        const matchDay = !day || localDateKey(new Date(s.date)) === day;
        const matchOp = !op || (s.operatorUsername || "admin") === op;
        const matchQ =
          !q ||
          [s.customerName, s.payment, s.operatorName, ...(s.items || []).map((i) => i.name)].some(
            (v) =>
              String(v || "")
                .toLocaleLowerCase("pt-BR")
                .includes(q),
          );
        return matchDay && matchOp && matchQ;
      })
      .sort((a, b) => new Date(b.date) - new Date(a.date));

    const total = list.reduce((n, s) => n + (Number(s.total) || 0), 0);

    container.innerHTML = `
      <div class="toolbar">
        <div class="toolbar-group">
          <div class="search-box">
            ${icon("search", 16)}
            <input type="search" id="sales-search" placeholder="Buscar por item, cliente..." value="${h(search)}" />
          </div>
          <input type="date" id="sales-day" value="${h(day)}" style="width:auto" />
          <button class="btn" id="sales-today-btn">Hoje</button>
          <button class="btn" id="sales-all-days-btn">Todas</button>
          <select id="sales-op" style="width:auto">
            <option value="">Todos os operadores</option>
            ${[...knownOps]
              .map(
                ([u, name]) =>
                  `<option value="${h(u)}" ${op === u ? "selected" : ""}>${h(name)}</option>`,
              )
              .join("")}
          </select>
        </div>
        <div class="toolbar-group">
          <span class="pill pill-ok">Total: <span class="mono">${fmt(total)}</span> (${list.length} vendas)</span>
        </div>
      </div>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Data/Hora</th>
              <th>Itens</th>
              <th>Operador</th>
              <th>Pagamento</th>
              <th>Cliente</th>
              <th>Total</th>
              <th>Recibo</th>
            </tr>
          </thead>
          <tbody>
            ${
              list.length
                ? list
                    .map(
                      (s) => `
                  <tr>
                    <td class="mono">${formatDateTime(s.date)}</td>
                    <td>${h((s.items || []).map((i) => `${i.qty}x ${i.name}`).join(", ")) || "—"}</td>
                    <td>${h(s.operatorName || s.operatorUsername || "Administrador")}</td>
                    <td><span class="pill pill-neutral">${h(s.payment || "—")}</span></td>
                    <td>${h(s.customerName || "Consumidor")}</td>
                    <td class="mono"><strong>${fmt(s.total)}</strong></td>
                    <td>
                      <button class="btn sm" data-receipt-id="${h(s.id)}">${icon("printer", 14)} Cupom</button>
                    </td>
                  </tr>
                `,
                    )
                    .join("")
                : `<tr><td colspan="7" class="empty-state">Nenhuma venda encontrada para este filtro.</td></tr>`
            }
          </tbody>
        </table>
      </div>
    `;

    container.querySelector("#sales-search")?.addEventListener("input", (e) => {
      search = e.target.value;
      draw();
      const inp = container.querySelector("#sales-search");
      if (inp) {
        inp.focus();
        inp.setSelectionRange(inp.value.length, inp.value.length);
      }
    });
    container.querySelector("#sales-day")?.addEventListener("change", (e) => {
      state.salesDateFilter = e.target.value;
      draw();
    });
    container.querySelector("#sales-today-btn")?.addEventListener("click", () => {
      state.salesDateFilter = localDateKey();
      draw();
    });
    container.querySelector("#sales-all-days-btn")?.addEventListener("click", () => {
      state.salesDateFilter = "";
      draw();
    });
    container.querySelector("#sales-op")?.addEventListener("change", (e) => {
      state.salesOperatorFilter = e.target.value;
      draw();
    });
    container.querySelectorAll("[data-receipt-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const s = state.sales.find((x) => x.id === btn.dataset.receiptId);
        if (s) ctx.modals.openReceiptModal(s);
      });
    });
  };

  draw();
}
