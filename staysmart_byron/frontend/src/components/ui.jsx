import React, { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from "react";
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, PieChart, Pie, Cell, LineChart, Line } from "recharts";
import { Loader2, Info, AlertTriangle, CheckCircle2, XCircle, Inbox, X, ChevronDown, SlidersHorizontal, Check, Search } from "lucide-react";
import { Ctx } from "../lib/ctx";
import { groupOf } from "../lib/nav";

/* ===================================================================== */
/* Formatting helpers                                                    */
/* ===================================================================== */
export const COLORS = ["#1B4D3E", "#FF5A5F", "#0D9488", "#D97706", "#64748B", "#7C3AED", "#2A6A52"];
export const money = (v) => (v == null ? "-" : `$${Math.round(v).toLocaleString()}`);
export const num = (v, d = 0) => (v == null ? "-" : Number(v).toLocaleString(undefined, { maximumFractionDigits: d }));
export const pct = (v) => (v == null ? "-" : `${Number(v).toFixed(1)}%`);
export const when = (s) => (s ? new Date(s).toLocaleString() : "-");
export const whenDate = (s) => (s ? new Date(s).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "-");
const compact = (v) => (typeof v === "number" && Math.abs(v) >= 1000 ? `${+(v / 1000).toFixed(1)}k` : v);
const clip = (s, n) => (String(s).length > n ? `${String(s).slice(0, n - 1)}…` : s);

/* ===================================================================== */
/* Hooks                                                                 */
/* ===================================================================== */

// Loads data from the API and exposes reload().
export function useApi(fn, deps = []) {
  const [state, set] = useState({ data: null, error: "", loading: true });
  const load = useCallback(() => {
    set((s) => ({ ...s, loading: true, error: "" }));
    fn().then((data) => set({ data, error: "", loading: false }))
      .catch((e) => set({ data: null, error: e.message, loading: false }));
  }, deps); // eslint-disable-line
  useEffect(load, [load]);
  return { ...state, reload: load };
}

// True while a CSS media query matches (used to adapt charts, not layout).
export function useMedia(query) {
  const get = () => (typeof matchMedia === "function" ? matchMedia(query).matches : false);
  const [m, setM] = useState(get);
  useEffect(() => {
    const mq = matchMedia(query);
    const h = () => setM(mq.matches);
    h();
    mq.addEventListener("change", h);
    return () => mq.removeEventListener("change", h);
  }, [query]);
  return m;
}
export const useNarrow = () => useMedia("(max-width: 639px)");

// Stops the page behind a dialog or drawer from scrolling.
export function useScrollLock(active = true) {
  useEffect(() => {
    if (!active) return;
    const el = document.documentElement;
    const prev = el.style.overflow;
    el.style.overflow = "hidden";
    return () => { el.style.overflow = prev; };
  }, [active]);
}

/* ===================================================================== */
/* Page structure                                                        */
/* ===================================================================== */
export function PageHeader({ title, intro, children, eyebrow }) {
  const ctx = useContext(Ctx);
  const group = eyebrow ?? (ctx?.page ? groupOf(ctx.page) : null);
  return (
    <header className="mb-5 sm:mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0 max-w-3xl">
        {group && <div className="hidden lg:block text-xs font-semibold uppercase tracking-[0.12em] text-forest-700 mb-1">{group}</div>}
        <h1 className="text-2xl sm:text-[28px] font-bold leading-tight text-ink tracking-tight break-words">{title}</h1>
        {intro && <p className="text-sm sm:text-[15px] text-muted mt-1.5 leading-relaxed">{intro}</p>}
      </div>
      {children && (
        <div className="flex flex-col min-[420px]:flex-row min-[420px]:flex-wrap gap-2 sm:shrink-0 [&>*]:min-[420px]:flex-1 sm:[&>*]:flex-none">{children}</div>
      )}
    </header>
  );
}

// A titled group of cards on a page. Gives long pages a clear structure.
export function Section({ title, sub, right, children, className = "" }) {
  return (
    <section className={className}>
      {(title || right) && (
        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2 mb-3">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-ink">{title}</h2>
            {sub && <p className="text-sm text-muted mt-0.5">{sub}</p>}
          </div>
          {right}
        </div>
      )}
      {children}
    </section>
  );
}

export const Card = ({ title, sub, right, children, className = "", pad = true, id }) => (
  <div id={id} className={`card min-w-0 ${pad ? "p-4 sm:p-5" : ""} ${className}`}>
    {(title || right) && (
      <div className={`flex flex-wrap items-start justify-between gap-x-3 gap-y-2 ${pad ? "mb-4" : "p-4 sm:p-5 pb-0 mb-4"}`}>
        <div className="min-w-0">
          {title && <h3 className="font-semibold text-ink leading-snug">{title}</h3>}
          {sub && <p className="text-xs sm:text-[13px] text-muted mt-0.5 leading-relaxed">{sub}</p>}
        </div>
        {right}
      </div>
    )}
    {children}
  </div>
);

/* ===================================================================== */
/* KPIs and key/value displays                                           */
/* ===================================================================== */
const TONE_BOX = {
  slate: "bg-slate-100 text-slate-700", green: "bg-emerald-100 text-emerald-800", teal: "bg-teal-100 text-teal-800",
  red: "bg-red-100 text-red-700", forest: "bg-forest-800 text-white", coral: "bg-blush text-coral-ink", amber: "bg-amber-100 text-amber-800",
};
export const Kpi = ({ label, value, hint, icon: Icon, tone = "slate", className = "" }) => (
  <div className={`kpi-card min-w-0 ${className}`}>
    <div className="flex items-center gap-2">
      {Icon && <span className={`h-8 w-8 rounded-lg inline-flex items-center justify-center shrink-0 ${TONE_BOX[tone]}`}><Icon size={16} aria-hidden="true" /></span>}
      <div className="text-[11px] sm:text-xs font-semibold uppercase tracking-wide text-muted leading-tight">{label}</div>
    </div>
    <div className="text-xl sm:text-2xl font-bold text-ink mt-2 break-words tnum leading-tight">{value}</div>
    {hint && <div className="text-xs text-muted mt-1 leading-snug">{hint}</div>}
  </div>
);

export const KpiGrid = ({ children, cols = 4, className = "" }) => (
  <div className={`grid grid-cols-1 min-[360px]:grid-cols-2 gap-3 sm:gap-4 ${{ 2: "", 3: "lg:grid-cols-3", 4: "lg:grid-cols-4", 5: "lg:grid-cols-3 xl:grid-cols-5" }[cols]} ${className}`}>{children}</div>
);

// Label/value pairs in a responsive grid. Used by detail dialogs and info panels.
export function Dl({ items, cols = 2, className = "" }) {
  return (
    <dl className={`grid grid-cols-1 gap-x-6 gap-y-3 ${cols === 3 ? "sm:grid-cols-2 lg:grid-cols-3" : cols === 4 ? "sm:grid-cols-2 lg:grid-cols-4" : cols === 1 ? "" : "sm:grid-cols-2"} ${className}`}>
      {items.map((it) => (
        <div key={it.k} className={`min-w-0 ${it.wide ? "sm:col-span-full" : ""}`}>
          <dt className="text-[11px] font-semibold uppercase tracking-wide text-muted">{it.k}</dt>
          <dd className="text-sm text-ink mt-0.5 break-words">{it.v === null || it.v === undefined || it.v === "" ? "-" : it.v}</dd>
        </div>
      ))}
    </dl>
  );
}

// Compact stat tile used inside cards (dataset status, system information).
export const InfoTile = ({ label, value, className = "" }) => (
  <div className={`rounded-xl border border-line bg-white p-3 min-w-0 ${className}`}>
    <div className="text-[11px] uppercase font-semibold tracking-wide text-muted">{label}</div>
    <div className="font-semibold text-ink mt-1 text-sm break-words">{value}</div>
  </div>
);

export const Metric = ({ name, value, help, sub, tone }) => (
  <div className={`rounded-xl border p-3.5 min-w-0 ${tone === "good" ? "border-emerald-200 bg-emerald-50/50" : "border-line bg-white"}`}>
    <div className="text-xs font-semibold uppercase tracking-wide text-muted">{name}</div>
    <div className="text-2xl font-bold text-ink mt-0.5 tnum">{value}</div>
    {sub && <div className="text-xs font-medium text-ink mt-0.5">{sub}</div>}
    {help && <div className="text-xs text-muted mt-1.5 leading-relaxed">{help}</div>}
  </div>
);

/* ===================================================================== */
/* Feedback: notices, loading, empty, badges, progress, toasts           */
/* ===================================================================== */
const TONES = {
  info: ["bg-sky-50 border-sky-200 text-sky-900", Info, "text-sky-600"],
  warn: ["bg-amber-50 border-amber-300 text-amber-900", AlertTriangle, "text-amber-600"],
  error: ["bg-red-50 border-red-200 text-red-800", XCircle, "text-red-600"],
  ok: ["bg-emerald-50 border-emerald-200 text-emerald-900", CheckCircle2, "text-emerald-600"],
};
export function Notice({ tone = "info", title, children, className = "", action }) {
  const [cls, Icon, ic] = TONES[tone];
  return (
    <div role={tone === "error" ? "alert" : "note"} className={`flex gap-3 border rounded-xl px-3.5 py-3 sm:px-4 text-sm leading-relaxed ${cls} ${className}`}>
      <Icon size={18} className={`shrink-0 mt-0.5 ${ic}`} aria-hidden="true" />
      <div className="min-w-0 flex-1">{title && <div className="font-semibold">{title}</div>}<div>{children}</div>{action && <div className="mt-2">{action}</div>}</div>
    </div>
  );
}

export const Spinner = ({ size = 16 }) => <Loader2 size={size} className="animate-spin" aria-hidden="true" />;

export const Skeleton = ({ className = "" }) => <div className={`animate-pulse rounded-lg bg-slate-200/70 ${className}`} aria-hidden="true" />;

export const Loading = ({ error, onRetry, label = "Loading" }) =>
  error ? (
    <Notice tone="error" title="Something went wrong">
      {error} {onRetry && <button className="underline font-semibold ml-1" onClick={onRetry}>Try again</button>}
    </Notice>
  ) : (
    <div role="status" className="flex items-center gap-2 text-muted text-sm py-12 justify-center"><Spinner size={18} /> {label}</div>
  );

export const Empty = ({ title, children, icon: Icon = Inbox, action }) => (
  <div className="text-center py-10 px-4">
    <div className="mx-auto h-12 w-12 rounded-full bg-slate-100 text-slate-500 inline-flex items-center justify-center"><Icon size={22} aria-hidden="true" /></div>
    <div className="font-semibold text-ink mt-3">{title}</div>
    {children && <p className="text-sm text-muted mt-1 max-w-md mx-auto leading-relaxed">{children}</p>}
    {action && <div className="mt-4">{action}</div>}
  </div>
);

const BADGE = {
  slate: "bg-slate-100 text-slate-700", green: "bg-emerald-100 text-emerald-800", coral: "bg-blush text-coral-ink",
  amber: "bg-amber-100 text-amber-900", teal: "bg-teal-100 text-teal-800", red: "bg-red-100 text-red-700",
  forest: "bg-forest-100 text-forest-800", sky: "bg-sky-100 text-sky-800",
};
export const Badge = ({ tone = "slate", children, className = "" }) => <span className={`badge ${BADGE[tone] || BADGE.slate} ${className}`}>{children}</span>;
export const sourceBadge = (s) => <Badge tone={{ original: "slate", manual: "teal", import: "amber" }[s] || "slate"}>{s}</Badge>;
// One mapping for every model/prediction/import status in the app.
export const statusTone = (s) => ({ active: "green", ok: "green", success: "green", candidate: "amber", blocked: "amber", warn: "amber", retired: "slate", failed: "red", fail: "red", error: "red" }[s] || "slate");
export const StatusBadge = ({ status }) => <Badge tone={statusTone(status)} className="capitalize">{status}</Badge>;

export function ProgressBar({ value, indeterminate, label }) {
  return (
    <div className="h-2 rounded-full bg-slate-100 overflow-hidden" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={indeterminate ? undefined : Math.round(value)}>
      {indeterminate ? <div className="h-full w-1/3 rounded-full bg-coral animate-indeterminate" />
        : <div className="h-full rounded-full bg-forest-800 transition-all" style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />}
    </div>
  );
}

// Methodology note, used to explain the December limitation consistently.
export const Limitation = ({ text, title = "Methodology note" }) => <Notice tone="info" title={title}>{text}</Notice>;

// Toasts: one notification style for the whole app.
const ToastCtx = createContext(null);
export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const seq = useRef(0);
  const dismiss = useCallback((id) => setItems((l) => l.filter((t) => t.id !== id)), []);
  const push = useCallback((text, tone = "ok") => {
    const id = ++seq.current;
    setItems((l) => [...l.slice(-2), { id, text, tone }]);
    setTimeout(() => dismiss(id), tone === "error" ? 7000 : 4500);
  }, [dismiss]);
  const api = useRef({ success: (t) => push(t, "ok"), error: (t) => push(t, "error"), info: (t) => push(t, "info") }).current;
  return (
    <ToastCtx.Provider value={api}>
      {children}
      <div className="fixed z-[70] inset-x-0 bottom-0 flex flex-col items-center gap-2 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pointer-events-none">
        {items.map((t) => {
          const [, Icon] = TONES[t.tone === "ok" ? "ok" : t.tone === "error" ? "error" : "info"];
          return (
            <div key={t.id} role={t.tone === "error" ? "alert" : "status"} className="pointer-events-auto w-full max-w-md flex items-start gap-3 bg-forest-900 text-white rounded-xl px-4 py-3 shadow-glass text-sm animate-toastIn">
              <Icon size={18} className={`shrink-0 mt-0.5 ${t.tone === "error" ? "text-red-300" : t.tone === "ok" ? "text-emerald-300" : "text-sky-300"}`} aria-hidden="true" />
              <span className="flex-1 min-w-0 break-words">{t.text}</span>
              <button type="button" onClick={() => dismiss(t.id)} aria-label="Dismiss notification" className="shrink-0 -mr-1 -mt-0.5 h-8 w-8 inline-flex items-center justify-center text-white/70 hover:text-white"><X size={16} /></button>
            </div>
          );
        })}
      </div>
    </ToastCtx.Provider>
  );
}
const NOOP_TOAST = { success() {}, error() {}, info() {} };
export const useToast = () => useContext(ToastCtx) || NOOP_TOAST;

/* ===================================================================== */
/* Forms                                                                 */
/* ===================================================================== */
export const Field = ({ label, required, hint, error, children, className = "", as: Tag = "label" }) => (
  <Tag className={`block min-w-0 ${className}`}>
    <span className="label">{label}{required && <span className="text-coral-ink" aria-hidden="true"> *</span>}</span>
    {children}
    {error ? <span role="alert" className="field-error">{error}</span> : hint ? <span className="field-hint">{hint}</span> : null}
  </Tag>
);

export const Select = ({ value, onChange, options, placeholder, className = "", ...p }) => (
  <div className="relative">
    <select className={`select appearance-none ${className}`} value={value ?? ""} onChange={(e) => onChange(e.target.value)} {...p}>
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {options.map((o) => (typeof o === "string" ? <option key={o} value={o}>{o}</option> : <option key={o.value} value={o.value}>{o.label}</option>))}
    </select>
    <ChevronDown size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted pointer-events-none" aria-hidden="true" />
  </div>
);

// A bordered group of related fields with a heading. Keeps long forms scannable.
export function FormSection({ title, sub, icon: Icon, children, cols = 2 }) {
  return (
    <fieldset className="rounded-xl border border-line p-4 min-w-0">
      <legend className="px-1.5 -ml-1.5 flex items-center gap-2 text-sm font-semibold text-ink">
        {Icon && <Icon size={16} className="text-forest-700" aria-hidden="true" />} {title}
      </legend>
      {sub && <p className="text-xs text-muted -mt-0.5 mb-3">{sub}</p>}
      <div className={`grid grid-cols-1 gap-3.5 ${cols === 3 ? "sm:grid-cols-2 lg:grid-cols-3" : "sm:grid-cols-2"} ${sub ? "" : "mt-2"}`}>{children}</div>
    </fieldset>
  );
}

export function SearchInput({ value, onChange, placeholder = "Search", id, className = "" }) {
  return (
    <div className={`relative ${className}`}>
      <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted pointer-events-none" aria-hidden="true" />
      <input id={id} type="search" className="input !pl-10" placeholder={placeholder} aria-label={placeholder} value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}
// Filters: a search row, then fields. Collapsible below lg, always open from lg.
export function FilterBar({ children, search, activeCount = 0, onClear, cols = "sm:grid-cols-2 lg:grid-cols-4", className = "" }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className={`card p-3 sm:p-4 ${className}`}>
      <div className="flex items-center gap-2">
        {search && <div className="flex-1 min-w-0">{search}</div>}
        {!search && <div className="flex-1 text-sm font-semibold text-ink lg:hidden">{activeCount > 0 ? `${activeCount} filter${activeCount > 1 ? "s" : ""} applied` : "Filter results"}</div>}
        {search && onClear && <button type="button" className="btn-ghost shrink-0 hidden lg:inline-flex" onClick={onClear} disabled={!activeCount}><X size={16} aria-hidden="true" /> Clear filters</button>}
        <button type="button" className="btn-ghost shrink-0 lg:hidden" aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)}>
          <SlidersHorizontal size={16} aria-hidden="true" /> Filters
          {activeCount > 0 && <span className="h-5 min-w-5 px-1 rounded-full bg-coral text-white text-xs inline-flex items-center justify-center">{activeCount}</span>}
        </button>
      </div>
      <div id={id} className={`${open ? "grid" : "hidden"} lg:grid grid-cols-1 ${cols} gap-3 items-end mt-3 ${search ? "lg:mt-3" : "lg:mt-0"}`}>
        {children}
        {onClear && (
          <button type="button" className={`btn-ghost ${search ? "lg:hidden" : ""}`} onClick={onClear} disabled={!activeCount}><X size={16} aria-hidden="true" /> Clear filters</button>
        )}
      </div>
    </div>
  );
}

/* ===================================================================== */
/* Navigation widgets: tabs, steppers, disclosure                        */
/* ===================================================================== */
export function Tabs({ tabs, value, onChange, label = "Sections", className = "" }) {
  const ref = useRef(null);
  const onKey = (e) => {
    const i = tabs.findIndex((t) => t.id === value);
    const n = e.key === "ArrowRight" ? (i + 1) % tabs.length : e.key === "ArrowLeft" ? (i - 1 + tabs.length) % tabs.length : null;
    if (n == null) return;
    e.preventDefault();
    onChange(tabs[n].id);
    ref.current?.querySelectorAll('[role="tab"]')[n]?.focus();
  };
  return (
    <div ref={ref} role="tablist" aria-label={label} onKeyDown={onKey}
      className={`flex gap-1 p-1 rounded-xl bg-slate-100 overflow-x-auto max-w-full ${className}`}>
      {tabs.map((t) => {
        const on = t.id === value;
        return (
          <button key={t.id} type="button" role="tab" id={`tab-${t.id}`} aria-selected={on} aria-controls={`panel-${t.id}`} tabIndex={on ? 0 : -1} onClick={() => onChange(t.id)}
            className={`flex-1 min-w-0 sm:min-w-fit inline-flex items-center justify-center gap-2 rounded-lg px-2 sm:px-3.5 min-h-[44px] sm:min-h-[38px] text-[13px] sm:text-sm leading-tight text-center font-semibold sm:whitespace-nowrap transition-colors ${on ? "bg-white text-ink shadow-card" : "text-muted hover:text-ink"}`}>
            {t.icon && <t.icon size={16} aria-hidden="true" className={`hidden sm:block ${on ? "text-coral" : ""}`} />}
            {t.label}
            {t.badge && <span className="hidden sm:inline-flex">{t.badge}</span>}
          </button>
        );
      })}
    </div>
  );
}
export const TabPanel = ({ id, active = true, children }) => <div role="tabpanel" hidden={!active} id={`panel-${id}`} aria-labelledby={`tab-${id}`} tabIndex={0} className="outline-none space-y-5">{children}</div>;

export function Stepper({ steps, current }) {
  return (
    <>
      {/* Phones: one line of text and a progress bar */}
      <div className="sm:hidden card p-3.5" aria-label="Progress">
        <div className="flex items-center justify-between text-sm">
          <span className="font-semibold text-ink">Step {current + 1} of {steps.length}</span>
          <span className="text-muted">{steps[current]}</span>
        </div>
        <div className="mt-2"><ProgressBar value={((current + 1) / steps.length) * 100} label="Import progress" /></div>
      </div>
      <ol className="hidden sm:flex items-start card p-4" aria-label="Progress">
        {steps.map((s, i) => {
          const done = i < current, on = i === current;
          return (
            <li key={s} className="flex-1 flex flex-col items-center text-center relative" aria-current={on ? "step" : undefined}>
              {i > 0 && <span className={`absolute top-4 right-1/2 w-full h-0.5 ${i <= current ? "bg-forest-800" : "bg-line"}`} aria-hidden="true" />}
              <span className={`relative z-10 h-8 w-8 rounded-full inline-flex items-center justify-center text-sm font-bold ${done ? "bg-forest-800 text-white" : on ? "bg-coral text-white ring-4 ring-coral/20" : "bg-slate-100 text-muted"}`}>
                {done ? <Check size={16} aria-hidden="true" /> : i + 1}
              </span>
              <span className={`mt-2 text-xs font-semibold leading-tight px-1 ${on ? "text-ink" : "text-muted"}`}>{s}</span>
            </li>
          );
        })}
      </ol>
    </>
  );
}

// Page-level action buttons. On phones they pin to the bottom of the screen.
export const ActionBar = ({ children, className = "" }) => (
  <div className={`flex flex-col-reverse sm:flex-row sm:justify-end gap-2 max-sm:sticky max-sm:bottom-0 max-sm:z-20 max-sm:-mx-4 max-sm:px-4 max-sm:pt-3 max-sm:pb-[max(0.75rem,env(safe-area-inset-bottom))] max-sm:bg-white/95 max-sm:backdrop-blur max-sm:border-t max-sm:border-line ${className}`}>{children}</div>
);

export function Disclosure({ title, sub, children, defaultOpen = false }) {
  return (
    <details open={defaultOpen} className="group card">
      <summary className="flex items-center justify-between gap-3 p-4 sm:p-5 cursor-pointer min-h-[44px] rounded-2xl">
        <div className="min-w-0"><div className="font-semibold text-ink">{title}</div>{sub && <div className="text-xs text-muted mt-0.5">{sub}</div>}</div>
        <ChevronDown size={18} className="shrink-0 text-muted transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="px-4 sm:px-5 pb-4 sm:pb-5">{children}</div>
    </details>
  );
}

/* ===================================================================== */
/* Tables: a real table when there is room, record cards when there is not */
/* ===================================================================== */
// Column options: label, key, render(row), right (align numbers right),
// mobile: "title" | "badge" | "hide" (cards only). A column with an empty label holds row actions.
export function Table({ cols, rows, empty = "No records", cardsBelow = "md", onRowClick }) {
  const [wideCls, cardCls, grid] = cardsBelow === "wide" ? ["hidden wide:block", "wide:hidden", "sm:grid-cols-2 xl:grid-cols-3"] : ["hidden md:block", "md:hidden", "sm:grid-cols-2"];
  if (!rows.length) return <div className="rounded-xl border border-line bg-white text-center text-sm text-muted py-8 px-4">{empty}</div>;
  const isAction = (c) => c.label === "" || c.mobile === "actions";
  const tcols = cols.filter((c) => c.mobile !== "cardOnly"); // cardOnly columns appear on cards but not in the table
  const actions = cols.filter(isAction);
  const data = cols.filter((c) => !isAction(c) && c.mobile !== "hide");
  const title = data.find((c) => c.mobile === "title") || data[0];
  const badges = data.filter((c) => c.mobile === "badge");
  const rest = data.filter((c) => c !== title && c.mobile !== "badge");
  const val = (c, r) => (c.render ? c.render(r) : r[c.key]);
  const cardVal = (c, r) => (c.cardRender ? c.cardRender(r) : val(c, r));
  const blank = (v) => v === null || v === undefined || v === "";
  return (
    <>
      <div className={`table-wrap ${wideCls}`}>
        <table>
          <thead><tr>{tcols.map((c) => <th key={c.label || c.key || "actions"} scope="col" className={c.right ? "text-right" : ""}>{c.header ?? c.label}</th>)}</tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.id ?? i} className={`${r._hi ? "winner-row" : ""} ${onRowClick ? "cursor-pointer" : ""}`} onClick={onRowClick ? () => onRowClick(r) : undefined}>
                {tcols.map((c) => <td key={c.label || c.key || "actions"} className={`${c.right ? "text-right tnum" : ""} ${c.wrap ? "" : "whitespace-nowrap"}`}>{val(c, r)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className={`${cardCls} grid grid-cols-1 gap-3 ${grid}`}>
        {rows.map((r, i) => (
          <li key={r.id ?? i} className={`rounded-xl border p-3.5 min-w-0 ${r._hi ? "border-coralborder bg-blush" : "border-line bg-white"}`}>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 font-semibold text-ink break-words">{cardVal(title, r)}</div>
              {badges.length > 0 && <div className="flex flex-wrap justify-end gap-1.5 shrink-0">{badges.map((b) => <span key={b.label}>{cardVal(b, r)}</span>)}</div>}
            </div>
            {rest.length > 0 && (
              <dl className="mt-2.5 space-y-1.5 text-sm">
                {rest.map((c) => (
                  <div key={c.label} className="flex justify-between gap-4">
                    <dt className="text-muted shrink-0">{c.label}</dt>
                    <dd className="text-ink text-right min-w-0 break-words tnum">{blank(cardVal(c, r)) ? "-" : cardVal(c, r)}</dd>
                  </div>
                ))}
              </dl>
            )}
            {actions.length > 0 && <div className="mt-3 pt-3 border-t border-line flex flex-wrap gap-2 [&>button]:flex-1">{actions.map((c, k) => <React.Fragment key={k}>{cardVal(c, r)}</React.Fragment>)}</div>}
          </li>
        ))}
      </ul>
    </>
  );
}

export const Pager = ({ page, size, total, onPage }) => {
  const pages = Math.max(1, Math.ceil(total / size));
  const from = total === 0 ? 0 : (page - 1) * size + 1, to = Math.min(total, page * size);
  return (
    <nav aria-label="Pagination" className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-sm text-muted mt-4">
      <span className="text-center sm:text-left">Showing <b className="text-ink">{num(from)}–{num(to)}</b> of <b className="text-ink">{num(total)}</b></span>
      <div className="grid grid-cols-[1fr_auto_1fr] sm:flex items-center gap-2">
        <button type="button" className="btn-ghost btn-sm sm:!min-h-[36px] max-sm:!min-h-[44px]" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button>
        <span className="px-2 text-center tnum">Page {num(page)} of {num(pages)}</span>
        <button type="button" className="btn-ghost btn-sm sm:!min-h-[36px] max-sm:!min-h-[44px]" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</button>
      </div>
    </nav>
  );
};

/* ===================================================================== */
/* Dialogs: full-screen sheet on phones, centred dialog from sm up       */
/* ===================================================================== */
const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
export function Dialog({ title, subtitle, onClose, children, footer, size = "lg", compact = false, busy = false }) {
  const panel = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const busyRef = useRef(busy);
  busyRef.current = busy;
  useScrollLock(true);
  useEffect(() => {
    const before = document.activeElement;
    panel.current?.focus();
    const key = (e) => {
      if (e.key === "Escape" && !busyRef.current) closeRef.current();
      if (e.key === "Tab" && panel.current) {
        const f = [...panel.current.querySelectorAll(FOCUSABLE)].filter((x) => x.offsetParent !== null);
        if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    addEventListener("keydown", key);
    return () => { removeEventListener("keydown", key); before?.focus?.(); };
  }, []);
  const width = { sm: "sm:max-w-md", md: "sm:max-w-xl", lg: "sm:max-w-3xl", xl: "sm:max-w-4xl" }[size];
  return (
    <div className={`fixed inset-0 z-[60] bg-slate-900/50 flex animate-fadeIn ${compact ? "items-center justify-center p-4" : "items-stretch sm:items-center sm:justify-center sm:p-4"}`}
      onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title}
        className={`bg-white w-full flex flex-col outline-none shadow-glass animate-slideUp ${width} ${compact ? "rounded-2xl max-h-[90dvh]" : "h-[100dvh] sm:h-auto sm:max-h-[92dvh] sm:rounded-2xl"}`}>
        <div className="flex items-start justify-between gap-3 px-4 sm:px-6 pt-[max(1rem,env(safe-area-inset-top))] sm:pt-4 pb-3 border-b border-line">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-ink break-words">{title}</h2>
            {subtitle && <p className="text-xs sm:text-[13px] text-muted mt-0.5 break-words">{subtitle}</p>}
          </div>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Close dialog" className="btn-icon shrink-0 -mr-2"><X size={20} /></button>
        </div>
        <div className="flex-1 overflow-y-auto overscroll-contain px-4 sm:px-6 py-4">{children}</div>
        {footer && <div className="border-t border-line px-4 sm:px-6 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] flex flex-col-reverse sm:flex-row sm:justify-end gap-2">{footer}</div>}
      </div>
    </div>
  );
}
// Backwards-compatible wrapper used by older pages.
export const Modal = ({ title, onClose, children, wide }) => <Dialog title={title} onClose={onClose} size={wide ? "lg" : "md"}>{children}</Dialog>;

export function ConfirmDialog({ title, children, confirmLabel = "Confirm", tone = "primary", busy, error, onCancel, onConfirm }) {
  return (
    <Dialog compact size="sm" title={title} busy={busy} onClose={onCancel}
      footer={<>
        <button type="button" className="btn-ghost" onClick={onCancel} disabled={busy}>Cancel</button>
        <button type="button" className={tone === "danger" ? "btn-danger" : "btn-primary"} onClick={onConfirm} disabled={busy}>{busy && <Spinner />} {confirmLabel}</button>
      </>}>
      <div className="text-sm text-muted leading-relaxed">{children}</div>
      {error && <p role="alert" className="text-sm text-red-700 font-medium mt-3">{error}</p>}
    </Dialog>
  );
}

/* ===================================================================== */
/* Charts: adapt to the screen instead of shrinking                      */
/* ===================================================================== */
const TICK = { fontSize: 11, fill: "#475569" };
const GRID = "#E2E8F0";
const TIP = { contentStyle: { borderRadius: 10, border: "1px solid #E2E8F0", boxShadow: "0 8px 24px rgba(15,23,42,.10)", fontSize: 12, padding: "8px 10px" }, cursor: { fill: "rgba(148,163,184,.12)" }, wrapperStyle: { outline: "none", zIndex: 20 } };

export function ChartLegend({ items }) {
  return (
    <ul className="flex flex-wrap justify-center gap-x-4 gap-y-1.5 mt-2 text-xs text-muted">
      {items.map((it) => (
        <li key={it.name} className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm shrink-0" style={{ background: it.color }} aria-hidden="true" />{it.name}</li>
      ))}
    </ul>
  );
}

export function BarCard({ data, x, bars, height = 260, layout = "horizontal", fmt, stacked, autoFlip = true, label }) {
  const narrow = useNarrow();
  const vertical = layout === "vertical" || (autoFlip && (data.length > 8 || (narrow && data.length > 4)));
  const per = stacked ? 1 : bars.length;
  const h = vertical ? Math.max(190, data.length * (per * 16 + 16) + 40) : height;
  const long = data.some((d) => String(d[x]).length > 7);
  const rotate = !vertical && (narrow ? data.length > 3 : data.length > 5 && long);
  const items = bars.map((b, i) => ({ name: b.name || b.key, color: b.color || COLORS[i % COLORS.length] }));
  return (
    <div role={label ? "img" : undefined} aria-label={label}>
      <ResponsiveContainer width="100%" height={h}>
        <BarChart data={data} layout={vertical ? "vertical" : "horizontal"} margin={{ left: 0, right: 12, top: 4, bottom: rotate ? 4 : 0 }} barCategoryGap="22%">
          <CartesianGrid strokeDasharray="3 3" stroke={GRID} horizontal={!vertical} vertical={vertical} />
          {vertical ? (
            <>
              <XAxis type="number" tick={TICK} tickFormatter={compact} axisLine={false} tickLine={false} />
              <YAxis type="category" dataKey={x} tick={TICK} width={narrow ? 96 : 124} tickFormatter={(v) => clip(v, narrow ? 15 : 20)} axisLine={false} tickLine={false} interval={0} />
            </>
          ) : (
            <>
              <XAxis dataKey={x} tick={TICK} interval={narrow && data.length > 8 ? 1 : 0} angle={rotate ? -40 : 0} textAnchor={rotate ? "end" : "middle"} height={rotate ? 62 : 30} tickFormatter={(v) => clip(v, rotate ? 18 : 14)} tickLine={false} axisLine={{ stroke: GRID }} />
              <YAxis tick={TICK} tickFormatter={compact} width={narrow ? 36 : 44} axisLine={false} tickLine={false} />
            </>
          )}
          <Tooltip formatter={fmt} {...TIP} />
          {bars.map((b, i) => <Bar key={b.key} dataKey={b.key} name={b.name || b.key} fill={b.color || COLORS[i % COLORS.length]} stackId={stacked ? "s" : undefined} radius={stacked ? 0 : vertical ? [0, 4, 4, 0] : [4, 4, 0, 0]} maxBarSize={36} />)}
        </BarChart>
      </ResponsiveContainer>
      {bars.length > 1 && <ChartLegend items={items} />}
    </div>
  );
}

export function PieCard({ data, height = 220, label }) {
  const total = data.reduce((a, d) => a + (d.value || 0), 0);
  return (
    <div role={label ? "img" : undefined} aria-label={label}>
      <div className="relative">
        <ResponsiveContainer width="100%" height={height}>
          <PieChart>
            <Pie data={data} dataKey="value" nameKey="name" innerRadius="58%" outerRadius="88%" paddingAngle={2} stroke="none">
              {data.map((d, i) => <Cell key={d.name} fill={COLORS[i % COLORS.length]} />)}
            </Pie>
            <Tooltip formatter={(v) => num(v)} {...TIP} />
          </PieChart>
        </ResponsiveContainer>
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
          <div className="text-xl font-bold text-ink tnum">{num(total)}</div>
          <div className="text-[11px] uppercase tracking-wide text-muted font-semibold">Records</div>
        </div>
      </div>
      <ul className="mt-3 space-y-1.5 text-sm">
        {data.map((d, i) => (
          <li key={d.name} className="flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2 min-w-0"><span className="h-2.5 w-2.5 rounded-sm shrink-0" style={{ background: COLORS[i % COLORS.length] }} aria-hidden="true" /><span className="truncate">{d.name}</span></span>
            <span className="text-muted tnum shrink-0">{num(d.value)} · {total ? ((d.value / total) * 100).toFixed(1) : 0}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// lines: [{ key, name, color, axis: "right" }]. Lines with axis "right" use their own scale.
export function LineCard({ data, x, lines, height = 260, fmt, label }) {
  const narrow = useNarrow();
  const dual = lines.some((l) => l.axis === "right");
  const items = lines.map((l, i) => ({ name: l.name || l.key, color: l.color || COLORS[i % COLORS.length] }));
  return (
    <div role={label ? "img" : undefined} aria-label={label}>
      <ResponsiveContainer width="100%" height={narrow ? Math.min(height, 240) : height}>
        <LineChart data={data} margin={{ left: 0, right: dual ? 0 : 12, top: 6 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
          <XAxis dataKey={x} tick={TICK} tickLine={false} axisLine={{ stroke: GRID }} padding={{ left: 12, right: 12 }} />
          <YAxis yAxisId="l" tick={TICK} tickFormatter={compact} width={narrow ? 36 : 44} axisLine={false} tickLine={false} />
          {dual && <YAxis yAxisId="r" orientation="right" tick={TICK} tickFormatter={(v) => `${v}%`} width={narrow ? 38 : 44} axisLine={false} tickLine={false} />}
          <Tooltip formatter={fmt} {...TIP} />
          {lines.map((l, i) => <Line key={l.key} yAxisId={l.axis === "right" ? "r" : "l"} type="monotone" dataKey={l.key} name={l.name || l.key} stroke={l.color || COLORS[i % COLORS.length]} strokeWidth={2.5} dot={{ r: 3.5 }} activeDot={{ r: 5 }} />)}
        </LineChart>
      </ResponsiveContainer>
      {lines.length > 1 && <ChartLegend items={items} />}
    </div>
  );
}
