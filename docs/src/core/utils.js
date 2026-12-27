export const fmt = (n) =>
  "R$ " + (Number(n) || 0).toFixed(2).replace(".", ",");

export function h(v) {
  return String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[c],
  );
}

export function localDateKey(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return "";
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function toISODate(v) {
  if (!v) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(v))) return String(v);
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? "" : localDateKey(d);
}

export function parseFinanceDate(v) {
  if (!v) return new Date(0);
  if (v instanceof Date) return v;
  const str = String(v).trim();
  const br = str.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (br) return new Date(Number(br[3]), Number(br[2]) - 1, Number(br[1]), 12);
  const iso = str.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) return new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]), 12);
  const d = new Date(str);
  return Number.isNaN(d.getTime()) ? new Date(0) : d;
}

export function periodKey(date) {
  const d = date instanceof Date ? date : parseFinanceDate(date);
  if (Number.isNaN(d.getTime()) || d.getTime() === 0) return "";
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function parseMoneyInput(v) {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  const cleaned = String(v ?? "")
    .replace(/[^\d,.-]/g, "")
    .replace(/\.(?=\d{3}(?:[,.]|$))/g, "")
    .replace(",", ".");
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

export function validBrandColor(c) {
  return /^#[0-9a-f]{6}$/i.test(String(c || "").trim())
    ? String(c).trim()
    : "#0f766e";
}

export function contrastFor(hex) {
  const clean = validBrandColor(hex).slice(1);
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luma > 0.62 ? "#0b1120" : "#ffffff";
}

export function validBrandLogo(src) {
  const s = String(src || "").trim();
  return /^data:image\/(png|jpeg|jpg|webp|svg\+xml);base64,/i.test(s) ||
    /^https:\/\//i.test(s)
    ? s
    : "";
}

export function productVisual(product) {
  const image = String(product?.catalog?.image || "").trim();
  return /^https:\/\//i.test(image)
    ? `<img src="${h(image)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.replaceWith(document.createTextNode('${h(product?.emoji || "📦")}'))">`
    : `<span>${h(product?.emoji || "📦")}</span>`;
}

export function downloadCSV(filename, rows) {
  const csv = rows
    .map((row) =>
      row
        .map((v) => '"' + String(v ?? "").replaceAll('"', '""') + '"')
        .join(";"),
    )
    .join("\r\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }),
  );
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export function formatDateTime(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatDateOnly(iso) {
  if (!iso) return "—";
  const d = /^\d{4}-\d{2}-\d{2}$/.test(String(iso))
    ? new Date(iso + "T12:00:00")
    : new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("pt-BR");
}
