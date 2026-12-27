import { state, productStock } from "./core/store.js";
import {
  h,
  validBrandColor,
  contrastFor,
  validBrandLogo,
} from "./core/utils.js";
import { icon } from "./core/icons.js";
import {
  configureApiCallbacks,
  getAuthToken,
  clearAuth,
  signInRequest,
  refreshCurrentUser,
  hydrateData,
  startSyncMonitor,
  flushSyncQueue,
  hasPendingSync,
} from "./core/api.js";
import { createModals } from "./modals/modals.js";

import { renderDashboard } from "./views/dashboard.js";
import { renderPDV } from "./views/pdv.js";
import { renderSales } from "./views/sales.js";
import { renderProducts } from "./views/products.js";
import { renderInventory } from "./views/inventory.js";
import { renderPurchases } from "./views/purchases.js";
import { renderSuppliers } from "./views/suppliers.js";
import { renderCustomers } from "./views/customers.js";
import { renderFinance } from "./views/finance.js";
import { renderOperators } from "./views/operators.js";
import { renderReports } from "./views/reports.js";
import { renderSettings } from "./views/settings.js";

const NAV_GROUPS = [
  {
    label: "Operação",
    items: [
      { id: "dashboard", label: "Visão Geral", sub: "Resumo operacional da loja", ico: "dashboard" },
      { id: "pdv", label: "Frente de Caixa", sub: "PDV rápido com leitor e fiado", ico: "pdv" },
      { id: "sales", label: "Vendas", sub: "Histórico e cupons emitidos", ico: "sales" },
    ],
  },
  {
    label: "Catálogo & Estoque",
    items: [
      { id: "products", label: "Produtos", sub: "Catálogo, GTIN e promoções", ico: "products" },
      { id: "inventory", label: "Estoque & Validade", sub: "Lotes, saldos e reposição", ico: "inventory" },
      { id: "purchases", label: "Compras", sub: "Ordens de compra e entradas", ico: "purchases" },
      { id: "suppliers", label: "Fornecedores", sub: "Parceiros e distribuidores", ico: "suppliers" },
    ],
  },
  {
    label: "Financeiro & Pessoas",
    items: [
      { id: "customers", label: "Clientes & Fiado", sub: "Contas a receber e baixas", ico: "customers" },
      { id: "finance", label: "Financeiro", sub: "Fluxo de caixa e despesas", ico: "finance" },
      { id: "reports", label: "Relatórios", sub: "Exportações CSV para Excel", ico: "reports" },
    ],
  },
  {
    label: "Administração",
    items: [
      { id: "operators", label: "Operadores", sub: "Equipe e permissões", ico: "operators", adminOnly: true },
      { id: "settings", label: "Configurações", sub: "Loja, marca, tema e API", ico: "settings" },
    ],
  },
];

const VIEW_RENDERERS = {
  dashboard: renderDashboard,
  pdv: renderPDV,
  sales: renderSales,
  products: renderProducts,
  inventory: renderInventory,
  purchases: renderPurchases,
  suppliers: renderSuppliers,
  customers: renderCustomers,
  finance: renderFinance,
  operators: renderOperators,
  reports: renderReports,
  settings: renderSettings,
};

let toastTimer = null;
const toast = (msg) => {
  const el = document.querySelector("#toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 3000);
};

const applyTheme = (theme) => {
  const t = theme === "dark" ? "dark" : "light";
  state.appearance = { ...state.appearance, theme: t };
  localStorage.setItem("mc-appearance", JSON.stringify(state.appearance));
  document.documentElement.setAttribute("data-theme", t);
  const btn = document.querySelector("#theme-toggle-btn");
  if (btn) btn.innerHTML = icon(t === "dark" ? "sun" : "moon", 17);
};

const applyScale = (scale) => {
  const num = Number(scale);
  const s = [0.9, 1, 1.12, 1.25].includes(num) ? num : 1;
  state.appearance = { ...state.appearance, scale: s };
  localStorage.setItem("mc-appearance", JSON.stringify(state.appearance));
  document.documentElement.style.zoom = String(s);
  document.querySelectorAll("[data-quick-scale]").forEach((btn) => {
    btn.classList.toggle("active", Number(btn.dataset.quickScale) === s);
  });
};

const applyBranding = () => {
  const b = state.business || {};
  const color = validBrandColor(b.brandColor);
  const contrast = contrastFor(color);
  document.documentElement.style.setProperty("--brand", color);
  document.documentElement.style.setProperty("--brand-contrast", contrast);

  const name = b.name || "PDV One";
  const logo = validBrandLogo(b.brandLogo) || "./assets/pdv-one-logo.jpg";

  ["#login-store-name", "#sidebar-store-name"].forEach((sel) => {
    const el = document.querySelector(sel);
    if (el) el.textContent = name;
  });

  const subEl = document.querySelector("#sidebar-store-sub");
  if (subEl) subEl.textContent = b.cnpj ? `PDV One · ${b.cnpj}` : "PDV One · Gestão & Caixa";

  ["#login-brand-mark", "#sidebar-brand-mark"].forEach((sel) => {
    const el = document.querySelector(sel);
    if (!el) return;
    el.innerHTML = `<img src="${h(logo)}" alt="PDV One" />`;
  });
};

const updateRegisterChip = () => {
  const btn = document.querySelector("#register-status-btn");
  if (!btn) return;
  const open = Boolean(state.register?.open);
  btn.className = `status-chip clickable register-chip ${open ? "open" : "closed"}`;
  btn.innerHTML = `${icon("register", 15)} <span>${open ? "Caixa Aberto" : "Caixa Fechado"}</span>`;
};

const updateUserUI = (user) => {
  const name = user.displayName || user.username || "Administrador";
  const initials =
    name
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0] || "")
      .join("")
      .toUpperCase() || "OP";
  document.querySelector("#current-user-name").textContent = name;
  document.querySelector("#current-user-role").textContent =
    user.role === "admin" ? "Administrador" : "Operador";
  document.querySelector("#current-user-avatar").textContent = initials;
  document.querySelector("#menu-user-name").textContent = name;
  document.querySelector("#menu-user-handle").textContent = `@${user.username}`;
  renderSidebar();
};

const renderSidebar = () => {
  const nav = document.querySelector("#sidebar-nav");
  if (!nav) return;
  const lowCount = state.products.filter(
    (p) =>
      productStock(p) <= Number(p.min || 0) &&
      (p.linkedPackSku ||
        !state.products.some((c) => c.linkedPackSku === p.sku)),
  ).length;

  nav.innerHTML = NAV_GROUPS.map((grp) => {
    const items = grp.items.filter(
      (i) => !i.adminOnly || state.currentUser.role === "admin",
    );
    if (!items.length) return "";
    return `
      <div class="nav-group">
        <div class="nav-group-label">${grp.label}</div>
        ${items
          .map(
            (item) => `
          <button type="button" class="nav-item ${state.currentView === item.id ? "active" : ""}" data-view="${item.id}">
            ${icon(item.ico, 17)}
            <span>${item.label}</span>
            ${item.id === "inventory" && lowCount > 0 ? `<span class="nav-badge">${lowCount}</span>` : ""}
          </button>
        `,
          )
          .join("")}
      </div>
    `;
  }).join("");

  nav.querySelectorAll("[data-view]").forEach((btn) => {
    btn.addEventListener("click", () => {
      navigate(btn.dataset.view);
      document.querySelector("#sidebar")?.classList.remove("open");
      document.querySelector("#sidebar-backdrop")?.classList.remove("show");
    });
  });
};

let modals = null;
const ctx = {
  toast,
  applyBranding,
  setTheme: applyTheme,
  setScale: applyScale,
  updateRegisterChip,
  navigate: (view) => navigate(view),
  rerender: () => renderCurrentView(),
  get modals() {
    return modals;
  },
};
modals = createModals(ctx);

function renderCurrentView(animate = false) {
  const container = document.querySelector("#view-container");
  if (!container) return;
  if (animate) {
    container.classList.remove("view-enter");
    void container.offsetWidth;
    container.classList.add("view-enter");
  }
  const fn = VIEW_RENDERERS[state.currentView] || renderDashboard;
  fn(container, ctx);
  renderSidebar();
  updateRegisterChip();
}

function navigate(viewId) {
  if (viewId === "operators" && state.currentUser.role !== "admin") {
    viewId = "dashboard";
  }
  state.currentView = viewId;
  if (viewId !== "pdv") {
    document.querySelector("#app-shell")?.classList.remove("pdv-fullscreen");
  }
  const meta = NAV_GROUPS.flatMap((g) => g.items).find((i) => i.id === viewId);
  if (meta) {
    document.querySelector("#view-title").textContent = meta.label;
    document.querySelector("#view-subtitle").textContent = meta.sub;
  }
  renderCurrentView(true);
}

// --- Boot & Auth ---
configureApiCallbacks({
  onSyncChange: (syncState, label) => {
    const chip = document.querySelector("#sync-chip");
    const txt = document.querySelector("#sync-state-text");
    if (chip) chip.dataset.state = syncState;
    if (txt) txt.textContent = label;
  },
  onDataUpdate: () => {
    applyBranding();
    renderCurrentView();
  },
  onUserChange: updateUserUI,
  onBusinessUpdate: applyBranding,
  onToast: toast,
  isEditing: () => modals.isOpen(),
});

// UI Chrome Bindings
applyTheme(state.appearance.theme);
applyScale(state.appearance.scale);
applyBranding();

document.querySelectorAll("[data-quick-scale]").forEach((btn) => {
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    applyScale(btn.dataset.quickScale);
    if (state.currentView === "settings") renderCurrentView();
  });
});

document.querySelector("#sidebar-collapse-btn").innerHTML = icon("chevronRight", 17);
document.querySelector("#sidebar-collapse-btn").onclick = () => {
  const shell = document.querySelector("#app-shell");
  shell?.classList.toggle("sidebar-collapsed");
};

const closeMobileSidebar = () => {
  document.querySelector("#sidebar")?.classList.remove("open");
  document.querySelector("#sidebar-backdrop")?.classList.remove("show");
};

document.querySelector("#mobile-menu-btn").innerHTML = icon("dashboard", 18);
document.querySelector("#mobile-menu-btn").onclick = () => {
  const sidebar = document.querySelector("#sidebar");
  const backdrop = document.querySelector("#sidebar-backdrop");
  const opening = !sidebar?.classList.contains("open");
  sidebar?.classList.toggle("open", opening);
  backdrop?.classList.toggle("show", opening);
};

document.querySelector("#mobile-sidebar-close").innerHTML = icon("x", 17);
document.querySelector("#mobile-sidebar-close").onclick = closeMobileSidebar;
document.querySelector("#sidebar-backdrop").onclick = closeMobileSidebar;

document.querySelector("#modal-close-btn").innerHTML = icon("x", 18);

document.querySelector("#theme-toggle-btn").onclick = () =>
  applyTheme(state.appearance.theme === "dark" ? "light" : "dark");

document.querySelector("#register-status-btn").onclick = () =>
  modals.openRegisterModal();

const togglePassBtn = document.querySelector("#toggle-login-pass");
const loginPassInp = document.querySelector("#login-pass");
togglePassBtn.innerHTML = icon("eye", 16);
togglePassBtn.onclick = () => {
  const isPass = loginPassInp.type === "password";
  loginPassInp.type = isPass ? "text" : "password";
};

const userMenuBtn = document.querySelector("#user-menu-btn");
const userDropdown = document.querySelector("#user-dropdown");
userMenuBtn.onclick = (e) => {
  e.stopPropagation();
  const open = userDropdown.hidden;
  userDropdown.hidden = !open;
  userMenuBtn.setAttribute("aria-expanded", String(open));
};
document.addEventListener("click", (e) => {
  if (!e.target.closest(".user-menu-wrap")) {
    userDropdown.hidden = true;
    userMenuBtn.setAttribute("aria-expanded", "false");
  }
});

document.querySelector("#btn-change-pass").onclick = () => {
  userDropdown.hidden = true;
  modals.openChangePasswordModal();
};

document.querySelector("#btn-switch-operator").onclick = async () => {
  userDropdown.hidden = true;
  if (state.cart.length && !confirm("Há uma venda em andamento. Cancelar e sair?"))
    return;
  if (hasPendingSync() && navigator.onLine) await flushSyncQueue().catch(() => {});
  state.cart = [];
  clearAuth();
  document.querySelector("#app-shell").hidden = true;
  const gate = document.querySelector("#login-gate");
  gate.classList.remove("signing-in");
  gate.style.display = "grid";
  document.querySelector("#login-form").reset();
  document.querySelector("#remember-login").checked = true;
};

// Keyboard shortcuts (F2 search in PDV, F9 finish sale)
document.addEventListener("keydown", (e) => {
  if (e.key === "F2" && state.currentView === "pdv") {
    e.preventDefault();
    document.querySelector("#pdv-search-input")?.focus();
  }
  if (e.key === "F9" && state.currentView === "pdv") {
    e.preventDefault();
    document.querySelector("#pdv-finish-btn")?.click();
  }
});

async function enterApp() {
  const gate = document.querySelector("#login-gate");
  gate.classList.add("signing-in");
  await new Promise((r) => setTimeout(r, 220));
  gate.style.display = "none";
  document.querySelector("#app-shell").hidden = false;
  updateUserUI(state.currentUser);
  navigate("dashboard");
  startSyncMonitor();
}

document.querySelector("#login-form").onsubmit = async (e) => {
  e.preventDefault();
  const err = document.querySelector("#login-error");
  const btn = document.querySelector("#login-submit");
  err.textContent = "Conectando ao banco online...";
  btn.disabled = true;
  try {
    await signInRequest(
      document.querySelector("#login-user").value.trim(),
      document.querySelector("#login-pass").value,
      document.querySelector("#remember-login").checked,
    );
    await hydrateData();
    err.textContent = "";
    await enterApp();
  } catch (ex) {
    err.textContent = ex.message || "Não foi possível entrar.";
  } finally {
    btn.disabled = false;
  }
};

// Auto-login if token exists
(async function init() {
  if (getAuthToken()) {
    try {
      await refreshCurrentUser();
      await hydrateData();
      await enterApp();
    } catch {
      // Keep login gate visible if token expired or invalid
    }
  }
})();
