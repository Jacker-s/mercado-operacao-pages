import { state, creditBalance } from "../core/store.js";
import {
  fmt,
  h,
  parseFinanceDate,
  periodKey,
  downloadCSV,
} from "../core/utils.js";
import { persist } from "../core/api.js";
import { icon } from "../core/icons.js";

export function renderFinance(container, ctx) {
  const draw = () => {
    const periods = new Set();
    [...state.sales, ...state.expenses, ...state.purchases].forEach((x) => {
      const k = periodKey(parseFinanceDate(x.date || x.createdAt));
      if (k) periods.add(k);
    });
    const sortedPeriods = [...periods].sort().reverse();
    const pFilter = state.financePeriod;

    const inPeriod = (dt) =>
      pFilter === "all" || periodKey(parseFinanceDate(dt)) === pFilter;

    const salesIn = state.sales.filter((s) => inPeriod(s.date));
    const expIn = state.expenses.filter((e) => inPeriod(e.date));
    const poIn = state.purchases.filter((p) =>
      inPeriod(p.createdAt || p.date),
    );

    const revTotal = salesIn.reduce((s, x) => s + (Number(x.total) || 0), 0);
    const expTotal = expIn.reduce((s, x) => s + (Number(x.amount) || 0), 0);
    const poTotal = poIn.reduce((s, x) => s + (Number(x.total) || 0), 0);
    const net = revTotal - expTotal - poTotal;
    const openCredit = state.sales.reduce((s, x) => s + creditBalance(x), 0);

    const ledger = [
      ...salesIn.map((s) => ({
        date: s.date,
        desc: `Venda no caixa${s.customerName ? ` (${s.customerName})` : ""}`,
        cat: "Vendas",
        type: "Entrada",
        amount: Number(s.total) || 0,
        payment: s.payment || "—",
        expIdx: -1,
      })),
      ...expIn.map((e) => ({
        date: e.date,
        desc: e.description || "Despesa",
        cat: e.category || "Geral",
        type: "Saída",
        amount: -(Number(e.amount) || 0),
        payment: e.payment || "—",
        expIdx: state.expenses.indexOf(e),
      })),
      ...poIn.map((p) => ({
        date: p.createdAt || p.date,
        desc: `Compra ${p.number || ""}`.trim(),
        cat: "Compras",
        type: "Saída",
        amount: -(Number(p.total) || 0),
        payment: p.payment || "—",
        expIdx: -1,
      })),
    ].sort((a, b) => parseFinanceDate(b.date) - parseFinanceDate(a.date));

    container.innerHTML = `
      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-top"><span>Receitas (Vendas)</span><span class="kpi-icon">${icon("finance", 17)}</span></div>
          <div class="kpi-value" style="color:var(--ok)">${fmt(revTotal)}</div>
          <div class="kpi-meta">${salesIn.length} venda(s) no período</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-top"><span>Despesas + Compras</span><span class="kpi-icon">${icon("purchases", 17)}</span></div>
          <div class="kpi-value" style="color:var(--danger)">${fmt(expTotal + poTotal)}</div>
          <div class="kpi-meta">${expIn.length} despesa(s) · ${poIn.length} compra(s)</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-top"><span>Resultado Líquido</span><span class="kpi-icon">${icon("reports", 17)}</span></div>
          <div class="kpi-value" style="color:${net >= 0 ? "var(--ok)" : "var(--danger)"}">${fmt(net)}</div>
          <div class="kpi-meta">Saldo operacional do período</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-top"><span>Fiado a Receber</span><span class="kpi-icon">${icon("customers", 17)}</span></div>
          <div class="kpi-value" style="color:${openCredit > 0 ? "var(--warn)" : "var(--ok)"}">${fmt(openCredit)}</div>
          <div class="kpi-meta">Total em aberto de clientes</div>
        </div>
      </div>

      <div class="toolbar">
        <div class="toolbar-group">
          <select id="fin-period" style="width:auto">
            <option value="all" ${pFilter === "all" ? "selected" : ""}>Todo o período</option>
            ${sortedPeriods
              .map(
                (p) =>
                  `<option value="${p}" ${pFilter === p ? "selected" : ""}>${p}</option>`,
              )
              .join("")}
          </select>
        </div>
        <div class="toolbar-group">
          <button class="btn" id="fin-export-btn">${icon("download", 15)} Exportar CSV</button>
          <button class="btn primary" id="fin-new-exp-btn">${icon("plus", 16)} Nova Despesa</button>
        </div>
      </div>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Data</th>
              <th>Descrição</th>
              <th>Categoria</th>
              <th>Pagamento</th>
              <th>Valor</th>
              <th>Ações</th>
            </tr>
          </thead>
          <tbody>
            ${
              ledger.length
                ? ledger
                    .map(
                      (row) => `
                  <tr>
                    <td class="mono">${parseFinanceDate(row.date).toLocaleDateString("pt-BR")}</td>
                    <td><strong>${h(row.desc)}</strong></td>
                    <td><span class="pill pill-neutral">${h(row.cat)}</span></td>
                    <td>${h(row.payment)}</td>
                    <td class="mono" style="color:${row.amount >= 0 ? "var(--ok)" : "var(--danger)"}">
                      <strong>${row.amount >= 0 ? "+" : ""}${fmt(row.amount)}</strong>
                    </td>
                    <td>
                      ${
                        row.expIdx >= 0
                          ? `<div class="toolbar-group" style="gap:6px">
                              <button class="btn sm" data-exp-edit="${row.expIdx}">${icon("edit", 13)}</button>
                              <button class="btn sm danger" data-exp-del="${row.expIdx}">${icon("trash", 13)}</button>
                            </div>`
                          : "—"
                      }
                    </td>
                  </tr>
                `,
                    )
                    .join("")
                : `<tr><td colspan="6" class="empty-state">Nenhuma movimentação financeira no período.</td></tr>`
            }
          </tbody>
        </table>
      </div>
    `;

    container.querySelector("#fin-period")?.addEventListener("change", (e) => {
      state.financePeriod = e.target.value;
      draw();
    });
    container.querySelector("#fin-new-exp-btn")?.addEventListener("click", () => {
      ctx.modals.openExpenseModal();
    });
    container.querySelector("#fin-export-btn")?.addEventListener("click", () => {
      const rows = [
        ["Data", "Descrição", "Categoria", "Tipo", "Valor", "Pagamento"],
        ...ledger.map((r) => [
          parseFinanceDate(r.date).toLocaleDateString("pt-BR"),
          r.desc,
          r.cat,
          r.type,
          r.amount,
          r.payment,
        ]),
      ];
      downloadCSV(`financeiro-${pFilter}.csv`, rows);
      ctx.toast("CSV financeiro exportado!");
    });
    container.querySelectorAll("[data-exp-edit]").forEach((btn) => {
      btn.addEventListener("click", () => {
        ctx.modals.openExpenseModal(Number(btn.dataset.expEdit));
      });
    });
    container.querySelectorAll("[data-exp-del]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!confirm("Remover esta despesa?")) return;
        state.expenses.splice(Number(btn.dataset.expDel), 1);
        await persist("expenses", state.expenses);
        ctx.toast("Despesa removida");
        draw();
      });
    });
  };

  draw();
}
