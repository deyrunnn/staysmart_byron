import React from "react";
import { Loader2 } from "lucide-react";
import { Badge, Dialog } from "../ui.jsx";

export const SOURCES = ["Airbnb", "Direct Booking", "Other"];
export const STATUS_OPTIONS = [{ value: "confirmed", label: "Confirmed" }, { value: "completed", label: "Completed" }, { value: "cancelled", label: "Cancelled" }];
export const PAYMENT_OPTIONS = [{ value: "unpaid", label: "Unpaid" }, { value: "partial", label: "Partially Paid" }, { value: "paid", label: "Paid" }];

const audFmt = new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD" });
export const aud = (v) => (v == null || v === "" || Number.isNaN(Number(v)) ? "-" : audFmt.format(Number(v)));

// Dates arrive as 2026-12-24. Building the Date from parts avoids the time zone shifting the day.
export function fmtDate(s) {
  if (!s) return "-";
  const [y, m, d] = String(s).split("-").map(Number);
  if (!y || !m || !d) return s;
  return new Date(y, m - 1, d).toLocaleDateString("en-AU", { day: "2-digit", month: "short", year: "numeric" });
}

export function nightsBetween(a, b) {
  if (!a || !b) return null;
  const [y1, m1, d1] = a.split("-").map(Number), [y2, m2, d2] = b.split("-").map(Number);
  const n = Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export const addDay = (s) => {
  if (!s) return "";
  const [y, m, d] = s.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
};

const STATUS_TONE = { confirmed: "green", completed: "teal", cancelled: "red" };
const PAY_TONE = { paid: "green", partial: "amber", unpaid: "coral" };
const label = (opts, v) => opts.find((o) => o.value === v)?.label || v || "-";

export const StatusBadge = ({ value }) => <Badge tone={STATUS_TONE[value] || "slate"}>{label(STATUS_OPTIONS, value)}</Badge>;
export const PaymentBadge = ({ value }) => <Badge tone={PAY_TONE[value] || "slate"}>{label(PAYMENT_OPTIONS, value)}</Badge>;
export const sourceText = (b) => (b.source === "Other" && b.source_note ? `Other: ${b.source_note}` : b.source || "-");

// Form field with its label, hint and error message tied together for screen readers.
export function FormField({ label: text, required, error, hint, id, className = "", children }) {
  return (
    <div className={className}>
      <label htmlFor={id} className="label">{text}{required && <span className="text-coral-ink" aria-hidden="true"> *</span>}</label>
      {children}
      {error ? <span id={`${id}-err`} role="alert" className="field-error">{error}</span>
        : hint ? <span id={`${id}-hint`} className="text-[11px] text-muted block mt-1">{hint}</span> : null}
    </div>
  );
}
// 16px text on phones stops iOS from zooming into the field; 14px from the sm breakpoint up.
export const inputCls = (err) => `input !text-base sm:!text-sm ${err ? "!border-red-400 !ring-red-200" : ""}`;

// Booking dialogs use the app-wide Dialog (full-screen sheet on phones, centred from sm up).
export function BookingModal(props) {
  return <Dialog {...props} />;
}

export const Spinner = () => <Loader2 size={16} className="animate-spin" />;

export function ConfirmDelete({ booking, onCancel, onConfirm, busy, error }) {
  return (
    <BookingModal compact size="sm" title="Delete this booking?" busy={busy} onClose={onCancel}
      footer={<>
        <button type="button" className="btn-ghost" onClick={onCancel} disabled={busy}>Cancel</button>
        <button type="button" className="btn-danger" onClick={onConfirm} disabled={busy}>{busy && <Spinner />} Delete Booking</button>
      </>}>
      <p className="text-sm text-muted">This permanently removes the booking record. It cannot be undone.</p>
      <dl className="mt-3 rounded-xl border border-line bg-canvas p-3 text-sm space-y-1.5">
        {[["Reference", booking.reference], ["Guest", booking.guest_name || "-"], ["Property", booking.listing_name || "-"],
          ["Stay", `${fmtDate(booking.check_in)} to ${fmtDate(booking.check_out)}`], ["Amount", aud(booking.total_amount)]].map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4"><dt className="text-muted shrink-0">{k}</dt><dd className="font-medium text-ink text-right break-words min-w-0">{v}</dd></div>
        ))}
      </dl>
      {error && <p role="alert" className="text-sm text-red-600 mt-3">{error}</p>}
    </BookingModal>
  );
}
