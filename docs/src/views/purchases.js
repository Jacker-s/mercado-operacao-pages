import { state, recordUntrackedLot } from "../core/store.js";
import { fmt, h, formatDateOnly } from "../core/utils.js";
import { persist } from "../core/api.js";
import { icon } from "../core/icons.js";

export function renderPurchases(container, ctx) {
  const list = state.purchases
    .map((p, index) => ({ p, index }))
    .sort(
      (a, b) =>
        new Date(b.p.createdAt || b.p.date || 0) -
        new Date(a.p.createdAt || a.p.date || 0),
    );

  container.innerHTML = `
    <div class="toolbar">
      <div class="toolbar-group">
        <span class="pill pill-neutral">${state.purchases.length} pedido(s) de compra</span>
      </div>
      <div class="toolbar-group">
        <button class="btn primary" id="po-new-btn">${icon("plus", 16)} Nova Ordem de Compra</button>
      </div>
    </div>

    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Pedido</th>
            <th>Fornecedor</th>
            <th>Data</th>
            <th>Itens</th>
            <th>Total</th>
            <th>Status</th>
            <th>Ações</th>
          </tr>
        </thead>
        <tbody>
          ${
            list.length
              ? list
                  .map(({ p, index }) => {
                    const st = p.status || "pending";
                    const pill =
                      st === "received"
                        ? '<span class="pill pill-ok">Recebido</span>'
                        : st === "canceled"
                          ? '<span class="pill pill-low">Cancelado</span>'
                          : '<span class="pill pill-warn">Pendente</span>';
                    return `
                      <tr>
                        <td class="mono"><strong>${h(p.number || `#${index + 1}`)}</strong></td>
                        <td>${h(p.supplier || "—")}</td>
                        <td class="mono">${formatDateOnly(p.createdAt || p.date)}</td>
                        <td>${(p.items || []).length} item(ns)</td>
                        <td class="mono"><strong>${fmt(p.total)}</strong></td>
                        <td>${pill}</td>
                        <td>
                          <div class="toolbar-group" style="gap:6px">
                            <button class="btn sm" data-po-view="${index}">${icon("eye", 13)} Ver</button>
                            ${
                              st === "pending"
                                ? `<button class="btn sm primary" data-po-recv="${index}">Receber</button>
                                   <button class="btn sm danger" data-po-del="${index}">${icon("trash", 13)}</button>`
                                : ""
                            }
                          </div>
                        </td>
                      </tr>
                    `;
                  })
                  .join("")
              : `<tr><td colspan="7" class="empty-state">Nenhuma ordem de compra registrada.</td></tr>`
          }
        </tbody>
      </table>
    </div>
  `;

  container.querySelector("#po-new-btn")?.addEventListener("click", () => {
    ctx.modals.openPurchaseModal();
  });

  container.querySelectorAll("[data-po-view]").forEach((btn) => {
    btn.addEventListener("click", () => {
      ctx.modals.openPurchaseDetailsModal(Number(btn.dataset.poView));
    });
  });

  container.querySelectorAll("[data-po-recv]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const idx = Number(btn.dataset.poRecv);
      const po = state.purchases[idx];
      if (!po || po.status === "received") return;
      if (!confirm(`Confirmar recebimento do pedido ${po.number || ""}? O estoque será atualizado.`))
        return;

      (po.items || []).forEach((item) => {
        const prod = state.products.find(
          (p) => p.sku === item.sku || p.name === item.name,
        );
        if (prod) {
          const qty = Number(item.qty) || 0;
          prod.stock = (Number(prod.stock) || 0) + qty;
          if (Number(item.cost) > 0) prod.cost = Number(item.cost);
          recordUntrackedLot(prod, qty);
        }
      });
      po.status = "received";
      po.receivedAt = new Date().toISOString();

      await Promise.all([
        persist("products", state.products),
        persist("purchases", state.purchases),
      ]);
      ctx.toast("Compra recebida e estoque atualizado!");
      renderPurchases(container, ctx);
    });
  });

  container.querySelectorAll("[data-po-del]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const idx = Number(btn.dataset.poDel);
      if (!confirm("Remover esta ordem de compra?")) return;
      state.purchases.splice(idx, 1);
      await persist("purchases", state.purchases);
      ctx.toast("Pedido removido");
      renderPurchases(container, ctx);
    });
  });
}
