import {
  state,
  makeUnitVariant,
  recordUntrackedLot,
  registerShiftTotals,
  getCustomerSales,
  creditBalance,
  customerDebt,
} from "../core/store.js";
import { fmt, h, localDateKey, formatDateTime, formatDateOnly } from "../core/utils.js";
import {
  persist,
  saveRegisterState,
  lookupCatalogGtin,
  askInventoryAIRequest,
  accountApi,
} from "../core/api.js";
import { icon } from "../core/icons.js";

export function createModals(ctx) {
  const backdrop = document.querySelector("#modal-backdrop");
  const panel = document.querySelector("#modal-panel");
  const titleEl = document.querySelector("#modal-title");
  const bodyEl = document.querySelector("#modal-body");
  const actionsEl = document.querySelector("#modal-actions");

  let activeScannerStream = null;

  const stopScanner = () => {
    if (activeScannerStream) {
      activeScannerStream.getTracks().forEach((t) => t.stop());
      activeScannerStream = null;
    }
  };

  const close = () => {
    stopScanner();
    backdrop.classList.remove("show");
    panel.className = "modal-panel";
    bodyEl.innerHTML = "";
    actionsEl.innerHTML = "";
  };

  document.querySelector("#modal-close-btn")?.addEventListener("click", close);
  backdrop?.addEventListener("click", (e) => {
    if (e.target === backdrop) close();
  });

  const open = (title, bodyHtml, actionsHtml, size = "") => {
    stopScanner();
    panel.className = `modal-panel ${size}`.trim();
    titleEl.textContent = title;
    bodyEl.innerHTML = bodyHtml;
    actionsEl.innerHTML = actionsHtml;
    backdrop.classList.add("show");
  };

  const isOpen = () => backdrop.classList.contains("show");

  // --- 1. Caixa (Register) ---
  const openRegisterModal = () => {
    const reg = state.register;
    if (!reg.open) {
      open(
        "Abrir Caixa",
        `
          <p style="color:var(--muted);margin-top:0">Informe o fundo de troco inicial para iniciar as operações do turno.</p>
          <div class="field">
            <label>Fundo inicial (R$)</label>
            <input id="reg-opening" type="number" step="0.01" min="0" value="0.00" />
          </div>
        `,
        `
          <button class="btn" id="m-cancel">Cancelar</button>
          <button class="btn primary" id="m-open-reg">Abrir Caixa</button>
        `,
      );
      actionsEl.querySelector("#m-cancel").onclick = close;
      actionsEl.querySelector("#m-open-reg").onclick = async () => {
        const opening = Math.max(
          0,
          Number(bodyEl.querySelector("#reg-opening").value) || 0,
        );
        const now = new Date().toISOString();
        state.register = {
          ...state.register,
          open: true,
          opening,
          openedAt: now,
          closedAt: null,
          events: [
            ...(state.register.events || []),
            {
              type: "abertura",
              amount: opening,
              at: now,
              operatorUsername: state.currentUser.username,
              operatorName: state.currentUser.displayName,
            },
          ],
        };
        await saveRegisterState();
        ctx.updateRegisterChip();
        ctx.toast("Caixa aberto com sucesso!");
        close();
      };
      return;
    }

    const totals = registerShiftTotals();
    open(
      "Gerenciar Caixa Aberto",
      `
        <div class="kpi-grid" style="grid-template-columns:repeat(2,1fr);gap:10px;margin-bottom:16px">
          <div class="kpi-card" style="padding:12px">
            <div class="kpi-top"><span>Fundo Inicial</span></div>
            <div class="kpi-value" style="font-size:18px">${fmt(totals.opening)}</div>
          </div>
          <div class="kpi-card" style="padding:12px">
            <div class="kpi-top"><span>Vendas em Dinheiro</span></div>
            <div class="kpi-value" style="font-size:18px">${fmt(totals.cashSales)}</div>
          </div>
          <div class="kpi-card" style="padding:12px">
            <div class="kpi-top"><span>Suprimentos / Sangrias</span></div>
            <div class="kpi-value" style="font-size:18px">${fmt(totals.movements)}</div>
          </div>
          <div class="kpi-card" style="padding:12px">
            <div class="kpi-top"><span>Esperado na Gaveta</span></div>
            <div class="kpi-value" style="font-size:18px;color:var(--brand)">${fmt(totals.expected)}</div>
          </div>
        </div>
        <div class="card" style="padding:14px;background:var(--surface-2)">
          <h4 style="margin:0 0 10px;font-size:13.5px">Registrar Suprimento ou Sangria</h4>
          <div class="field-grid-2">
            <div class="field" style="margin:0">
              <label>Tipo</label>
              <select id="reg-mov-type">
                <option value="suprimento">Suprimento (+)</option>
                <option value="sangria">Sangria (−)</option>
              </select>
            </div>
            <div class="field" style="margin:0">
              <label>Valor (R$)</label>
              <input id="reg-mov-val" type="number" step="0.01" min="0.01" placeholder="0,00" />
            </div>
          </div>
          <div class="field" style="margin:10px 0 0">
            <label>Motivo / Observação</label>
            <input id="reg-mov-note" placeholder="Ex.: Troco, pagamento motoboy..." />
          </div>
          <button class="btn sm primary" id="reg-mov-save" style="margin-top:10px">Registrar Movimentação</button>
        </div>
      `,
      `
        <button class="btn" id="m-cancel">Fechar Janela</button>
        <button class="btn danger" id="m-close-reg">Encerrar / Fechar Caixa</button>
      `,
      "wide",
    );

    actionsEl.querySelector("#m-cancel").onclick = close;
    bodyEl.querySelector("#reg-mov-save").onclick = async () => {
      const type = bodyEl.querySelector("#reg-mov-type").value;
      const amount = Number(bodyEl.querySelector("#reg-mov-val").value) || 0;
      const note = bodyEl.querySelector("#reg-mov-note").value.trim();
      if (amount <= 0) {
        ctx.toast("Informe um valor válido");
        return;
      }
      state.register.events = state.register.events || [];
      state.register.events.push({
        type,
        amount,
        note,
        at: new Date().toISOString(),
        operatorUsername: state.currentUser.username,
        operatorName: state.currentUser.displayName,
      });
      await saveRegisterState();
      ctx.toast(`${type === "sangria" ? "Sangria" : "Suprimento"} registrado!`);
      openRegisterModal();
    };

    actionsEl.querySelector("#m-close-reg").onclick = () => {
      open(
        "Fechar Caixa",
        `
          <p>Dinheiro esperado na gaveta: <strong class="mono">${fmt(totals.expected)}</strong></p>
          <div class="field">
            <label>Valor contado na gaveta (R$)</label>
            <input id="reg-counted" type="number" step="0.01" min="0" value="${totals.expected.toFixed(2)}" />
          </div>
          <div id="reg-diff" class="change-banner">Diferença: R$ 0,00</div>
          <div class="field" style="margin-top:12px">
            <label>Observação de fechamento</label>
            <input id="reg-close-note" placeholder="Opcional" />
          </div>
        `,
        `
          <button class="btn" id="m-back">Voltar</button>
          <button class="btn primary" id="m-confirm-close">Confirmar Fechamento</button>
        `,
      );
      const countedInp = bodyEl.querySelector("#reg-counted");
      const diffEl = bodyEl.querySelector("#reg-diff");
      countedInp.oninput = () => {
        const diff = (Number(countedInp.value) || 0) - totals.expected;
        diffEl.textContent = `Diferença: ${fmt(diff)}`;
        diffEl.classList.toggle("due", Math.abs(diff) > 0.009);
      };
      actionsEl.querySelector("#m-back").onclick = openRegisterModal;
      actionsEl.querySelector("#m-confirm-close").onclick = async () => {
        const counted = Number(countedInp.value) || 0;
        const note = bodyEl.querySelector("#reg-close-note").value.trim();
        const closedAt = new Date().toISOString();
        state.register = {
          ...state.register,
          open: false,
          closedAt,
          lastClosing: {
            counted,
            expected: totals.expected,
            difference: Number((counted - totals.expected).toFixed(2)),
            note,
          },
          events: [
            ...(state.register.events || []),
            {
              type: "fechamento",
              amount: counted,
              expected: totals.expected,
              difference: Number((counted - totals.expected).toFixed(2)),
              note,
              at: closedAt,
              operatorUsername: state.currentUser.username,
              operatorName: state.currentUser.displayName,
            },
          ],
        };
        await saveRegisterState();
        ctx.updateRegisterChip();
        ctx.toast("Caixa fechado com sucesso!");
        close();
      };
    };
  };

  // --- 2. Produto (Criar / Editar) ---
  const openProductModal = (index = -1) => {
    const isEdit = index >= 0;
    const p = isEdit ? state.products[index] : {};
    let catalogData = p.catalog || null;

    open(
      isEdit ? "Editar Produto" : "Novo Produto",
      `
        <div id="p-catalog-preview"></div>
        <div class="field-grid-2">
          <div class="field">
            <label>Código de Barras / SKU *</label>
            <div class="toolbar-group" style="flex-wrap:nowrap">
              <input id="p-sku" value="${h(p.sku || "")}" placeholder="EAN ou SKU" required />
              <button type="button" class="btn" id="p-lookup-btn" title="Buscar dados pelo código">${icon("search", 15)}</button>
            </div>
          </div>
          <div class="field">
            <label>Nome do Produto *</label>
            <input id="p-name" value="${h(p.name || "")}" placeholder="Ex.: Café Torrado 500g" required />
          </div>
        </div>
        <div class="field-grid-3">
          <div class="field"><label>Categoria</label><input id="p-cat" value="${h(p.cat || "Outros")}" /></div>
          <div class="field"><label>Marca</label><input id="p-brand" value="${h(p.brand || "")}" /></div>
          <div class="field"><label>Unidade</label><input id="p-unit" value="${h(p.unit || "un.")}" /></div>
        </div>
        <div class="field-grid-3">
          <div class="field"><label>Custo (R$)</label><input id="p-cost" type="number" step="0.01" min="0" value="${Number(p.cost) || 0}" /></div>
          <div class="field"><label>Preço de Venda (R$) *</label><input id="p-price" type="number" step="0.01" min="0" value="${Number(p.price) || 0}" required /></div>
          <div class="field"><label>Estoque Atual</label><input id="p-stock" type="number" step="1" min="0" value="${Number(p.stock) || 0}" /></div>
        </div>
        <div class="field-grid-3">
          <div class="field"><label>Estoque Mínimo</label><input id="p-min" type="number" step="1" min="0" value="${Number(p.min) || 5}" /></div>
          <div class="field"><label>Localização / Corredor</label><input id="p-loc" value="${h(p.location || "")}" /></div>
          <div class="field"><label>Validade</label><input id="p-exp" type="date" value="${h(p.expiry || "")}" /></div>
        </div>
        <div class="card" style="padding:12px;background:var(--surface-2);margin-top:4px">
          <strong style="font-size:12.5px;display:block;margin-bottom:8px">Embalagem / Fardo (Opcional)</strong>
          <div class="field-grid-3">
            <div class="field" style="margin:0"><label>Nome do Pack</label><input id="p-pack-name" value="${h(p.packName || "")}" placeholder="Ex.: Caixa" /></div>
            <div class="field" style="margin:0"><label>Qtd. Unidades</label><input id="p-pack-qty" type="number" min="0" value="${Number(p.packQty) || ""}" /></div>
            <div class="field" style="margin:0"><label>Código do Pack</label><input id="p-pack-bar" value="${h(p.packBarcode || "")}" /></div>
          </div>
        </div>
      `,
      `
        <button class="btn" id="m-cancel">Cancelar</button>
        <button class="btn primary" id="m-save-prod">Salvar Produto</button>
      `,
      "wide",
    );

    const renderPreview = (data) => {
      const host = bodyEl.querySelector("#p-catalog-preview");
      if (!data) {
        host.innerHTML = "";
        return;
      }
      host.innerHTML = `
        <div class="catalog-card">
          ${data.image ? `<img src="${h(data.image)}" alt="" />` : ""}
          <div>
            <strong>${h(data.name || "Produto encontrado")}</strong>
            <div class="badge-sub">${h([data.brand, data.category, data.quantity, data.source].filter(Boolean).join(" · "))}</div>
          </div>
        </div>
      `;
    };
    if (catalogData) renderPreview(catalogData);

    bodyEl.querySelector("#p-lookup-btn").onclick = async () => {
      const code = bodyEl.querySelector("#p-sku").value.trim();
      if (!code) return;
      ctx.toast("Consultando catálogo GTIN...");
      const data = await lookupCatalogGtin(code);
      if (!data) {
        ctx.toast("Produto não encontrado nas bases GTIN");
        return;
      }
      catalogData = data;
      renderPreview(data);
      if (data.name && !bodyEl.querySelector("#p-name").value)
        bodyEl.querySelector("#p-name").value = data.name;
      if (data.brand && !bodyEl.querySelector("#p-brand").value)
        bodyEl.querySelector("#p-brand").value = data.brand;
      if (data.category) bodyEl.querySelector("#p-cat").value = data.category;
      ctx.toast("Dados preenchidos pelo catálogo!");
    };

    actionsEl.querySelector("#m-cancel").onclick = close;
    actionsEl.querySelector("#m-save-prod").onclick = async () => {
      const name = bodyEl.querySelector("#p-name").value.trim();
      const sku =
        bodyEl.querySelector("#p-sku").value.trim() || "SKU-" + Date.now();
      if (!name) {
        ctx.toast("Informe o nome do produto");
        return;
      }
      const next = {
        ...(isEdit ? p : {}),
        name,
        sku,
        cat: bodyEl.querySelector("#p-cat").value.trim() || "Outros",
        brand: bodyEl.querySelector("#p-brand").value.trim(),
        unit: bodyEl.querySelector("#p-unit").value.trim() || "un.",
        cost: Number(bodyEl.querySelector("#p-cost").value) || 0,
        price: Number(bodyEl.querySelector("#p-price").value) || 0,
        stock: Number(bodyEl.querySelector("#p-stock").value) || 0,
        min: Number(bodyEl.querySelector("#p-min").value) || 0,
        location: bodyEl.querySelector("#p-loc").value.trim(),
        expiry: bodyEl.querySelector("#p-exp").value || "",
        packName: bodyEl.querySelector("#p-pack-name").value.trim(),
        packQty: Number(bodyEl.querySelector("#p-pack-qty").value) || 0,
        packBarcode: bodyEl.querySelector("#p-pack-bar").value.trim(),
        catalog: catalogData || p.catalog || null,
      };
      if (isEdit) state.products[index] = next;
      else state.products.push(next);
      if (Number(next.packQty) > 1 && next.packBarcode) makeUnitVariant(next);
      await persist("products", state.products);
      ctx.toast(isEdit ? "Produto atualizado!" : "Produto cadastrado!");
      close();
      ctx.rerender();
    };
  };

  // --- 3. Promoção ---
  const openPromotionModal = (index) => {
    const p = state.products[index];
    if (!p) return;
    open(
      `Promoção · ${p.name}`,
      `
        <p style="color:var(--muted);margin-top:0">Preço normal: <strong class="mono">${fmt(p.price)}</strong></p>
        <div class="field-grid-2">
          <div class="field"><label>Preço Promocional (R$)</label><input id="pr-price" type="number" step="0.01" min="0" value="${Number(p.promoPrice) || ""}" /></div>
          <div class="field"><label>Qtd. Mínima (leve X)</label><input id="pr-min" type="number" min="1" value="${Number(p.promoMinQty) || 1}" /></div>
        </div>
        <div class="field-grid-2">
          <div class="field"><label>Início</label><input id="pr-start" type="date" value="${h(p.promoStart || "")}" /></div>
          <div class="field"><label>Fim</label><input id="pr-end" type="date" value="${h(p.promoEnd || "")}" /></div>
        </div>
      `,
      `
        <button class="btn danger" id="pr-clear">Remover Promo</button>
        <button class="btn" id="m-cancel">Cancelar</button>
        <button class="btn primary" id="pr-save">Salvar Promoção</button>
      `,
    );
    actionsEl.querySelector("#m-cancel").onclick = close;
    actionsEl.querySelector("#pr-clear").onclick = async () => {
      delete p.promoPrice;
      delete p.promoMinQty;
      delete p.promoStart;
      delete p.promoEnd;
      await persist("products", state.products);
      ctx.toast("Promoção removida");
      close();
      ctx.rerender();
    };
    actionsEl.querySelector("#pr-save").onclick = async () => {
      p.promoPrice = Number(bodyEl.querySelector("#pr-price").value) || 0;
      p.promoMinQty = Math.max(1, Number(bodyEl.querySelector("#pr-min").value) || 1);
      p.promoStart = bodyEl.querySelector("#pr-start").value || "";
      p.promoEnd = bodyEl.querySelector("#pr-end").value || "";
      await persist("products", state.products);
      ctx.toast("Promoção salva!");
      close();
      ctx.rerender();
    };
  };

  // --- 4. Receber Lote & Ajuste de Estoque ---
  const openReceiveLotModal = () => {
    const parents = state.products.filter((p) => !p.linkedPackSku);
    open(
      "Receber Lote / Entrada de Estoque",
      `
        <div class="field">
          <label>Produto *</label>
          <select id="lot-prod">
            ${parents.map((p) => `<option value="${h(p.sku)}">${h(p.name)} (${h(p.sku)})</option>`).join("")}
          </select>
        </div>
        <div class="field-grid-2">
          <div class="field"><label>Quantidade recebida *</label><input id="lot-qty" type="number" min="1" value="1" /></div>
          <div class="field"><label>Validade do lote</label><input id="lot-exp" type="date" /></div>
        </div>
        <div class="field-grid-2">
          <div class="field"><label>Código do lote</label><input id="lot-code" value="LOTE-${localDateKey().replace(/-/g, "")}" /></div>
          <div class="field"><label>Custo unitário (R$)</label><input id="lot-cost" type="number" step="0.01" min="0" /></div>
        </div>
      `,
      `
        <button class="btn" id="m-cancel">Cancelar</button>
        <button class="btn primary" id="lot-save">Registrar Entrada</button>
      `,
    );
    actionsEl.querySelector("#m-cancel").onclick = close;
    actionsEl.querySelector("#lot-save").onclick = async () => {
      const sku = bodyEl.querySelector("#lot-prod").value;
      const prod = state.products.find((p) => p.sku === sku);
      const qty = Math.max(1, Number(bodyEl.querySelector("#lot-qty").value) || 0);
      const exp = bodyEl.querySelector("#lot-exp").value || "";
      const code = bodyEl.querySelector("#lot-code").value.trim() || "LOTE";
      const cost = Number(bodyEl.querySelector("#lot-cost").value);
      if (!prod) return;
      prod.stock = (Number(prod.stock) || 0) + qty;
      if (cost > 0) prod.cost = cost;
      if (exp && (!prod.expiry || exp < prod.expiry)) prod.expiry = exp;
      prod.lots = Array.isArray(prod.lots) ? prod.lots : [];
      prod.lots.push({
        lotCode: code,
        expiry: exp,
        receivedAt: new Date().toISOString(),
        quantity: qty,
        remaining: qty,
        unitCost: cost > 0 ? cost : Number(prod.cost) || 0,
      });
      await persist("products", state.products);
      ctx.toast(`Lote registrado: +${qty} em ${prod.name}`);
      close();
      ctx.rerender();
    };
  };

  const openAdjustStockModal = (index) => {
    const p = state.products[index];
    if (!p) return;
    open(
      `Ajustar Estoque · ${p.name}`,
      `
        <p style="color:var(--muted);margin-top:0">Saldo atual: <strong class="mono">${Number(p.stock) || 0}</strong></p>
        <div class="field">
          <label>Novo saldo em estoque</label>
          <input id="adj-val" type="number" min="0" value="${Number(p.stock) || 0}" />
        </div>
      `,
      `
        <button class="btn" id="m-cancel">Cancelar</button>
        <button class="btn primary" id="adj-save">Salvar Saldo</button>
      `,
    );
    actionsEl.querySelector("#m-cancel").onclick = close;
    actionsEl.querySelector("#adj-save").onclick = async () => {
      const nextVal = Math.max(0, Number(bodyEl.querySelector("#adj-val").value) || 0);
      const diff = nextVal - (Number(p.stock) || 0);
      p.stock = nextVal;
      if (diff > 0) recordUntrackedLot(p, diff);
      await persist("products", state.products);
      ctx.toast("Estoque ajustado!");
      close();
      ctx.rerender();
    };
  };

  // --- 5. Compras (PO) ---
  const openPurchaseModal = () => {
    const items = [{ sku: state.products[0]?.sku || "", qty: 1, cost: 0 }];
    const renderBody = () => {
      open(
        "Nova Ordem de Compra",
        `
          <div class="field-grid-2">
            <div class="field">
              <label>Fornecedor *</label>
              <input id="po-sup" list="po-sup-list" placeholder="Nome do fornecedor" />
              <datalist id="po-sup-list">
                ${state.suppliers.map((s) => `<option value="${h(s.name)}">`).join("")}
              </datalist>
            </div>
            <div class="field">
              <label>Número do Pedido</label>
              <input id="po-num" value="OC-${Date.now().toString().slice(-5)}" />
            </div>
          </div>
          <div id="po-items-list">
            ${items
              .map(
                (it, idx) => `
              <div class="field-grid-3" style="align-items:end;margin-bottom:8px">
                <div class="field" style="margin:0">
                  <label>Produto</label>
                  <select data-po-sku="${idx}">
                    ${state.products.filter((p) => !p.linkedPackSku).map((p) => `<option value="${h(p.sku)}" ${p.sku === it.sku ? "selected" : ""}>${h(p.name)}</option>`).join("")}
                  </select>
                </div>
                <div class="field" style="margin:0"><label>Qtd.</label><input type="number" min="1" data-po-qty="${idx}" value="${it.qty}" /></div>
                <div class="field" style="margin:0"><label>Custo Unit.</label><input type="number" step="0.01" min="0" data-po-cost="${idx}" value="${it.cost}" /></div>
              </div>
            `,
              )
              .join("")}
          </div>
          <button type="button" class="btn sm" id="po-add-item">+ Adicionar Item</button>
        `,
        `
          <button class="btn" id="m-cancel">Cancelar</button>
          <button class="btn primary" id="po-save">Criar Pedido</button>
        `,
        "wide",
      );

      bodyEl.querySelector("#po-add-item").onclick = () => {
        items.push({ sku: state.products[0]?.sku || "", qty: 1, cost: 0 });
        renderBody();
      };
      bodyEl.querySelectorAll("[data-po-sku]").forEach((s) => {
        s.onchange = (e) => (items[Number(s.dataset.poSku)].sku = e.target.value);
      });
      bodyEl.querySelectorAll("[data-po-qty]").forEach((inp) => {
        inp.oninput = (e) => (items[Number(inp.dataset.poQty)].qty = Number(e.target.value) || 1);
      });
      bodyEl.querySelectorAll("[data-po-cost]").forEach((inp) => {
        inp.oninput = (e) => (items[Number(inp.dataset.poCost)].cost = Number(e.target.value) || 0);
      });
      actionsEl.querySelector("#m-cancel").onclick = close;
      actionsEl.querySelector("#po-save").onclick = async () => {
        const supplier = bodyEl.querySelector("#po-sup").value.trim() || "Fornecedor";
        const number = bodyEl.querySelector("#po-num").value.trim();
        const mapped = items.map((it) => {
          const prod = state.products.find((p) => p.sku === it.sku);
          return {
            sku: it.sku,
            name: prod?.name || it.sku,
            qty: it.qty,
            cost: it.cost,
          };
        });
        const total = mapped.reduce((s, i) => s + i.qty * i.cost, 0);
        state.purchases.push({
          id: "po-" + Date.now(),
          number,
          supplier,
          createdAt: new Date().toISOString(),
          status: "pending",
          total,
          items: mapped,
        });
        await persist("purchases", state.purchases);
        ctx.toast("Ordem de compra criada!");
        close();
        ctx.rerender();
      };
    };
    renderBody();
  };

  const openPurchaseDetailsModal = (index) => {
    const po = state.purchases[index];
    if (!po) return;
    open(
      `Pedido ${po.number || ""}`,
      `
        <p><strong>Fornecedor:</strong> ${h(po.supplier)}<br>
        <strong>Data:</strong> ${formatDateOnly(po.createdAt || po.date)}<br>
        <strong>Total:</strong> <span class="mono">${fmt(po.total)}</span></p>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Item</th><th>Qtd.</th><th>Custo</th><th>Subtotal</th></tr></thead>
            <tbody>
              ${(po.items || []).map((i) => `<tr><td>${h(i.name)}</td><td class="mono">${i.qty}</td><td class="mono">${fmt(i.cost)}</td><td class="mono">${fmt(i.qty * i.cost)}</td></tr>`).join("")}
            </tbody>
          </table>
        </div>
      `,
      `<button class="btn primary" id="m-cancel">Fechar</button>`,
      "wide",
    );
    actionsEl.querySelector("#m-cancel").onclick = close;
  };

  // --- 6. Fornecedor / Cliente / Despesa ---
  const openSupplierModal = () => {
    open(
      "Novo Fornecedor",
      `
        <div class="field"><label>Nome / Razão Social *</label><input id="s-name" required /></div>
        <div class="field-grid-2">
          <div class="field"><label>CNPJ / CPF</label><input id="s-cnpj" /></div>
          <div class="field"><label>Telefone</label><input id="s-phone" /></div>
        </div>
        <div class="field"><label>Categoria</label><input id="s-cat" placeholder="Ex.: Bebidas, Mercearia" /></div>
      `,
      `<button class="btn" id="m-cancel">Cancelar</button><button class="btn primary" id="s-save">Salvar</button>`,
    );
    actionsEl.querySelector("#m-cancel").onclick = close;
    actionsEl.querySelector("#s-save").onclick = async () => {
      const name = bodyEl.querySelector("#s-name").value.trim();
      if (!name) return ctx.toast("Informe o nome do fornecedor");
      state.suppliers.push({
        id: "sup-" + Date.now(),
        name,
        cnpj: bodyEl.querySelector("#s-cnpj").value.trim(),
        phone: bodyEl.querySelector("#s-phone").value.trim(),
        category: bodyEl.querySelector("#s-cat").value.trim(),
      });
      await persist("suppliers", state.suppliers);
      ctx.toast("Fornecedor cadastrado!");
      close();
      ctx.rerender();
    };
  };

  const openCustomerModal = (onCreated) => {
    open(
      "Novo Cliente",
      `
        <div class="field"><label>Nome completo *</label><input id="c-name" required /></div>
        <div class="field-grid-2">
          <div class="field"><label>CPF</label><input id="c-cpf" /></div>
          <div class="field"><label>Telefone</label><input id="c-phone" /></div>
        </div>
      `,
      `<button class="btn" id="m-cancel">Cancelar</button><button class="btn primary" id="c-save">Cadastrar</button>`,
    );
    actionsEl.querySelector("#m-cancel").onclick = close;
    actionsEl.querySelector("#c-save").onclick = async () => {
      const name = bodyEl.querySelector("#c-name").value.trim();
      if (!name) return ctx.toast("Informe o nome do cliente");
      state.customers.push({
        id: "customer-" + Date.now(),
        name,
        cpf: bodyEl.querySelector("#c-cpf").value.trim(),
        phone: bodyEl.querySelector("#c-phone").value.trim(),
      });
      const idx = state.customers.length - 1;
      await persist("customers", state.customers);
      ctx.toast("Cliente cadastrado!");
      close();
      if (onCreated) onCreated(idx);
      else ctx.rerender();
    };
  };

  const openQuickCustomer = (onCreated) => openCustomerModal(onCreated);

  const openCustomerDetailsModal = (index) => {
    const cust = state.customers[index];
    if (!cust) return;
    const custSales = getCustomerSales(cust);
    const debt = customerDebt(cust);

    open(
      `Cliente · ${cust.name}`,
      `
        <div class="kpi-grid" style="grid-template-columns:repeat(2,1fr);gap:10px;margin-bottom:14px">
          <div class="kpi-card" style="padding:12px">
            <div class="kpi-top"><span>Total de Compras</span></div>
            <div class="kpi-value" style="font-size:18px">${custSales.length}</div>
          </div>
          <div class="kpi-card" style="padding:12px">
            <div class="kpi-top"><span>Saldo Fiado em Aberto</span></div>
            <div class="kpi-value" style="font-size:18px;color:${debt > 0 ? "var(--warn)" : "var(--ok)"}">${fmt(debt)}</div>
          </div>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Data</th><th>Total</th><th>Em Aberto</th><th>Ação</th></tr></thead>
            <tbody>
              ${
                custSales.length
                  ? custSales
                      .map(({ sale, index: sIdx }) => {
                        const bal = creditBalance(sale);
                        return `
                          <tr>
                            <td class="mono">${formatDateTime(sale.date)}</td>
                            <td class="mono">${fmt(sale.total)}</td>
                            <td class="mono"><span class="pill ${bal > 0 ? "pill-warn" : "pill-ok"}">${fmt(bal)}</span></td>
                            <td>
                              ${
                                bal > 0
                                  ? `<button class="btn sm primary" data-pay-sale="${sIdx}">Receber</button>`
                                  : "Quitado"
                              }
                            </td>
                          </tr>
                        `;
                      })
                      .join("")
                  : `<tr><td colspan="4" class="empty-state">Sem compras vinculadas.</td></tr>`
              }
            </tbody>
          </table>
        </div>
      `,
      `<button class="btn" id="m-cancel">Fechar</button>`,
      "wide",
    );

    actionsEl.querySelector("#m-cancel").onclick = close;
    bodyEl.querySelectorAll("[data-pay-sale]").forEach((btn) => {
      btn.onclick = async () => {
        const sIdx = Number(btn.dataset.paySale);
        const sale = state.sales[sIdx];
        const bal = creditBalance(sale);
        const val = prompt(`Valor a receber (em aberto: ${fmt(bal)}):`, bal.toFixed(2));
        if (val === null) return;
        const amt = Math.min(bal, Math.max(0, Number(val.replace(",", ".")) || 0));
        if (amt <= 0) return;
        const method = prompt("Forma de pagamento (Pix, Dinheiro, Débito, Crédito):", "Pix") || "Pix";
        sale.creditPaid = Number(((Number(sale.creditPaid) || 0) + amt).toFixed(2));
        sale.creditPayments = sale.creditPayments || [];
        sale.creditPayments.push({ amount: amt, method, date: new Date().toISOString() });
        sale.creditStatus = creditBalance(sale) <= 0.009 ? "paid" : "partial";
        await persist("sales", state.sales);
        ctx.toast("Pagamento registrado!");
        openCustomerDetailsModal(index);
        ctx.rerender();
      };
    });
  };

  const openExpenseModal = (index = -1) => {
    const isEdit = index >= 0;
    const e = isEdit ? state.expenses[index] : {};
    open(
      isEdit ? "Editar Despesa" : "Nova Despesa",
      `
        <div class="field"><label>Descrição *</label><input id="e-desc" value="${h(e.description || "")}" required /></div>
        <div class="field-grid-3">
          <div class="field"><label>Categoria</label><input id="e-cat" value="${h(e.category || "Operacional")}" /></div>
          <div class="field"><label>Valor (R$) *</label><input id="e-val" type="number" step="0.01" min="0" value="${Number(e.amount) || ""}" required /></div>
          <div class="field"><label>Pagamento</label><input id="e-pay" value="${h(e.payment || "Pix")}" /></div>
        </div>
      `,
      `<button class="btn" id="m-cancel">Cancelar</button><button class="btn primary" id="e-save">Salvar</button>`,
    );
    actionsEl.querySelector("#m-cancel").onclick = close;
    actionsEl.querySelector("#e-save").onclick = async () => {
      const description = bodyEl.querySelector("#e-desc").value.trim();
      const amount = Number(bodyEl.querySelector("#e-val").value) || 0;
      if (!description || amount <= 0) return ctx.toast("Preencha descrição e valor");
      const next = {
        id: e.id || "exp-" + Date.now(),
        description,
        category: bodyEl.querySelector("#e-cat").value.trim() || "Geral",
        amount,
        payment: bodyEl.querySelector("#e-pay").value.trim() || "Pix",
        date: e.date || new Date().toISOString(),
      };
      if (isEdit) state.expenses[index] = next;
      else state.expenses.push(next);
      await persist("expenses", state.expenses);
      ctx.toast("Despesa salva!");
      close();
      ctx.rerender();
    };
  };

  // --- 7. Assistente IA ---
  const openInventoryAI = (autoAnalyze = true, mode = "inventory") => {
    const isProd = mode === "product";
    open(
      isProd ? "Assistente IA de Produtos" : "Assistente IA do Estoque",
      `
        <div class="ai-suggestions">
          ${
            isProd
              ? `<button type="button" class="btn sm" data-q="Quais produtos têm margem baixa ou preço que merece revisão?">Revisar preços e margens</button>
                 <button type="button" class="btn sm" data-q="Quais produtos têm pouca saída e poderiam receber promoção?">Sugestões de promoção</button>`
              : `<button type="button" class="btn sm" data-q="Quais produtos devo repor primeiro e por quê?">Prioridades de reposição</button>
                 <button type="button" class="btn sm" data-q="Quais produtos estão parados ou com possível excesso?">Estoque parado</button>
                 <button type="button" class="btn sm" data-q="Quais produtos têm maior risco de faltar em breve?">Risco de ruptura</button>`
          }
        </div>
        <div class="field">
          <label>Pergunte para a IA</label>
          <textarea id="ai-q" rows="2" placeholder="Ex.: O que devo comprar esta semana?"></textarea>
        </div>
        <div id="ai-res" class="ai-box">Pronto para analisar seus dados dos últimos 90 dias.</div>
      `,
      `<button class="btn" id="m-cancel">Fechar</button><button class="btn ai" id="ai-send">${icon("sparkles", 15)} Analisar</button>`,
      "wide",
    );

    const runAI = async (question) => {
      const q = String(question || bodyEl.querySelector("#ai-q").value || "").trim();
      if (!q) return;
      bodyEl.querySelector("#ai-q").value = q;
      const box = bodyEl.querySelector("#ai-res");
      const btn = actionsEl.querySelector("#ai-send");
      btn.disabled = true;
      box.textContent = "Analisando estoque, catálogo e vendas dos últimos 90 dias...";
      try {
        const data = await askInventoryAIRequest(q);
        box.innerHTML = String(data.answer || "")
          .replace(/[*_`#]/g, "")
          .split(/\r?\n/)
          .filter(Boolean)
          .map((line) => `<p style="margin:0 0 8px">${h(line)}</p>`)
          .join("");
      } catch (err) {
        box.innerHTML = `<span style="color:var(--danger)">${h(err.message)}</span>`;
      } finally {
        btn.disabled = false;
      }
    };

    actionsEl.querySelector("#m-cancel").onclick = close;
    actionsEl.querySelector("#ai-send").onclick = () => runAI();
    bodyEl.querySelectorAll("[data-q]").forEach((b) => {
      b.onclick = () => runAI(b.dataset.q);
    });
    if (autoAnalyze) {
      runAI(
        isProd
          ? "Analise os produtos cadastrados, margens, preços e oportunidades de promoção."
          : "Analise o estoque atual e apresente as prioridades de reposição e riscos de ruptura.",
      );
    }
  };

  const openProductAI = () => openInventoryAI(true, "product");

  // --- 8. Leitor de Código de Barras (Câmera) ---
  const openBarcodeScanner = async (onDetected) => {
    open(
      "Leitor de Código de Barras",
      `
        <video id="scan-video" autoplay playsinline style="width:100%;border-radius:12px;background:#000;max-height:280px;object-fit:cover"></video>
        <p id="scan-status" style="color:var(--muted);font-size:12.5px;margin:10px 0 0">Aponte a câmera para o código de barras...</p>
      `,
      `<button class="btn" id="m-cancel">Fechar</button>`,
    );
    actionsEl.querySelector("#m-cancel").onclick = close;

    try {
      activeScannerStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
      });
      const video = bodyEl.querySelector("#scan-video");
      video.srcObject = activeScannerStream;
      if ("BarcodeDetector" in window) {
        const detector = new window.BarcodeDetector();
        const tick = async () => {
          if (!activeScannerStream) return;
          try {
            const codes = await detector.detect(video);
            if (codes.length && codes[0].rawValue) {
              const val = codes[0].rawValue;
              close();
              onDetected(val);
              return;
            }
          } catch {}
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      } else {
        bodyEl.querySelector("#scan-status").textContent =
          "Seu navegador não suporta leitura automática pela câmera. Use um leitor USB ou digite no campo de busca.";
      }
    } catch {
      bodyEl.querySelector("#scan-status").textContent =
        "Não foi possível acessar a câmera.";
    }
  };

  // --- 9. Alterar Senha ---
  const openChangePasswordModal = () => {
    open(
      "Alterar Minha Senha",
      `
        <div class="field"><label>Senha atual</label><input id="pw-cur" type="password" /></div>
        <div class="field"><label>Nova senha (mín. 8 caracteres)</label><input id="pw-new" type="password" minlength="8" /></div>
      `,
      `<button class="btn" id="m-cancel">Cancelar</button><button class="btn primary" id="pw-save">Atualizar Senha</button>`,
    );
    actionsEl.querySelector("#m-cancel").onclick = close;
    actionsEl.querySelector("#pw-save").onclick = async () => {
      try {
        await accountApi("/api/password", {
          method: "POST",
          body: JSON.stringify({
            currentPassword: bodyEl.querySelector("#pw-cur").value,
            newPassword: bodyEl.querySelector("#pw-new").value,
          }),
        });
        ctx.toast("Senha alterada com sucesso!");
        close();
      } catch (err) {
        ctx.toast(err.message);
      }
    };
  };

  // --- 10. Cupom Não Fiscal / Recibo ---
  const openReceiptModal = (sale) => {
    const b = state.business || {};
    open(
      "Comprovante da Venda",
      `
        <div class="receipt-preview" id="receipt-print-area">
          <div style="text-align:center">
            <strong>${h(b.name || "Mercado Operação")}</strong><br>
            ${b.cnpj ? `CNPJ: ${h(b.cnpj)}<br>` : ""}
            ${b.address ? `${h(b.address)}<br>` : ""}
            <small>CUPOM NÃO FISCAL</small>
          </div>
          <hr>
          <div>Data: ${formatDateTime(sale.date)}</div>
          <div>Operador: ${h(sale.operatorName || "Admin")}</div>
          ${sale.customerName ? `<div>Cliente: ${h(sale.customerName)}</div>` : ""}
          <hr>
          ${(sale.items || [])
            .map(
              (i) => `
            <div style="display:flex;justify-content:space-between;gap:8px">
              <span>${i.qty}x ${h(i.name)}</span>
              <span>${fmt(i.qty * i.price)}</span>
            </div>
          `,
            )
            .join("")}
          <hr>
          <div style="display:flex;justify-content:space-between;font-weight:700;font-size:14px">
            <span>TOTAL</span>
            <span>${fmt(sale.total)}</span>
          </div>
          <div>Pagamento: ${h(sale.payment)}</div>
          ${sale.change > 0 ? `<div>Troco: ${fmt(sale.change)}</div>` : ""}
          <hr>
          <div style="text-align:center"><small>Obrigado pela preferência!</small></div>
        </div>
      `,
      `
        <button class="btn" id="m-cancel">Fechar</button>
        <button class="btn primary" id="m-print">${icon("printer", 15)} Imprimir Cupom</button>
      `,
    );
    actionsEl.querySelector("#m-cancel").onclick = close;
    actionsEl.querySelector("#m-print").onclick = () => window.print();
  };

  return {
    close,
    isOpen,
    openRegisterModal,
    openProductModal,
    openPromotionModal,
    openReceiveLotModal,
    openAdjustStockModal,
    openPurchaseModal,
    openPurchaseDetailsModal,
    openSupplierModal,
    openCustomerModal,
    openQuickCustomer,
    openCustomerDetailsModal,
    openExpenseModal,
    openInventoryAI,
    openProductAI,
    openBarcodeScanner,
    openChangePasswordModal,
    openReceiptModal,
  };
}
