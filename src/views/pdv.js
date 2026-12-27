import {
  state,
  productStock,
  isPromotionActive,
  effectiveProductPrice,
  recalculateCartPromos,
  cartLineTotal,
  cartLineDiscount,
  consumeProductLots,
} from "../core/store.js";
import { fmt, h, productVisual } from "../core/utils.js";
import { persist } from "../core/api.js";
import { icon } from "../core/icons.js";

let paymentState = {
  first: "Pix",
  split: false,
  second: "Dinheiro",
  secondAmount: "",
  cashReceived: "",
  customerIdx: "",
  dueDate: "",
};

export function renderPDV(container, ctx) {
  state.pdvCategory = "";

  const isFullscreen = document
    .querySelector("#app-shell")
    ?.classList.contains("pdv-fullscreen");

  container.innerHTML = `
    <div class="pdv-layout">
      <div class="pdv-catalog-panel">
        <div class="pdv-search-bar">
          <div class="search-box">
            ${icon("search", 16)}
            <input
              type="search"
              id="pdv-search-input"
              placeholder="Buscar produto ou bipar código de barras (F2)..."
              value="${h(state.pdvSearch)}"
              autocomplete="off"
            />
          </div>
          <button class="btn" id="pdv-camera-btn" title="Ler código pela câmera">
            ${icon("camera", 16)} Câmera
          </button>
          <button class="btn" id="pdv-focus-btn" title="Expandir Frente de Caixa">
            ${isFullscreen ? "Sair Tela Cheia" : "Modo Foco"}
          </button>
        </div>

        <div class="pdv-grid" id="pdv-product-grid"></div>
      </div>

      <aside class="pdv-checkout" id="pdv-checkout-panel"></aside>
    </div>
  `;

  const getFiltered = () => {
    const q = state.pdvSearch.trim().toLocaleLowerCase("pt-BR");
    return state.products.filter((p) => {
      return (
        !q ||
        [p.name, p.sku, p.cat, p.brand, p.packBarcode, p.unitBarcode].some(
          (v) =>
            String(v || "")
              .toLocaleLowerCase("pt-BR")
              .includes(q),
        )
      );
    });
  };

  const renderGridOnly = () => {
    const grid = container.querySelector("#pdv-product-grid");
    if (!grid) return;
    const filtered = getFiltered();
    grid.innerHTML = filtered.length
      ? filtered
          .slice(0, 60)
          .map((p) => {
            const stock = productStock(p);
            const perUnit = Number(p.stockPerUnit) || 1;
            const available = Math.floor(stock / perUnit);
            const promo = isPromotionActive(p);
            const price = effectiveProductPrice(p);
            return `
              <button class="pdv-product-card" data-sku="${h(p.sku)}" ${available <= 0 ? "disabled" : ""}>
                ${promo ? `<span class="pdv-promo-tag">PROMO</span>` : ""}
                <div class="pdv-card-media">${productVisual(p)}</div>
                <div class="pdv-card-name">${h(p.name)}</div>
                <div class="pdv-card-foot">
                  <span class="pdv-card-price">${fmt(price)}</span>
                  <span class="pdv-card-stock">${available > 0 ? `${available} disp.` : "Sem estoque"}</span>
                </div>
              </button>
            `;
          })
          .join("")
      : `<div class="card empty-state" style="grid-column:1/-1"><strong>Nenhum produto encontrado</strong>Tente outro termo ou cadastre o produto.</div>`;

    grid.querySelectorAll(".pdv-product-card").forEach((card) => {
      card.addEventListener("click", () => {
        const p = state.products.find((x) => x.sku === card.dataset.sku);
        if (p) {
          addProductToCart(p, ctx);
          renderCartOnly();
        }
      });
    });
  };

  const renderCartOnly = () => {
    const panel = container.querySelector("#pdv-checkout-panel");
    if (!panel) return;
    recalculateCartPromos();
    const total = state.cart.reduce((s, item) => s + cartLineTotal(item), 0);
    const discount = state.cart.reduce(
      (s, item) => s + cartLineDiscount(item),
      0,
    );

    panel.innerHTML = `
      <div class="checkout-head">
        <div>
          <h3>Carrinho da Venda</h3>
          <span class="badge-sub">${
            state.cart.length
              ? `${state.cart.reduce((s, i) => s + i.qty, 0)} item(ns) · ${state.cart.length} produto(s)`
              : "Nenhum item adicionado"
          }</span>
        </div>
        ${
          state.cart.length
            ? `<button class="btn sm danger" id="pdv-clear-cart">Limpar</button>`
            : ""
        }
      </div>

      <div class="checkout-items" id="pdv-cart-items">
        ${
          state.cart.length
            ? state.cart
                .map(
                  (item, idx) => `
                <div class="cart-line">
                  <div>
                    <span class="cart-line-name">${h(item.name)}</span>
                    <span class="cart-line-sub">${fmt(item.regularPrice)} / ${h(item.saleUnit || item.unit || "un.")}</span>
                    ${
                      item.promoEligibleUnits > 0
                        ? `<span class="cart-promo-ok">✓ Promo aplicada em ${item.promoEligibleUnits} un.</span>`
                        : ""
                    }
                    <div class="cart-qty-ctrl">
                      <button type="button" data-qty-idx="${idx}" data-delta="-1">−</button>
                      <input type="number" min="1" value="${item.qty}" data-qty-input="${idx}" />
                      <button type="button" data-qty-idx="${idx}" data-delta="1">+</button>
                    </div>
                  </div>
                  <div class="cart-line-right">
                    <span class="cart-line-total">${fmt(cartLineTotal(item))}</span>
                    <button type="button" class="btn sm danger" data-remove-idx="${idx}">${icon("trash", 13)}</button>
                  </div>
                </div>
              `,
                )
                .join("")
            : `<div class="empty-state" style="padding:28px 12px"><strong>Caixa livre</strong>Busque ou clique em um produto ao lado para iniciar.</div>`
        }
      </div>

      <div class="checkout-summary">
        ${
          discount > 0
            ? `<div class="summary-row savings"><span>Desconto promocional</span><span class="mono">− ${fmt(discount)}</span></div>`
            : ""
        }
        <div class="summary-row grand">
          <span>Total</span>
          <span class="mono">${fmt(total)}</span>
        </div>
      </div>

      <div class="checkout-payment">
        <div class="pay-methods">
          ${["Pix", "Dinheiro", "Débito", "Crédito", "Fiado"]
            .map(
              (m) =>
                `<button type="button" class="pay-pill ${paymentState.first === m ? "active" : ""}" data-pay="${m}">${m}</button>`,
            )
            .join("")}
        </div>

        <label class="checkbox-row" style="margin:2px 0">
          <input type="checkbox" id="pdv-split-toggle" ${paymentState.split ? "checked" : ""} />
          <span>Dividir em 2 formas de pagamento</span>
        </label>

        ${
          paymentState.split
            ? `<div class="field-grid-2">
                <div class="field" style="margin:0">
                  <label>2ª forma</label>
                  <select id="pdv-second-method">
                    ${["Pix", "Dinheiro", "Débito", "Crédito", "Fiado"]
                      .map(
                        (m) =>
                          `<option value="${m}" ${paymentState.second === m ? "selected" : ""}>${m}</option>`,
                      )
                      .join("")}
                  </select>
                </div>
                <div class="field" style="margin:0">
                  <label>Valor da 2ª forma (R$)</label>
                  <input type="number" step="0.01" min="0" id="pdv-second-amount" value="${h(paymentState.secondAmount)}" placeholder="0,00" />
                </div>
              </div>`
            : ""
        }

        <div id="pdv-dynamic-pay"></div>

        <button type="button" class="btn primary lg full" id="pdv-finish-btn" ${!state.cart.length ? "disabled" : ""}>
          ${icon("check", 18)} Finalizar Venda · ${fmt(total)} (F9)
        </button>
      </div>
    `;

    panel.querySelector("#pdv-clear-cart")?.addEventListener("click", () => {
      if (confirm("Cancelar todos os itens do carrinho?")) {
        state.cart = [];
        renderCartOnly();
      }
    });

    panel.querySelectorAll("[data-qty-idx]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.qtyIdx);
        const delta = Number(btn.dataset.delta);
        setCartItemQty(idx, (state.cart[idx]?.qty || 0) + delta, ctx);
        renderCartOnly();
      });
    });

    panel.querySelectorAll("[data-qty-input]").forEach((inp) => {
      inp.addEventListener("change", () => {
        const idx = Number(inp.dataset.qtyInput);
        setCartItemQty(idx, Number(inp.value) || 1, ctx);
        renderCartOnly();
      });
    });

    panel.querySelectorAll("[data-remove-idx]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.cart.splice(Number(btn.dataset.removeIdx), 1);
        renderCartOnly();
      });
    });

    panel.querySelectorAll(".pay-pill").forEach((btn) => {
      btn.addEventListener("click", () => {
        paymentState.first = btn.dataset.pay;
        renderCartOnly();
      });
    });

    panel.querySelector("#pdv-split-toggle")?.addEventListener("change", (e) => {
      paymentState.split = e.target.checked;
      renderCartOnly();
    });

    panel.querySelector("#pdv-second-method")?.addEventListener("change", (e) => {
      paymentState.second = e.target.value;
      updateDynamicPaymentUI(panel, total, ctx);
    });

    panel.querySelector("#pdv-second-amount")?.addEventListener("input", (e) => {
      paymentState.secondAmount = e.target.value;
      updateDynamicPaymentUI(panel, total, ctx);
    });

    panel.querySelector("#pdv-finish-btn")?.addEventListener("click", () => {
      completeSale(total, discount, () => {
        renderGridOnly();
        renderCartOnly();
      }, ctx);
    });

    updateDynamicPaymentUI(panel, total, ctx);
  };

  // Search & Category bindings (no full re-render!)
  const searchInput = container.querySelector("#pdv-search-input");
  searchInput?.addEventListener("input", (e) => {
    state.pdvSearch = e.target.value;
    renderGridOnly();
  });
  searchInput?.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && state.pdvSearch.trim()) {
      e.preventDefault();
      const term = state.pdvSearch.trim().toLocaleLowerCase("pt-BR");
      const exact = state.products.find((p) =>
        [p.sku, p.packBarcode, p.unitBarcode].some(
          (code) => String(code || "").toLocaleLowerCase("pt-BR") === term,
        ),
      );
      const target = exact || getFiltered()[0];
      if (target) {
        addProductToCart(target, ctx);
        state.pdvSearch = "";
        searchInput.value = "";
        renderGridOnly();
        renderCartOnly();
        searchInput.focus();
      }
    }
  });

  container.querySelector("#pdv-camera-btn")?.addEventListener("click", () => {
    ctx.modals.openBarcodeScanner((code) => {
      const exact = state.products.find((p) =>
        [p.sku, p.packBarcode, p.unitBarcode].some(
          (c) => String(c || "") === String(code),
        ),
      );
      if (exact) {
        addProductToCart(exact, ctx);
        state.pdvSearch = "";
        if (searchInput) searchInput.value = "";
      } else {
        state.pdvSearch = code;
        if (searchInput) searchInput.value = code;
      }
      renderGridOnly();
      renderCartOnly();
    });
  });

  container.querySelector("#pdv-focus-btn")?.addEventListener("click", (e) => {
    const shell = document.querySelector("#app-shell");
    const active = shell?.classList.toggle("pdv-fullscreen");
    e.currentTarget.textContent = active ? "Sair Tela Cheia" : "Modo Foco";
  });

  renderGridOnly();
  renderCartOnly();
}

function addProductToCart(product, ctx) {
  const stock = productStock(product);
  const perUnit = Number(product.stockPerUnit) || 1;
  const maxQty = Math.floor(stock / perUnit);
  if (maxQty <= 0) {
    ctx.toast("Produto sem estoque disponível");
    return;
  }
  const existing = state.cart.find((i) => i.sku === product.sku);
  if (existing) {
    if (existing.qty + 1 > maxQty) {
      ctx.toast("Quantidade máxima em estoque atingida");
      return;
    }
    existing.qty += 1;
  } else {
    state.cart.push({
      sku: product.sku,
      name: product.name,
      price: Number(product.price) || 0,
      regularPrice: Number(product.price) || 0,
      promoPrice: Number(product.promoPrice) || 0,
      qty: 1,
      unit: product.unit || "un.",
      saleUnit: product.linkedPackSku ? "un." : product.unit || "un.",
      stockOwnerSku: product.linkedPackSku || product.sku,
      stockPerUnit: perUnit,
      stock,
      isPackage: Number(product.packQty) > 1 && !product.linkedPackSku,
    });
  }
}

function setCartItemQty(index, newQty, ctx) {
  const item = state.cart[index];
  if (!item) return;
  if (newQty <= 0) {
    state.cart.splice(index, 1);
    return;
  }
  const product = state.products.find((p) => p.sku === item.sku);
  const stock = productStock(product || item);
  const maxQty = Math.floor(stock / (Number(item.stockPerUnit) || 1));
  if (newQty > maxQty) {
    ctx.toast(`Estoque máximo disponível: ${maxQty}`);
    item.qty = Math.max(1, maxQty);
  } else {
    item.qty = Math.floor(newQty);
  }
}

function getPaymentPlan(total) {
  const split = paymentState.split;
  const secondAmt = split ? Number(paymentState.secondAmount) || 0 : 0;
  const firstAmt = split ? Number((total - secondAmt).toFixed(2)) : total;
  const parts = split
    ? [
        { method: paymentState.first, amount: firstAmt },
        { method: paymentState.second, amount: secondAmt },
      ]
    : [{ method: paymentState.first, amount: total }];
  return { split, firstAmt, secondAmt, parts };
}

function updateDynamicPaymentUI(panel, total, ctx) {
  const host = panel.querySelector("#pdv-dynamic-pay");
  if (!host) return;
  const plan = getPaymentPlan(total);
  const hasCash = plan.parts.some((p) => p.method === "Dinheiro");
  const hasFiado = plan.parts.some((p) => p.method === "Fiado");
  const cashPart = plan.parts
    .filter((p) => p.method === "Dinheiro")
    .reduce((s, p) => s + p.amount, 0);

  let html = "";
  if (hasCash) {
    html += `
      <div class="field" style="margin:0">
        <label>Valor recebido em dinheiro (R$)</label>
        <input type="number" step="0.01" min="0" id="pdv-cash-received" value="${h(paymentState.cashReceived)}" placeholder="0,00" />
        <div class="quick-cash">
          <button type="button" class="btn sm" data-cash-exact="${cashPart.toFixed(2)}">Exato</button>
          ${[10, 20, 50, 100]
            .map(
              (v) =>
                `<button type="button" class="btn sm" data-cash-add="${v}">+R$ ${v}</button>`,
            )
            .join("")}
        </div>
      </div>
    `;
  }

  if (hasFiado) {
    html += `
      <div class="field" style="margin:0">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <label>Cliente do Fiado *</label>
          <button type="button" class="btn sm" id="pdv-quick-cust">+ Novo</button>
        </div>
        <select id="pdv-credit-customer">
          <option value="">Selecione o cliente</option>
          ${state.customers
            .map(
              (c, i) =>
                `<option value="${i}" ${String(paymentState.customerIdx) === String(i) ? "selected" : ""}>${h(c.name)}${c.phone ? ` · ${h(c.phone)}` : ""}</option>`,
            )
            .join("")}
        </select>
      </div>
      <div class="field" style="margin:0">
        <label>Vencimento (opcional)</label>
        <input type="date" id="pdv-credit-due" value="${h(paymentState.dueDate)}" />
      </div>
    `;
  }

  let bannerText = "";
  let bannerDue = false;
  if (!state.cart.length) {
    bannerText = "Adicione produtos para calcular o pagamento.";
  } else if (
    plan.split &&
    (plan.secondAmt <= 0 ||
      plan.secondAmt >= total ||
      paymentState.first === paymentState.second)
  ) {
    bannerText =
      paymentState.first === paymentState.second
        ? "Escolha formas de pagamento diferentes."
        : "Informe um valor válido para a 2ª forma (menor que o total).";
    bannerDue = true;
  } else if (hasCash) {
    const tendered = Number(paymentState.cashReceived) || 0;
    if (tendered < cashPart) {
      bannerText = `Dinheiro: ${fmt(cashPart)} · Falta receber ${fmt(cashPart - tendered)}`;
      bannerDue = true;
    } else {
      const change = tendered - cashPart;
      bannerText =
        change > 0
          ? `Troco a devolver: ${fmt(change)}`
          : "Valor exato em dinheiro";
    }
  } else if (hasFiado) {
    const cust = state.customers[Number(paymentState.customerIdx)];
    bannerText = cust
      ? `Fiado para ${cust.name} · ${fmt(plan.parts.find((p) => p.method === "Fiado").amount)}`
      : "Selecione o cliente para venda fiada";
    bannerDue = true;
  } else {
    bannerText = `Total a receber: ${fmt(total)}`;
  }

  html += `<div class="change-banner ${bannerDue ? "due" : ""}">${h(bannerText)}</div>`;
  host.innerHTML = html;

  host.querySelector("#pdv-cash-received")?.addEventListener("input", (e) => {
    paymentState.cashReceived = e.target.value;
    updateDynamicPaymentUI(panel, total, ctx);
    const inp = panel.querySelector("#pdv-cash-received");
    if (inp) {
      inp.focus();
      inp.setSelectionRange(inp.value.length, inp.value.length);
    }
  });

  host.querySelectorAll("[data-cash-exact]").forEach((btn) => {
    btn.addEventListener("click", () => {
      paymentState.cashReceived = btn.dataset.cashExact;
      updateDynamicPaymentUI(panel, total, ctx);
    });
  });

  host.querySelectorAll("[data-cash-add]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const cur = Number(paymentState.cashReceived) || 0;
      paymentState.cashReceived = String(cur + Number(btn.dataset.cashAdd));
      updateDynamicPaymentUI(panel, total, ctx);
    });
  });

  host.querySelector("#pdv-credit-customer")?.addEventListener("change", (e) => {
    paymentState.customerIdx = e.target.value;
    updateDynamicPaymentUI(panel, total, ctx);
  });

  host.querySelector("#pdv-credit-due")?.addEventListener("change", (e) => {
    paymentState.dueDate = e.target.value;
  });

  host.querySelector("#pdv-quick-cust")?.addEventListener("click", () => {
    ctx.modals.openQuickCustomer((newIdx) => {
      paymentState.customerIdx = String(newIdx);
      updateDynamicPaymentUI(panel, total, ctx);
    });
  });
}

async function completeSale(total, discount, onDone, ctx) {
  if (!state.cart.length) return;
  if (!state.register.open) {
    ctx.toast("Abra o caixa antes de finalizar a venda");
    ctx.modals.openRegisterModal();
    return;
  }

  const plan = getPaymentPlan(total);
  if (
    plan.split &&
    (plan.secondAmt <= 0 ||
      plan.secondAmt >= total ||
      paymentState.first === paymentState.second)
  ) {
    ctx.toast("Confira os valores da divisão de pagamento");
    return;
  }

  const hasFiado = plan.parts.some((p) => p.method === "Fiado");
  const debt = plan.parts
    .filter((p) => p.method === "Fiado")
    .reduce((s, p) => s + p.amount, 0);
  const customer =
    hasFiado && paymentState.customerIdx !== ""
      ? state.customers[Number(paymentState.customerIdx)]
      : null;

  if (hasFiado && !customer) {
    ctx.toast("Selecione ou cadastre o cliente para venda fiada");
    return;
  }

  const cashPart = plan.parts
    .filter((p) => p.method === "Dinheiro")
    .reduce((s, p) => s + p.amount, 0);
  const cashReceived = cashPart > 0 ? Number(paymentState.cashReceived) || 0 : 0;
  if (cashPart > 0 && cashReceived < cashPart) {
    ctx.toast("O valor em dinheiro não cobre a parte em dinheiro");
    return;
  }

  const change = Math.max(0, cashReceived - cashPart);
  const sale = {
    id: "sale-" + Date.now() + "-" + Math.random().toString(36).slice(2, 8),
    date: new Date().toISOString(),
    operatorUsername: state.currentUser.username,
    operatorName: state.currentUser.displayName,
    total,
    payment: plan.split ? "Dividido" : paymentState.first,
    payments: plan.parts.map((p) => ({
      method: p.method,
      amount: Number(p.amount.toFixed(2)),
    })),
    received: total - debt,
    change,
    customerId: hasFiado ? customer.id || customer.cpf || customer.name : "",
    customerName: hasFiado ? customer.name : "",
    dueDate: hasFiado ? paymentState.dueDate || "" : "",
    creditAmount: debt,
    creditStatus: debt > 0 ? "open" : "paid",
    creditPaid: 0,
    creditPayments: [],
    items: state.cart.map((x) => ({
      sku: x.sku,
      name: x.name,
      qty: x.qty,
      unit: x.saleUnit || x.unit || "un.",
      isPackage: Boolean(x.isPackage),
      stockUnits: x.qty * (Number(x.stockPerUnit) || 1),
      price: Number((cartLineTotal(x) / Math.max(1, x.qty)).toFixed(2)),
      regularPrice: Number(x.regularPrice) || x.price,
      discount: cartLineDiscount(x),
      promoApplied: Boolean(x.promoEligibleUnits),
      promoEligibleUnits: Number(x.promoEligibleUnits) || 0,
    })),
  };

  state.sales.push(sale);
  const stockMovements = new Map();
  state.cart.forEach((line) => {
    const sku = line.stockOwnerSku || line.sku;
    stockMovements.set(
      sku,
      (stockMovements.get(sku) || 0) + line.qty * (Number(line.stockPerUnit) || 1),
    );
  });
  stockMovements.forEach((units, sku) => {
    const p = state.products.find((item) => item.sku === sku);
    if (p) {
      consumeProductLots(p, units);
      p.stock = Math.max(0, (Number(p.stock) || 0) - units);
    }
  });

  state.cart = [];
  paymentState.cashReceived = "";
  paymentState.secondAmount = "";
  paymentState.split = false;
  paymentState.dueDate = "";

  await Promise.all([
    persist("sales", state.sales),
    persist("products", state.products),
  ]);

  ctx.toast("Venda registrada com sucesso!");
  onDone();
  ctx.modals.openReceiptModal(sale);
}
