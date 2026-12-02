// Small fetch helper for the internal FastAPI backend. All routes start with /api.
const API_BASE = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");

let token = localStorage.getItem("ssb_token") || "";
export const setToken = (t) => {
  token = t || "";
  t ? localStorage.setItem("ssb_token", t) : localStorage.removeItem("ssb_token");
};
export const hasToken = () => !!token;

async function call(path, { method = "GET", body, raw } = {}) {
  const res = await fetch(`${API_BASE}/api${path}`, {
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    let msg = `${res.status} ${res.statusText}`;
    let extra = {};
    try {
      const j = await res.json();
      if (Array.isArray(j.detail)) msg = j.detail.map((d) => `${d.loc?.slice(-1)[0]}: ${d.msg}`).join("; ");
      else if (j.detail && typeof j.detail === "object") { msg = j.detail.message || msg; extra = j.detail; } // booking errors carry per-field messages
      else msg = j.detail || msg;
    } catch { /* not json */ }
    const err = new Error(msg);
    err.status = res.status;
    err.fields = extra.fields || {};
    err.code = extra.code;
    err.conflicts = extra.conflicts || [];
    throw err;
  }
  return raw ? res : res.json();
}

const qs = (o = {}) => {
  const p = new URLSearchParams();
  Object.entries(o).forEach(([k, v]) => v !== "" && v != null && p.set(k, v));
  const s = p.toString();
  return s ? `?${s}` : "";
};

// Download a file through fetch so the sign-in token is sent too.
export async function download(path, filename) {
  const res = await call(path, { raw: true });
  const url = URL.createObjectURL(await res.blob());
  const a = Object.assign(document.createElement("a"), { href: url, download: filename });
  a.click();
  URL.revokeObjectURL(url);
}

export const api = {
  login: (email, password) => call("/auth/login", { method: "POST", body: { email, password } }),
  register: (name, email, password) => call("/auth/register", { method: "POST", body: { name, email, password } }),
  me: () => call("/auth/me"),
  updateMe: (name) => call("/auth/me", { method: "PUT", body: { name } }),
  password: (current, next) => call("/auth/password", { method: "POST", body: { current, new: next } }),
  logout: () => call("/auth/logout", { method: "POST" }),
  meta: () => call("/meta"),
  overview: () => call("/overview"),
  coverage: () => call("/coverage"),
  market: (f) => call(`/analytics/market${qs(f)}`),
  minStay: (f) => call(`/analytics/min-stay${qs(f)}`),
  seasonal: (f) => call(`/analytics/seasonal${qs(f)}`),
  listings: (f) => call(`/listings${qs(f)}`),
  listing: (id) => call(`/listings/${id}`),
  addListing: (b) => call("/listings", { method: "POST", body: b }),
  editListing: (id, b) => call(`/listings/${id}`, { method: "PUT", body: b }),
  deleteListing: (id) => call(`/listings/${id}`, { method: "DELETE" }),
  exportUrl: (f) => `${API_BASE}/api/listings/export${qs(f)}`,
  bookings: (f) => call(`/bookings${qs(f)}`),
  booking: (id) => call(`/bookings/${id}`),
  addBooking: (b) => call("/bookings", { method: "POST", body: b }),
  editBooking: (id, b) => call(`/bookings/${id}`, { method: "PUT", body: b }),
  deleteBooking: (id) => call(`/bookings/${id}`, { method: "DELETE" }),
  bookingSummary: () => call("/bookings/summary"),
  bookingListings: (f) => call(`/bookings/listings${qs(f)}`),
  bookingConflicts: (f) => call(`/bookings/conflicts${qs(f)}`),
  nextBookingReference: () => call("/bookings/next-reference"),
  importPreview: (b) => call("/import/preview", { method: "POST", body: b }),
  importValidate: (b) => call("/import/validate", { method: "POST", body: b }),
  importConfirm: (b) => call("/import/confirm", { method: "POST", body: b }),
  importHistory: () => call("/import/history"),
  versions: () => call("/datasets/versions"),
  trainingValidate: (task, version_id) => call(`/training/validate${qs({ task, version_id })}`),
  trainingStart: (b) => call("/training/start", { method: "POST", body: b }),
  trainingStatus: () => call("/training/status"),
  models: (task) => call(`/models${qs({ task })}`),
  activate: (id) => call(`/models/${id}/activate`, { method: "POST" }),
  predict: (task, inputs) => call("/predict", { method: "POST", body: { task, inputs } }),
  predictions: (task) => call(`/predictions${qs({ task })}`),
  settings: () => call("/settings"),
  saveSettings: (b) => call("/settings", { method: "PUT", body: b }),
  system: () => call("/system"),
};
export default api;