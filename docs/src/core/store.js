import { localDateKey, h, fmt } from "./utils.js";

export const state = {
  products: JSON.parse(localStorage.getItem("mc-products") || "[]"),
  sales: JSON.parse(localStorage.getItem("mc-sales") || "[]"),
  customers: JSON.parse(localStorage.getItem("mc-customers") || "[]"),
  suppliers: JSON.parse(localStorage.getItem("mc-suppliers") || "[]"),
  purchases: JSON.parse(localStorage.getItem("mc-purchases") || "[]"),
  expenses: JSON.parse(localStorage.getItem("mc-expenses") || "[]"),
  operators: [],
  cart: [],
  currentUser: JSON.parse(localStorage.getItem("mc-current-user") || "null") || {
    username: "admin",
    displayName: "Administrador",
    role: "admin",
    owner: "admin",
  },
  business: JSON.parse(localStorage.getItem("mc-business") || "null") || {
    name: "Mercado Operação",
    cnpj: "",
    phone: "",
    address: "",
    brandColor: "#0f766e",
    brandLogo: "",
  },
  register: JSON.parse(localStorage.getItem("mc-register") || "null") || {
    open: false,
    opening: 0,
    openedAt: null,
    closedAt: null,
    events: [],
  },
  appearance: JSON.parse(localStorage.getItem("mc-appearance") || "null") || {
    theme: "light",
    scale: 1,
  },
  currentView: "dashboard",
  pdvCategory: "",
  pdvSearch: "",
  salesDateFilter: localDateKey(),
  salesOperatorFilter: "",
  financePeriod: "all",
  viewingCustomerIndex: -1,
  editingProductIndex: -1,
  editingExpenseIndex: -1,
  editingPurchaseIndex: -1,
  pendingCatalogData: null,
  pendingBrandLogo: "",
  lastSaleReceipt: null,
};

export function replaceArray(target, data) {
  target.splice(0, target.length, ...(Array.isArray(data) ? data : []));
}

// --- Product & Packaging Helpers ---

export function stockOwner(product) {
  if (!product) return null;
  if (product.linkedPackSku) {
    return (
      state.products.find((p) => p.sku === product.linkedPackSku) || product
    );
  }
  return product;
}

export function productStock(product) {
  const owner = stockOwner(product);
  return Math.max(0, Number(owner?.stock) || 0);
}

export function makeUnitVariant(parent) {
  if (!parent || parent.linkedPackSku || !(Number(parent.packQty) > 1)) {
    return false;
  }
  const unitSku =
    String(parent.unitBarcode || "").trim() || `${parent.sku}-UN`;
  const existing = state.products.find(
    (p) => p.linkedPackSku === parent.sku || p.sku === unitSku,
  );
  const unitPrice =
    Number(parent.price) ||
    Number((Number(parent.packPrice || 0) / Number(parent.packQty)).toFixed(2));
  if (existing && existing.linkedPackSku === parent.sku) {
    let changed = false;
    if (parent.catalog?.image && existing.catalog?.image !== parent.catalog.image) {
      existing.catalog = { ...(existing.catalog || {}), ...parent.catalog };
      changed = true;
    }
    return changed;
  }
  if (!existing) {
    state.products.push({
      name: `${parent.name} (Unidade)`,
      sku: unitSku,
      cat: parent.cat || "Outros",
      cost: Number(parent.cost) || 0,
      price: unitPrice,
      stock: 0,
      min: Number(parent.min) || 0,
      unit: parent.unit || "un.",
      location: parent.location || "",
      brand: parent.brand || "",
      emoji: parent.emoji || "📦",
      linkedPackSku: parent.sku,
      stockPerUnit: 1,
      catalog: parent.catalog || null,
    });
    return true;
  }
  return false;
}

export function ensureUnitVariants() {
  let changed = false;
  for (const p of [...state.products]) {
    if (!p.linkedPackSku && Number(p.packQty) > 1 && p.packBarcode) {
      if (makeUnitVariant(p)) changed = true;
    }
  }
  if (changed) {
    localStorage.setItem("mc-products", JSON.stringify(state.products));
  }
  return changed;
}

export function productPackSummary(p) {
  if (!p) return "";
  if (p.linkedPackSku) {
    return `<span class="badge-sub">Unidade vinculada</span>`;
  }
  if (Number(p.packQty) > 1) {
    return `<span class="badge-sub">${h(p.packName || "Pack")} c/ ${Number(p.packQty)} un.</span>`;
  }
  return p.brand ? `<span class="badge-sub">${h(p.brand)}</span>` : "";
}

// --- Promotions ---

export function isPromotionActive(product) {
  if (
    !product ||
    !(
      Number(product.promoPrice) > 0 &&
      Number(product.promoPrice) < Number(product.price || 0)
    )
  ) {
    return false;
  }
  const today = localDateKey();
  return (
    (!product.promoStart || today >= product.promoStart) &&
    (!product.promoEnd || today <= product.promoEnd)
  );
}

export function promoEligibleUnits(product, totalUnits) {
  if (!isPromotionActive(product)) return 0;
  const minQty = Math.max(1, Number(product.promoMinQty) || 1);
  return Math.floor(Math.max(0, totalUnits) / minQty) * minQty;
}

export function effectiveProductPrice(product) {
  if (!product) return 0;
  if (isPromotionActive(product) && (Number(product.promoMinQty) || 1) <= 1) {
    return Number(product.promoPrice);
  }
  return Number(product.price) || 0;
}

// --- Lots & Expiry ---

export function consumeProductLots(product, units) {
  let left = Math.max(0, Number(units) || 0);
  if (!Array.isArray(product?.lots) || !left) return;
  const lots = product.lots
    .filter((l) => Number(l.remaining) > 0)
    .sort((a, b) => {
      const ae = a.expiry || "9999-12-31";
      const be = b.expiry || "9999-12-31";
      return (
        ae.localeCompare(be) ||
        String(a.receivedAt || "").localeCompare(String(b.receivedAt || ""))
      );
    });
  for (const lot of lots) {
    if (!left) break;
    const used = Math.min(left, Number(lot.remaining) || 0);
    lot.remaining -= used;
    left -= used;
  }
}

export function recordUntrackedLot(product, units) {
  const quantity = Math.max(0, Number(units) || 0);
  if (!quantity || !product) return;
  product.lots = Array.isArray(product.lots) ? product.lots : [];
  product.lots.push({
    lotCode: "AJUSTE-" + Date.now(),
    expiry: "",
    receivedAt: new Date().toISOString(),
    packages: 0,
    unitsPerPackage: 1,
    quantity,
    remaining: quantity,
    barcode: "",
    packageCost: 0,
    unitCost: Number(product.cost) || 0,
    untracked: true,
  });
}

export function nextProductExpiry(product) {
  const today = localDateKey();
  const dates = (product?.lots || [])
    .filter((l) => Number(l.remaining) > 0 && l.expiry)
    .map((l) => l.expiry)
    .filter((d) => d >= today)
    .sort();
  return dates[0] || product?.expiry || "";
}

// --- Cart Math ---

export function cartProductQuantity(ownerSku) {
  return state.cart
    .filter((item) => (item.stockOwnerSku || item.sku) === ownerSku)
    .reduce((sum, item) => sum + item.qty * (Number(item.stockPerUnit) || 1), 0);
}

export function cartLineTotal(item) {
  const unitsPerSale = Math.max(1, Number(item.stockPerUnit) || 1);
  const totalUnits = item.qty * unitsPerSale;
  const eligible = Math.min(
    totalUnits,
    Math.max(0, Number(item.promoEligibleUnits) || 0),
  );
  const regularUnit =
    (Number(item.regularPrice) || Number(item.price) || 0) / unitsPerSale;
  const promoUnit =
    (Number(item.promoPrice) ||
      Number(item.regularPrice) ||
      Number(item.price) ||
      0) / unitsPerSale;
  return (totalUnits - eligible) * regularUnit + eligible * promoUnit;
}

export function cartLineDiscount(item) {
  const unitsPerSale = Math.max(1, Number(item.stockPerUnit) || 1);
  const eligible = Math.min(
    item.qty * unitsPerSale,
    Math.max(0, Number(item.promoEligibleUnits) || 0),
  );
  const regularUnit =
    (Number(item.regularPrice) || Number(item.price) || 0) / unitsPerSale;
  const promoUnit =
    (Number(item.promoPrice) ||
      Number(item.regularPrice) ||
      Number(item.price) ||
      0) / unitsPerSale;
  return Math.max(0, regularUnit - promoUnit) * eligible;
}

export function recalculateCartPromos() {
  state.cart.forEach((item) => {
    const product = state.products.find((p) => p.sku === item.sku);
    if (product) {
      item.regularPrice = Number(product.price) || 0;
      item.promoPrice = Number(product.promoPrice) || 0;
      item.price = item.regularPrice;
      item.promoEligibleUnits = 0;
      item.promoApplied = false;
    }
  });
  const groups = new Map();
  state.cart.forEach((item) => {
    const key = item.stockOwnerSku || item.sku;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  });
  groups.forEach((items, key) => {
    const product = state.products.find((p) => p.sku === items[0].sku);
    const totalUnits = cartProductQuantity(key);
    let eligible = promoEligibleUnits(product, totalUnits);
    items.forEach((item) => {
      const lineUnits = item.qty * (Number(item.stockPerUnit) || 1);
      item.promoEligibleUnits = Math.min(lineUnits, eligible);
      item.promoApplied = item.promoEligibleUnits > 0;
      eligible -= item.promoEligibleUnits;
    });
  });
}

// --- Customers & Fiado ---

export function saleCreditAmount(sale) {
  if (!sale) return 0;
  if (Number(sale.creditAmount) > 0) return Number(sale.creditAmount);
  if (sale.payment === "Fiado") return Number(sale.total) || 0;
  if (Array.isArray(sale.payments)) {
    return sale.payments
      .filter((p) => p.method === "Fiado")
      .reduce((s, p) => s + (Number(p.amount) || 0), 0);
  }
  return 0;
}

export function creditBalance(sale) {
  const totalCredit = saleCreditAmount(sale);
  const paid = Number(sale?.creditPaid) || 0;
  return Math.max(0, Number((totalCredit - paid).toFixed(2)));
}

export function getCustomerSales(customer) {
  if (!customer) return [];
  const keys = [customer.id, customer.cpf, customer.name]
    .filter(Boolean)
    .map((v) => String(v).trim().toLocaleLowerCase("pt-BR"));
  return state.sales
    .map((sale, index) => ({ sale, index }))
    .filter(({ sale }) => {
      const ids = [sale.customerId, sale.customerName]
        .filter(Boolean)
        .map((v) => String(v).trim().toLocaleLowerCase("pt-BR"));
      return ids.some((v) => keys.includes(v));
    });
}

export function customerDebt(customer) {
  return getCustomerSales(customer).reduce(
    (sum, { sale }) => sum + creditBalance(sale),
    0,
  );
}

// --- Register (Caixa) ---

export function cashSaleAmount(sale) {
  if (!sale) return 0;
  if (Array.isArray(sale.payments) && sale.payments.length) {
    return sale.payments
      .filter((p) => p.method === "Dinheiro")
      .reduce((s, p) => s + (Number(p.amount) || 0), 0);
  }
  return sale.payment === "Dinheiro" ? Number(sale.total) || 0 : 0;
}

export function registerShiftTotals() {
  const reg = state.register || {};
  const openedAt = reg.openedAt ? new Date(reg.openedAt).getTime() : 0;
  const cashSales = state.sales
    .filter((s) => !openedAt || new Date(s.date).getTime() >= openedAt)
    .reduce((sum, s) => sum + cashSaleAmount(s), 0);

  let cashReceipts = 0;
  state.sales.forEach((s) => {
    (s.creditPayments || []).forEach((cp) => {
      if (
        cp.method === "Dinheiro" &&
        (!openedAt || new Date(cp.date).getTime() >= openedAt)
      ) {
        cashReceipts += Number(cp.amount) || 0;
      }
    });
  });

  const movements = (reg.events || [])
    .filter(
      (ev) =>
        (ev.type === "suprimento" || ev.type === "sangria") &&
        (!openedAt || new Date(ev.at).getTime() >= openedAt),
    )
    .reduce(
      (sum, ev) =>
        sum + (ev.type === "sangria" ? -Number(ev.amount || 0) : Number(ev.amount || 0)),
      0,
    );

  const opening = Number(reg.opening) || 0;
  const expected = Number((opening + cashSales + cashReceipts + movements).toFixed(2));
  return { opening, cashSales, cashReceipts, movements, expected };
}

export function operatorSales(username) {
  return state.sales.filter((s) => (s.operatorUsername || "admin") === username);
}
