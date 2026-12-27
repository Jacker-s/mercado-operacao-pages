import { state, productStock } from "../core/store.js";
import { fmt, h, localDateKey } from "../core/utils.js";
import { icon } from "../core/icons.js";

let chartDays = 7;

function greetingText() {
  const hr = new Date().getHours();
  if (hr < 12) return "Bom dia";
  if (hr < 18) return "Boa tarde";
  return "Boa noite";
}

export function renderDashboard(container, ctx) {
  const today = localDateKey();
  const todays = state.sales.filter(
    (s) => localDateKey(new Date(s.date)) === today,
  );
  const totalToday = todays.reduce((n, s) => n + (Number(s.total) || 0), 0);
  const ticket = todays.length ? totalToday / todays.length : 0;

  const lowStock = state.products.filter(
    (p) =>
      productStock(p) <= Number(p.min || 0) &&
      (p.linkedPackSku ||
        !state.products.some((c) => c.linkedPackSku === p.sku)),
  );

  // Dynamic chart data (7 / 14 / 30 days)
  const days = Array.from({ length: chartDays }, (_, i) => {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() - (chartDays - 1 - i));
    const key = localDateKey(d);
    const amount = state.sales
      .filter((s) => localDateKey(new Date(s.date)) === key)
      .reduce((sum, s) => sum + (Number(s.total) || 0), 0);
    const label =
      chartDays <= 7
        ? new Intl.DateTimeFormat("pt-BR", { weekday: "short" })
            .format(d)
            .replace(".", "")
        : new Intl.DateTimeFormat("pt-BR", {
            day: "2-digit",
            month: "2-digit",
          }).format(d);
    const dateLabel = new Intl.DateTimeFormat("pt-BR", {
      day: "2-digit",
      month: "2-digit",
    }).format(d);
    return { key, amount, label, dateLabel };
  });
  const maxDay = Math.max(1, ...days.map((d) => d.amount));
  const periodTotal = days.reduce((s, d) => s + d.amount, 0);

  // Payment breakdown with % share
  const payTotals = {};
  todays.forEach((s) => {
    const k = s.payment || "Não informado";
    payTotals[k] = (payTotals[k] || 0) + (Number(s.total) || 0);
  });
  const payEntries = Object.entries(payTotals).sort((a, b) => b[1] - a[1]);
  const paySum = Math.max(
    1,
    payEntries.reduce((s, [, v]) => s + v, 0),
  );

  // Recent activity
  const activities = [
    ...state.sales.map((s) => ({
      type: "Venda",
      label:
        (s.items || [])
          .map((i) => i.name)
          .slice(0, 2)
          .join(", ") || "Venda no caixa",
      amount: Number(s.total) || 0,
      date: s.date,
      expense: false,
    })),
    ...state.expenses.map((e) => ({
      type: "Despesa",
      label: e.description || "Despesa",
      amount: Number(e.amount) || 0,
      date: e.date,
      expense: true,
    })),
    ...state.purchases.map((p) => ({
      type: "Compra",
      label: p.number || p.supplier || "Compra",
      amount: Number(p.total) || 0,
      date: p.receivedAt || p.createdAt || p.date,
      expense: false,
    })),
  ]
    .filter((i) => i.date)
    .sort((a, b) => new Date(b.date) - new Date(a.date))
    .slice(0, 5);

  const dateNowStr = new Intl.DateTimeFormat("pt-BR", {
    weekday: "long",
    day: "2-digit",
    month: "long",
  }).format(new Date());

  container.innerHTML = `
    <div class="dash-hero">
      <div>
        <h3>${greetingText()}, ${h(state.currentUser.displayName || "Operador")}</h3>
        <p>${h(dateNowStr)} · ${state.register.open ? "Caixa aberto e pronto para operar" : "Caixa fechado no momento"}</p>
      </div>
      <div class="toolbar-group">
        <button class="btn primary" id="dash-go-pdv">${icon("pdv", 16)} Abrir Frente de Caixa</button>
        <button class="btn" id="dash-new-product">${icon("plus", 16)} Novo Produto</button>
        <button class="btn ai" id="dash-ai-stock">${icon("sparkles", 16)} IA do Estoque</button>
      </div>
    </div>

    <div class="kpi-grid stagger-in">
      <div class="kpi-card">
        <div class="kpi-top">
          <span>Vendas Hoje</span>
          <span class="kpi-icon">${icon("finance", 17)}</span>
        </div>
        <div class="kpi-value">${fmt(totalToday)}</div>
        <div class="kpi-meta">${todays.length ? `Recebido em ${todays.length} venda(s) hoje` : "Nenhuma venda registrada hoje"}</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-top">
          <span>Qtd. de Vendas</span>
          <span class="kpi-icon">${icon("sales", 17)}</span>
        </div>
        <div class="kpi-value">${todays.length}</div>
        <div class="kpi-meta">${todays.length === 1 ? "1 venda concluída hoje" : `${todays.length} vendas concluídas hoje`}</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-top">
          <span>Ticket Médio</span>
          <span class="kpi-icon">${icon("reports", 17)}</span>
        </div>
        <div class="kpi-value">${fmt(ticket)}</div>
        <div class="kpi-meta">${todays.length ? "Média por venda hoje" : "Aparece após a primeira venda"}</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-top">
          <span>Catálogo & Alertas</span>
          <span class="kpi-icon">${icon("products", 17)}</span>
        </div>
        <div class="kpi-value">${state.products.length}</div>
        <div class="kpi-meta">${lowStock.length ? `${lowStock.length} item(ns) com estoque baixo` : "Todos os estoques saudáveis"}</div>
      </div>
    </div>

    <div class="dash-grid">
      <div class="card">
        <div class="card-head">
          <div>
            <h3>Faturamento dos Últimos ${chartDays} Dias</h3>
            <p>Total no período: <strong class="mono">${fmt(periodTotal)}</strong></p>
          </div>
          <div class="seg-tabs">
            ${[7, 14, 30]
              .map(
                (n) =>
                  `<button type="button" class="seg-tab ${chartDays === n ? "active" : ""}" data-days="${n}">${n}d</button>`,
              )
              .join("")}
          </div>
        </div>
        <div class="dash-bars" style="grid-template-columns:repeat(${chartDays}, minmax(0, 1fr));gap:${chartDays > 14 ? "4px" : "10px"}">
          ${days
            .map((d) => {
              const pct = d.amount ? Math.max(10, (d.amount / maxDay) * 100) : 4;
              return `
                <div class="dash-bar-col" title="${h(d.dateLabel)} · ${fmt(d.amount)}">
                  <div class="dash-bar-val">${chartDays <= 7 && d.amount ? fmt(d.amount) : ""}</div>
                  <div class="dash-bar-track">
                    <div class="dash-bar-fill ${d.amount ? "has-val" : ""}" style="height:${pct}%"></div>
                  </div>
                  <small style="font-size:${chartDays > 14 ? "9.5px" : "11.5px"}">${chartDays <= 14 || days.indexOf(d) % 5 === 0 ? h(d.label) : ""}</small>
                </div>
              `;
            })
            .join("")}
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <div>
            <h3>Formas de Pagamento (Hoje)</h3>
            <p>Participação por meio de recebimento</p>
          </div>
        </div>
        ${
          payEntries.length
            ? payEntries
                .map(([name, amt]) => {
                  const pct = ((amt / paySum) * 100).toFixed(0);
                  return `
                    <div class="payment-row">
                      <div class="payment-row-head">
                        <strong>${h(name)} <span class="badge-sub">(${pct}%)</span></strong>
                        <span class="mono">${fmt(amt)}</span>
                      </div>
                      <div class="payment-track">
                        <div class="payment-fill" style="width:${pct}%"></div>
                      </div>
                    </div>
                  `;
                })
                .join("")
            : `<div class="empty-state"><strong>Nenhum recebimento hoje</strong>As formas de pagamento aparecerão após as vendas.</div>`
        }
      </div>
    </div>

    <div class="dash-grid">
      <div class="card">
        <div class="card-head">
          <div>
            <h3>Movimentações Recentes</h3>
            <p>Últimas vendas, despesas e compras</p>
          </div>
        </div>
        ${
          activities.length
            ? `<div class="activity-list">
                ${activities
                  .map(
                    (a) => `
                  <div class="activity-item">
                    <span class="activity-ico ${a.expense ? "expense" : ""}">${a.expense ? "−" : "↗"}</span>
                    <div class="activity-copy">
                      <strong>${h(a.type)} · ${h(a.label)}</strong>
                      <small>${new Date(a.date).toLocaleString("pt-BR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</small>
                    </div>
                    <strong class="mono" style="color:${a.expense ? "var(--danger)" : "var(--ink)"}">
                      ${a.expense ? "- " : ""}${fmt(a.amount)}
                    </strong>
                  </div>
                `,
                  )
                  .join("")}
              </div>`
            : `<div class="empty-state"><strong>Nenhuma movimentação recente</strong>Vendas, despesas e compras aparecerão aqui.</div>`
        }
      </div>

      <div class="card">
        <div class="card-head">
          <div>
            <h3>Alertas de Reposição</h3>
            <p>${lowStock.length} produto(s) no mínimo ou zerado(s)</p>
          </div>
          <button class="btn sm" id="dash-go-inv">Ver Estoque</button>
        </div>
        ${
          lowStock.length
            ? `<div class="table-wrap">
                <table>
                  <thead><tr><th>Produto</th><th>Atual</th><th>Mín.</th><th>Status</th></tr></thead>
                  <tbody>
                    ${lowStock
                      .slice(0, 6)
                      .map((p) => {
                        const st = productStock(p);
                        return `<tr>
                          <td><strong>${h(p.name)}</strong></td>
                          <td class="mono">${st}</td>
                          <td class="mono">${Number(p.min) || 0}</td>
                          <td><span class="pill ${st <= 0 ? "pill-low" : "pill-warn"}">${st <= 0 ? "Zerado" : "Baixo"}</span></td>
                        </tr>`;
                      })
                      .join("")}
                  </tbody>
                </table>
              </div>`
            : `<div class="empty-state"><strong>Estoque em dia</strong>Nenhum produto abaixo do mínimo configurado.</div>`
        }
      </div>
    </div>
  `;

  container.querySelector("#dash-go-pdv")?.addEventListener("click", () => ctx.navigate("pdv"));
  container.querySelector("#dash-go-inv")?.addEventListener("click", () => ctx.navigate("inventory"));
  container.querySelector("#dash-new-product")?.addEventListener("click", () => ctx.modals.openProductModal());
  container.querySelector("#dash-ai-stock")?.addEventListener("click", () => ctx.modals.openInventoryAI(true));
  container.querySelectorAll("[data-days]").forEach((btn) => {
    btn.addEventListener("click", () => {
      chartDays = Number(btn.dataset.days) || 7;
      renderDashboard(container, ctx);
    });
  });
}
