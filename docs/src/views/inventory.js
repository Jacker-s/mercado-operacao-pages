import {
  state,
  productStock,
  nextProductExpiry,
  productPackSummary,
} from "../core/store.js";
import { fmt, h, productVisual, formatDateOnly } from "../core/utils.js";
import { icon } from "../core/icons.js";

export function renderInventory(container, ctx) {
  let search = "";
  let catFilter = "";

  const draw = () => {
    const cats = [
      ...new Set(state.products.map((p) => p.cat).filter(Boolean)),
    ].sort((a, b) => a.localeCompare(b, "pt-BR"));
    const q = search.trim().toLocaleLowerCase("pt-BR");

    const totalCostValue = state.products
      .filter((p) => !p.linkedPackSku)
      .reduce((n, p) => n + (Number(p.cost) || 0) * productStock(p), 0);

    const low = state.products.filter(
      (p) =>
        productStock(p) <= Number(p.min || 0) &&
        (p.linkedPackSku ||
          !state.products.some((c) => c.linkedPackSku === p.sku)),
    );

    const shown = state.products
      .map((p, index) => ({ p, index }))
      .filter(
        ({ p }) =>
          (!catFilter || p.cat === catFilter) &&
          (!q ||
            [p.name, p.sku, p.cat].some((v) =>
              String(v || "")
                .toLocaleLowerCase("pt-BR")
                .includes(q),
            )),
      );

    container.innerHTML = `
      <div class="kpi-grid" style="grid-template-columns:repeat(3,minmax(0,1fr))">
        <div class="kpi-card">
          <div class="kpi-top"><span>Valor em Estoque (Custo)</span><span class="kpi-icon">${icon("finance", 17)}</span></div>
          <div class="kpi-value">${fmt(totalCostValue)}</div>
          <div class="kpi-meta">Capital imobilizado em mercadorias</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-top"><span>Itens Cadastrados</span><span class="kpi-icon">${icon("products", 17)}</span></div>
          <div class="kpi-value">${state.products.length}</div>
          <div class="kpi-meta">SKUs ativos no catálogo</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-top"><span>Alertas de Reposição</span><span class="kpi-icon">${icon("alert", 17)}</span></div>
          <div class="kpi-value" style="color:${low.length ? "var(--warn)" : "var(--ok)"}">${low.length}</div>
          <div class="kpi-meta">Abaixo ou igual ao estoque mínimo</div>
        </div>
      </div>

      <div class="toolbar">
        <div class="toolbar-group">
          <div class="search-box">
            ${icon("search", 16)}
            <input type="search" id="inv-search" placeholder="Filtrar estoque..." value="${h(search)}" />
          </div>
          <select id="inv-cat" style="width:auto">
            <option value="">Todas as categorias</option>
            ${cats.map((c) => `<option value="${h(c)}" ${catFilter === c ? "selected" : ""}>${h(c)}</option>`).join("")}
          </select>
        </div>
        <div class="toolbar-group">
          <button class="btn ai" id="inv-ai-btn">${icon("sparkles", 15)} Assistente IA do Estoque</button>
          <button class="btn primary" id="inv-lot-btn">${icon("plus", 16)} Receber Lote / Validade</button>
        </div>
      </div>

      <div class="table-wrap" style="margin-bottom:20px">
        <table>
          <thead>
            <tr>
              <th>Produto</th>
              <th>SKU</th>
              <th>Local</th>
              <th>Saldo</th>
              <th>Mínimo</th>
              <th>Próx. Validade</th>
              <th>Status</th>
              <th>Ajuste</th>
            </tr>
          </thead>
          <tbody>
            ${
              shown.length
                ? shown
                    .map(({ p, index }) => {
                      const stock = productStock(p);
                      const min = Number(p.min) || 0;
                      const isLow = stock <= min;
                      const unit =
                        p.linkedPackSku || Number(p.packQty) > 1
                          ? "un."
                          : p.unit || "un.";
                      const exp = nextProductExpiry(p);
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
                          <td>${h(p.location || "—")}</td>
                          <td class="mono"><strong>${stock} ${h(unit)}</strong></td>
                          <td class="mono">${min} ${h(unit)}</td>
                          <td class="mono">${exp ? formatDateOnly(exp) : "—"}</td>
                          <td><span class="pill ${stock <= 0 ? "pill-low" : isLow ? "pill-warn" : "pill-ok"}">${stock <= 0 ? "Zerado" : isLow ? "Baixo" : "Normal"}</span></td>
                          <td><button class="btn sm" data-adjust="${index}">Ajustar</button></td>
                        </tr>
                      `;
                    })
                    .join("")
                : `<tr><td colspan="8" class="empty-state">Nenhum item encontrado.</td></tr>`
            }
          </tbody>
        </table>
      </div>
    `;

    container.querySelector("#inv-search")?.addEventListener("input", (e) => {
      search = e.target.value;
      draw();
      const inp = container.querySelector("#inv-search");
      if (inp) {
        inp.focus();
        inp.setSelectionRange(inp.value.length, inp.value.length);
      }
    });
    container.querySelector("#inv-cat")?.addEventListener("change", (e) => {
      catFilter = e.target.value;
      draw();
    });
    container.querySelector("#inv-ai-btn")?.addEventListener("click", () => {
      ctx.modals.openInventoryAI(true);
    });
    container.querySelector("#inv-lot-btn")?.addEventListener("click", () => {
      ctx.modals.openReceiveLotModal();
    });
    container.querySelectorAll("[data-adjust]").forEach((btn) => {
      btn.addEventListener("click", () => {
        ctx.modals.openAdjustStockModal(Number(btn.dataset.adjust));
      });
    });
  };

  draw();
}
