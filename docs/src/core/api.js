import { state, replaceArray, ensureUnitVariants } from "./store.js";

const isLocalHost =
  location.hostname === "127.0.0.1" || location.hostname === "localhost";

export const API_BASE = isLocalHost
  ? ""
  : "https://mercado-operacao-api.keenloach14.chatgpt.site";

export const syncCategories = [
  "products",
  "sales",
  "customers",
  "suppliers",
  "purchases",
  "expenses",
  "business",
];

let syncInProgress = false;
let syncRequested = false;
let syncMonitorStarted = false;
let realtimeCursor = 0;
let realtimePolling = false;

const realtimeChannel =
  "BroadcastChannel" in window ? new BroadcastChannel("erp-one-realtime") : null;

let listeners = {
  onSyncChange: () => {},
  onDataUpdate: () => {},
  onUserChange: () => {},
  onBusinessUpdate: () => {},
  onToast: () => {},
  isEditing: () => false,
};

export function configureApiCallbacks(cbs) {
  listeners = { ...listeners, ...cbs };
}

realtimeChannel?.addEventListener("message", (event) => {
  const category = event.data?.category;
  if (syncCategories.includes(category) && !hasPendingSync(category)) {
    synchronizeOnlineData([category]);
  }
});

export function getAuthToken() {
  return (
    localStorage.getItem("mc-remember-token") ||
    sessionStorage.getItem("mc-token")
  );
}

export function setAuthToken(token, remember) {
  if (remember) {
    localStorage.setItem("mc-remember-token", token);
    sessionStorage.removeItem("mc-token");
  } else {
    sessionStorage.setItem("mc-token", token);
    localStorage.removeItem("mc-remember-token");
  }
}

export function clearAuth() {
  sessionStorage.removeItem("mc-token");
  sessionStorage.removeItem("mc-session");
  localStorage.removeItem("mc-remember-token");
}

export function readSyncQueue() {
  try {
    return JSON.parse(localStorage.getItem("mc-sync-queue") || "{}");
  } catch {
    return {};
  }
}

export function writeSyncQueue(queue) {
  localStorage.setItem("mc-sync-queue", JSON.stringify(queue));
}

export function hasPendingSync(category) {
  const queue = readSyncQueue();
  return category ? Boolean(queue[category]) : Object.keys(queue).length > 0;
}

export function isNetworkError(error) {
  return !navigator.onLine || error instanceof TypeError;
}

export function applyCurrentUser(user) {
  state.currentUser = {
    username: user.username || "admin",
    displayName: user.displayName || user.username || "Administrador",
    role: user.role || "operator",
    owner: user.owner || user.ownerUsername || "admin",
  };
  localStorage.setItem("mc-current-user", JSON.stringify(state.currentUser));
  listeners.onUserChange(state.currentUser);
}

export async function accountApi(path, options = {}) {
  const response = await fetch(API_BASE + path, {
    ...options,
    headers: {
      "content-type": "application/json",
      authorization: "Bearer " + getAuthToken(),
      ...(options.headers || {}),
    },
  });
  let data = {};
  try {
    data = await response.json();
  } catch {}
  if (!response.ok) {
    const error = new Error(data.error || "Não foi possível acessar o servidor");
    error.status = response.status;
    throw error;
  }
  return data;
}

export async function refreshCurrentUser() {
  if (!navigator.onLine || !getAuthToken()) {
    applyCurrentUser(state.currentUser);
    return state.currentUser;
  }
  const user = await accountApi("/api/me");
  applyCurrentUser(user);
  return state.currentUser;
}

export async function signInRequest(username, password, remember) {
  const res = await fetch(API_BASE + "/api/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Usuário ou senha incorretos.");
  setAuthToken(data.token, remember);
  applyCurrentUser(data);
  sessionStorage.setItem("mc-session", "authenticated");
  return data;
}

export async function apiCall(category, method = "GET", data) {
  const token = getAuthToken();
  const response = await fetch(`${API_BASE}/api/data/${category}`, {
    method,
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: "Bearer " + token } : {}),
    },
    ...(method === "PUT" ? { body: JSON.stringify({ data }) } : {}),
  });
  let result = {};
  try {
    result = await response.json();
  } catch {}
  if (!response.ok) {
    const error = new Error(result.error || "Falha ao sincronizar");
    error.status = response.status;
    throw error;
  }
  return result;
}

export async function flushSyncQueue() {
  if (syncInProgress) {
    syncRequested = true;
    return false;
  }
  if (!navigator.onLine || !getAuthToken()) return false;
  syncInProgress = true;
  listeners.onSyncChange("syncing", "Sincronizando…");
  try {
    let queue = readSyncQueue();
    for (const category of Object.keys(queue)) {
      const entry = queue[category];
      await apiCall(category, "PUT", entry.data);
      queue = readSyncQueue();
      if (queue[category]?.updatedAt === entry.updatedAt) {
        delete queue[category];
        writeSyncQueue(queue);
      }
    }
    const pending = Object.keys(readSyncQueue()).length > 0;
    listeners.onSyncChange(
      pending ? "pending" : "online",
      pending ? "Sincronização pendente" : "Online · Sincronizado",
    );
    return !pending;
  } catch (error) {
    listeners.onSyncChange(
      error.status === 401
        ? "auth"
        : !navigator.onLine
          ? "offline"
          : "pending",
      error.status === 401
        ? "Login necessário"
        : !navigator.onLine
          ? "Offline · Pendente"
          : "Sincronização pendente",
    );
    throw error;
  } finally {
    syncInProgress = false;
    if (syncRequested && navigator.onLine && getAuthToken()) {
      syncRequested = false;
      setTimeout(() => flushSyncQueue().catch(() => {}), 120);
    }
  }
}

export async function persist(category, data) {
  localStorage.setItem("mc-" + category, JSON.stringify(data));
  const queue = readSyncQueue();
  queue[category] = { data, updatedAt: Date.now() + Math.random() };
  writeSyncQueue(queue);
  if (!navigator.onLine) {
    listeners.onSyncChange("offline", "Offline · Pendente");
    listeners.onToast(
      "Salvo neste dispositivo. Sincronizará quando a conexão voltar.",
    );
    return true;
  }
  try {
    await flushSyncQueue();
    realtimeChannel?.postMessage({ category, at: Date.now() });
  } catch (error) {
    if (error.status === 401)
      listeners.onSyncChange("auth", "Login necessário");
    else listeners.onSyncChange("pending", "Sincronização pendente");
    listeners.onToast("Salvo localmente; sincronização pendente.");
  }
  return true;
}

export function saveRegisterState() {
  localStorage.setItem("mc-register", JSON.stringify(state.register));
  state.business = {
    ...(JSON.parse(localStorage.getItem("mc-business") || "{}") || state.business),
    register: state.register,
  };
  localStorage.setItem("mc-business", JSON.stringify(state.business));
  return persist("business", state.business);
}

export async function hydrateData() {
  let queue = readSyncQueue();
  let offline = !navigator.onLine;
  const targets = {
    products: state.products,
    sales: state.sales,
    customers: state.customers,
    suppliers: state.suppliers,
    purchases: state.purchases,
    expenses: state.expenses,
  };

  for (const [key, target] of Object.entries(targets)) {
    const local = JSON.parse(localStorage.getItem("mc-" + key) || "[]");
    if (queue[key]) {
      replaceArray(target, queue[key].data);
      continue;
    }
    if (offline) continue;
    try {
      const result = await apiCall(key);
      if (result.data === null) {
        if (local.length) {
          queue[key] = { data: local, updatedAt: Date.now() + Math.random() };
          writeSyncQueue(queue);
          replaceArray(target, local);
        }
      } else {
        replaceArray(target, result.data);
      }
      localStorage.setItem("mc-" + key, JSON.stringify(target));
    } catch (error) {
      if (isNetworkError(error)) {
        offline = true;
        listeners.onSyncChange("offline", "Offline · Dados locais");
        break;
      }
      throw error;
    }
  }

  queue = readSyncQueue();
  if (queue.business) {
    localStorage.setItem("mc-business", JSON.stringify(queue.business.data));
    state.business = queue.business.data;
    listeners.onBusinessUpdate(state.business);
  } else if (!offline) {
    try {
      const result = await apiCall("business");
      let business = result.data;
      if (business === null) {
        business = JSON.parse(localStorage.getItem("mc-business") || "null");
        if (business) {
          queue.business = {
            data: business,
            updatedAt: Date.now() + Math.random(),
          };
          writeSyncQueue(queue);
        }
      }
      if (business) {
        localStorage.setItem("mc-business", JSON.stringify(business));
        state.business = business;
        listeners.onBusinessUpdate(business);
      }
    } catch (error) {
      if (isNetworkError(error)) {
        offline = true;
        listeners.onSyncChange("offline", "Offline · Dados locais");
      } else throw error;
    }
  } else {
    const business = JSON.parse(localStorage.getItem("mc-business") || "null");
    if (business) {
      state.business = business;
      listeners.onBusinessUpdate(business);
    }
  }

  ensureUnitVariants();
  const businessData = JSON.parse(localStorage.getItem("mc-business") || "null");
  if (businessData?.register) {
    state.register = businessData.register;
    localStorage.setItem("mc-register", JSON.stringify(state.register));
  }

  listeners.onDataUpdate();
  if (offline) {
    listeners.onSyncChange("offline", "Offline · Dados locais");
  } else {
    await flushSyncQueue().catch(() => {});
  }
}

export async function synchronizeOnlineData(requestedCategories = null) {
  if (!navigator.onLine || !getAuthToken()) {
    if (!navigator.onLine)
      listeners.onSyncChange("offline", "Offline · Pendente");
    return;
  }
  try {
    await flushSyncQueue();
    const queue = readSyncQueue();
    const editing = listeners.isEditing();
    const categoriesToPull = requestedCategories
      ? syncCategories.filter((c) => requestedCategories.includes(c))
      : syncCategories;

    for (const category of categoriesToPull) {
      if (
        queue[category] ||
        editing ||
        (category === "business" && state.currentView === "settings")
      ) {
        continue;
      }
      const result = await apiCall(category);
      if (result.data === null) continue;
      if (category === "business") {
        localStorage.setItem("mc-business", JSON.stringify(result.data));
        state.business = result.data;
        listeners.onBusinessUpdate(result.data);
        if (result.data.register) {
          state.register = result.data.register;
          localStorage.setItem("mc-register", JSON.stringify(state.register));
        }
      } else {
        const target = {
          products: state.products,
          sales: state.sales,
          customers: state.customers,
          suppliers: state.suppliers,
          purchases: state.purchases,
          expenses: state.expenses,
        }[category];
        replaceArray(target, result.data);
        localStorage.setItem("mc-" + category, JSON.stringify(target));
      }
    }
    listeners.onDataUpdate();
    listeners.onSyncChange("online", "Tempo real · Sincronizado");
  } catch (error) {
    listeners.onSyncChange(
      error.status === 401
        ? "auth"
        : isNetworkError(error)
          ? "offline"
          : "pending",
      error.status === 401
        ? "Login necessário"
        : isNetworkError(error)
          ? "Offline · Pendente"
          : "Sincronização pendente",
    );
  }
}

export async function pollRealtimeChanges() {
  if (
    realtimePolling ||
    !navigator.onLine ||
    !getAuthToken() ||
    document.visibilityState !== "visible"
  )
    return;
  if (listeners.isEditing()) return;
  realtimePolling = true;
  try {
    const response = await fetch(
      `${API_BASE}/api/changes?since=${realtimeCursor}`,
      {
        headers: { authorization: "Bearer " + getAuthToken() },
        cache: "no-store",
      },
    );
    const data = await response.json();
    if (!response.ok) {
      throw Object.assign(
        new Error(data.error || "Falha na atualização em tempo real"),
        { status: response.status },
      );
    }
    const categories = [
      ...new Set(
        (data.changes || [])
          .map((c) => c.category)
          .filter((c) => syncCategories.includes(c)),
      ),
    ];
    if (categories.length) {
      listeners.onSyncChange("syncing", "Atualizando em tempo real…");
      await synchronizeOnlineData(categories);
    } else {
      listeners.onSyncChange(
        hasPendingSync() ? "pending" : "online",
        hasPendingSync() ? "Sincronização pendente" : "Tempo real · Conectado",
      );
    }
    realtimeCursor = Number(data.cursor) || Date.now();
  } catch (error) {
    if (error.status === 401)
      listeners.onSyncChange("auth", "Login necessário");
    else if (!navigator.onLine)
      listeners.onSyncChange("offline", "Offline · Pendente");
  } finally {
    realtimePolling = false;
  }
}

export function startSyncMonitor() {
  if (syncMonitorStarted) return;
  syncMonitorStarted = true;
  window.addEventListener("offline", () =>
    listeners.onSyncChange("offline", "Offline · Pendente"),
  );
  window.addEventListener("online", () => {
    listeners.onSyncChange("syncing", "Sincronizando…");
    synchronizeOnlineData();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      synchronizeOnlineData();
      pollRealtimeChanges();
    }
  });
  pollRealtimeChanges();
  setInterval(pollRealtimeChanges, 2200);
  setInterval(() => {
    if (document.visibilityState === "visible") synchronizeOnlineData();
  }, 60000);
}

// --- Catalog GTIN & AI ---

export async function lookupCatalogGtin(code) {
  try {
    const response = await fetch(
      `${API_BASE}/api/catalog/${encodeURIComponent(code)}`,
      {
        headers: {
          authorization: "Bearer " + getAuthToken(),
          Accept: "application/json",
        },
        cache: "no-store",
      },
    );
    const data = await response.json();
    if (response.ok && data?.found) return data;
  } catch {}

  const key = localStorage.getItem("mc-gtin-api-key");
  if (key) {
    try {
      const response = await fetch(
        `https://kodebar.korvensistemas.com.br/gtin/lookup?gtin=${encodeURIComponent(code)}`,
        { headers: { "X-API-Key": key, Accept: "application/json" } },
      );
      if (response.ok) {
        const data = await response.json();
        if (data?.nome || data?.name) {
          return {
            name: data.nome || data.name,
            brand: data.marca || data.brand || "",
            category: data.categoria || data.category || "",
            quantity: data.quantidade || data.quantity || "",
            source: "Kodebar",
          };
        }
      }
    } catch {}
  }

  try {
    const response = await fetch(
      `https://world.openproductsfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=code,product_name,product_name_en,brands,categories,quantity,product_quantity,product_quantity_unit`,
      { headers: { Accept: "application/json" } },
    );
    if (response.ok) {
      const result = await response.json();
      if (result.status === 1 && result.product) {
        const p = result.product;
        return {
          name: p.product_name || p.product_name_en || "",
          brand: p.brands || "",
          category: (p.categories || "").split(",")[0].trim(),
          quantity:
            p.quantity ||
            [p.product_quantity, p.product_quantity_unit]
              .filter(Boolean)
              .join(" "),
          source: "Open Products Facts",
        };
      }
    }
  } catch {}
  return null;
}

export async function askInventoryAIRequest(question) {
  const response = await fetch(`${API_BASE}/api/ai/inventory`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: "Bearer " + getAuthToken(),
    },
    body: JSON.stringify({ question }),
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || "Não foi possível analisar com a IA");
  }
  return data;
}

export async function enrichCatalogProducts(onProgress) {
  const candidates = state.products
    .map((p) => ({
      product: p,
      code: [p.sku, p.unitBarcode, p.packBarcode]
        .map((v) => String(v || "").replace(/\D/g, ""))
        .find((v) => v.length >= 8 && v.length <= 14),
    }))
    .filter((item) => item.code && !item.product.linkedPackSku);

  if (!candidates.length) return { updated: 0, total: 0 };
  let done = 0;
  let updated = 0;
  for (const { product, code } of candidates) {
    done++;
    onProgress?.(done, candidates.length);
    const data = await lookupCatalogGtin(code);
    if (data) {
      product.catalog = { ...(product.catalog || {}), ...data, code, updatedAt: new Date().toISOString() };
      if (data.name && !product.name) product.name = String(data.name).trim();
      if (data.brand) product.brand = String(data.brand).trim();
      if (data.category) product.cat = String(data.category).trim();
      updated++;
    }
  }
  if (updated > 0) {
    await persist("products", state.products);
  }
  return { updated, total: candidates.length };
}
