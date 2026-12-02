import React, { useEffect, useMemo, useState } from "react";
import { User, Home, CalendarDays, ClipboardList, Wallet, FileText, AlertTriangle } from "lucide-react";
import api from "../../lib/api";
import { Notice, Loading } from "../ui.jsx";
import ListingPicker from "./ListingPicker.jsx";
import { BookingModal, FormField, Spinner, inputCls, aud, fmtDate, nightsBetween, addDay, SOURCES, STATUS_OPTIONS, PAYMENT_OPTIONS } from "./shared.jsx";

const BLANK = {
  guest_name: "", guest_email: "", guest_contact: "", guest_count: "1", listing: null, reference: "",
  check_in: "", check_out: "", source: "Airbnb", source_note: "", status: "confirmed", notes: "",
  total_amount: "", payment_status: "unpaid", amount_paid: "0",
};

// Turns a saved booking into form values. Old records that used a free-text source (like "phone")
// show up as Other with that text kept as the description.
const fromBooking = (b) => ({
  guest_name: b.guest_name || "", guest_email: b.guest_email || "", guest_contact: b.guest_contact || "",
  guest_count: String(b.guest_count ?? 1), listing: b.listing && !b.listing.removed ? b.listing : null,
  reference: b.reference, check_in: b.check_in, check_out: b.check_out,
  source: SOURCES.includes(b.source) ? b.source : "Other",
  source_note: SOURCES.includes(b.source) ? b.source_note || "" : b.source || "",
  status: STATUS_OPTIONS.some((o) => o.value === b.status) ? b.status : "confirmed", notes: b.notes || "",
  total_amount: String(b.total_amount ?? 0), payment_status: b.payment_status || "unpaid", amount_paid: String(b.amount_paid ?? 0),
});

const toCents = (v) => Math.round(Number(v) * 100);
const isMoney = (v) => String(v).trim() !== "" && Number.isFinite(Number(v));
// Keeps payment status in step with the amounts: nothing paid, part paid or fully paid.
function derive(total, paid) {
  if (!isMoney(total) || !isMoney(paid)) return "unpaid";
  const t = toCents(total), p = toCents(paid);
  return t <= 0 || p <= 0 ? "unpaid" : p >= t ? "paid" : "partial";
}

// Same rules as the server. The server still checks everything again.
function check(f) {
  const e = {};
  if (!f.guest_name.trim()) e.guest_name = "Guest name is required.";
  if (f.guest_email.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(f.guest_email.trim())) e.guest_email = "Enter a valid email address, like name@example.com.";
  const c = f.guest_contact.trim();
  if (c && (!/^\+?[\d\s\-().]{7,25}$/.test(c) || c.replace(/\D/g, "").length < 7 || c.replace(/\D/g, "").length > 15)) e.guest_contact = "Enter a valid contact number, for example +61 412 345 678.";
  const g = Number(f.guest_count);
  if (!f.guest_count || !Number.isInteger(g) || g < 1) e.guest_count = "Number of guests must be a whole number of 1 or more.";
  if (!f.listing) e.listing = "Choose a property from the list.";
  if (!f.check_in) e.check_in = "Enter a check-in date.";
  if (!f.check_out) e.check_out = "Enter a check-out date.";
  if (f.reference.trim() && !/^[A-Za-z0-9][A-Za-z0-9\-_/]{2,39}$/.test(f.reference.trim())) e.reference = "Use 3 to 40 letters, numbers, dashes or slashes.";
  if (!isMoney(f.total_amount)) e.total_amount = "Enter the total booking amount in AUD.";
  else if (Number(f.total_amount) < 0) e.total_amount = "The total amount cannot be negative.";
  const paidText = f.amount_paid === "" ? "0" : f.amount_paid;
  if (!isMoney(paidText)) e.amount_paid = "Enter the amount paid in AUD (use 0 if nothing has been paid).";
  else if (Number(paidText) < 0) e.amount_paid = "The amount paid cannot be negative.";
  else if (!e.total_amount && toCents(paidText) > toCents(f.total_amount)) e.amount_paid = "The amount paid cannot be more than the total amount.";
  if (!e.total_amount && !e.amount_paid) {
    const t = toCents(f.total_amount), p = toCents(paidText);
    if (f.payment_status === "unpaid" && p !== 0) e.payment_status = "Unpaid means nothing has been paid. Set the amount paid to $0.00 or change the status.";
    else if (f.payment_status === "partial" && !(p > 0 && p < t)) e.payment_status = "Partially Paid needs an amount above $0.00 and below the total.";
    else if (f.payment_status === "paid" && (t <= 0 || p !== t)) e.payment_status = "Paid needs the full amount settled. A balance still remains.";
  }
  return e;
}

function Section({ icon: Icon, title, children }) {
  return (
    <section className="border border-line rounded-xl p-4">
      <h4 className="flex items-center gap-2 text-sm font-semibold text-ink mb-3"><Icon size={16} className="text-forest-700" /> {title}</h4>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">{children}</div>
    </section>
  );
}

export default function BookingForm({ bookingId, onClose, onSaved }) {
  const editing = !!bookingId;
  const [form, setForm] = useState(editing ? null : BLANK);
  const [loadErr, setLoadErr] = useState("");
  const [serverErr, setServerErr] = useState({});
  const [banner, setBanner] = useState("");
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const [conflicts, setConflicts] = useState([]);
  const [ack, setAck] = useState(false);
  const [ackMissing, setAckMissing] = useState(false);

  // Edit: load the booking. Add: ask the server for the next free reference.
  useEffect(() => {
    if (editing) api.booking(bookingId).then((b) => setForm(fromBooking(b))).catch((e) => setLoadErr(e.message));
    else api.nextBookingReference().then((r) => setForm((f) => ({ ...f, reference: f.reference || r.reference }))).catch(() => {});
  }, [bookingId]); // eslint-disable-line

  const f = form || BLANK;
  const nights = nightsBetween(f.check_in, f.check_out);
  const total = isMoney(f.total_amount) ? Number(f.total_amount) : 0;
  const paid = isMoney(f.amount_paid) ? Number(f.amount_paid) : 0;
  const balance = Math.max(0, Math.round((total - paid) * 100) / 100);
  const problems = useMemo(() => (form ? check(form) : {}), [form]);
  const dateOrder = f.check_in && f.check_out && !nights ? "Check-out must be after check-in." : "";
  const err = { ...(tried ? problems : {}), ...(dateOrder ? { check_out: dateOrder } : {}), ...serverErr };

  function change(patch) {
    setForm((x) => ({ ...x, ...patch }));
    setServerErr((s) => { const n = { ...s }; Object.keys(patch).forEach((k) => delete n[k]); delete n.payment_status; if (patch.listing) delete n.listing; return n; });
    setBanner("");
  }
  const text = (k) => (e) => change({ [k]: e.target.value });
  const onTotal = (v) => change({ total_amount: v, amount_paid: f.payment_status === "paid" ? v : f.amount_paid, payment_status: derive(v, f.payment_status === "paid" ? v : f.amount_paid) });
  const onPaid = (v) => change({ amount_paid: v, payment_status: derive(f.total_amount, v) });
  const onPayStatus = (v) => change({ payment_status: v, ...(v === "paid" ? { amount_paid: f.total_amount } : v === "unpaid" ? { amount_paid: "0" } : {}) });

  // Look for confirmed bookings on the same listing that overlap these dates.
  useEffect(() => {
    if (!form?.listing || !nights || form.status !== "confirmed") { setConflicts([]); return; }
    let stale = false;
    const t = setTimeout(() => {
      api.bookingConflicts({ listing_id: form.listing.listing_id, check_in: form.check_in, check_out: form.check_out, exclude_id: bookingId })
        .then((r) => { if (!stale) setConflicts(r.conflicts); }).catch(() => {});
    }, 300);
    return () => { stale = true; clearTimeout(t); };
  }, [form?.listing?.listing_id, form?.check_in, form?.check_out, form?.status]); // eslint-disable-line
  useEffect(() => { setAck(false); setAckMissing(false); }, [conflicts.map((c) => c.id).join(",")]);

  async function submit(e) {
    e.preventDefault();
    setTried(true); setBanner("");
    if (Object.keys(problems).length) { setTimeout(() => document.querySelector('#booking-form [aria-invalid="true"]')?.focus(), 0); return; }
    if (conflicts.length && !ack) { setAckMissing(true); return; }
    setSaving(true);
    const body = {
      guest_name: f.guest_name, guest_email: f.guest_email, guest_contact: f.guest_contact, guest_count: Number(f.guest_count),
      listing_id: f.listing.listing_id, reference: f.reference, check_in: f.check_in, check_out: f.check_out,
      source: f.source, source_note: f.source_note, status: f.status, notes: f.notes,
      total_amount: Number(f.total_amount), amount_paid: Number(f.amount_paid === "" ? 0 : f.amount_paid), payment_status: f.payment_status,
      allow_overlap: conflicts.length > 0 && ack,
    };
    try {
      const saved = editing ? await api.editBooking(bookingId, body) : await api.addBooking(body);
      onSaved(saved, editing ? "edit" : "add");
    } catch (x) {
      if (x.code === "overlap") { setConflicts(x.conflicts); setAck(false); }
      else { const { listing_id, ...rest } = x.fields || {}; setServerErr(listing_id ? { ...rest, listing: listing_id } : rest); }
      setBanner(x.message);
      setSaving(false);
    }
  }

  const sleeps = f.listing?.accommodates;
  const tooMany = sleeps && Number(f.guest_count) > sleeps;
  const sourceLabel = f.source === "Other" && f.source_note.trim() ? `Other (${f.source_note.trim()})` : f.source;
  const statusLabel = STATUS_OPTIONS.find((o) => o.value === f.status)?.label;
  const Row = ({ k, v }) => <div className="flex justify-between gap-3 text-sm"><dt className="text-muted shrink-0">{k}</dt><dd className="font-medium text-ink text-right break-words min-w-0">{v || "-"}</dd></div>;

  return (
    <BookingModal size="xl" title={editing ? "Edit Booking" : "Add Booking"} busy={saving} onClose={onClose}
      subtitle="Administrator-entered reservation. Amounts are in Australian dollars (AUD)."
      footer={<>
        <button type="button" className="btn-ghost" onClick={onClose} disabled={saving}>Cancel</button>
        <button type="submit" form="booking-form" className="btn-primary" disabled={saving || !form}>{saving && <Spinner />} Save Booking</button>
      </>}>
      {loadErr ? <Loading error={loadErr} /> : !form ? <Loading /> : (
        <form id="booking-form" noValidate onSubmit={submit} className="space-y-4">
          {banner && <Notice tone={conflicts.length ? "warn" : "error"}>{banner}</Notice>}

          <Section icon={User} title="Guest information">
            <FormField id="bk-name" label="Guest Full Name" required error={err.guest_name} className="sm:col-span-2">
              <input id="bk-name" className={inputCls(err.guest_name)} value={f.guest_name} onChange={text("guest_name")} autoComplete="off" maxLength={120} aria-invalid={!!err.guest_name} aria-describedby={err.guest_name ? "bk-name-err" : undefined} />
            </FormField>
            <FormField id="bk-email" label="Email Address" error={err.guest_email}>
              <input id="bk-email" type="email" inputMode="email" className={inputCls(err.guest_email)} value={f.guest_email} onChange={text("guest_email")} autoComplete="off" aria-invalid={!!err.guest_email} aria-describedby={err.guest_email ? "bk-email-err" : undefined} />
            </FormField>
            <FormField id="bk-contact" label="Contact Number" error={err.guest_contact}>
              <input id="bk-contact" type="tel" inputMode="tel" className={inputCls(err.guest_contact)} value={f.guest_contact} onChange={text("guest_contact")} autoComplete="off" aria-invalid={!!err.guest_contact} aria-describedby={err.guest_contact ? "bk-contact-err" : undefined} />
            </FormField>
            <FormField id="bk-guests" label="Number of Guests" required error={err.guest_count}
              hint={sleeps ? (tooMany ? `Heads up: this property sleeps ${sleeps}.` : `This property sleeps ${sleeps}.`) : undefined}>
              <input id="bk-guests" type="number" min="1" step="1" inputMode="numeric" className={inputCls(err.guest_count)} value={f.guest_count} onChange={text("guest_count")} aria-invalid={!!err.guest_count} aria-describedby={err.guest_count ? "bk-guests-err" : undefined} />
            </FormField>
          </Section>

          <Section icon={Home} title="Property information">
            <FormField id="bk-listing" label="Property / Listing" required error={err.listing} className="sm:col-span-2" hint="Only listings already in the database can be chosen.">
              <ListingPicker id="bk-listing" value={f.listing} error={err.listing} onChange={(l) => change({ listing: l })} />
            </FormField>
            <FormField id="bk-listing-id" label="Listing ID">
              <input id="bk-listing-id" readOnly tabIndex={-1} className={`${inputCls()} !bg-canvas`} value={f.listing?.listing_id || ""} placeholder="Filled in when you choose a property" />
            </FormField>
            <FormField id="bk-neigh" label="Neighbourhood">
              <input id="bk-neigh" readOnly tabIndex={-1} className={`${inputCls()} !bg-canvas`} value={f.listing?.neighbourhood || ""} placeholder="Filled in when you choose a property" />
            </FormField>
          </Section>

          <Section icon={CalendarDays} title="Reservation details">
            <FormField id="bk-ref" label="Booking Reference" error={err.reference} hint={editing ? undefined : "Generated for you. Type your own to replace it."}>
              <input id="bk-ref" className={inputCls(err.reference)} value={f.reference} onChange={text("reference")} autoComplete="off" maxLength={40} aria-invalid={!!err.reference} aria-describedby={err.reference ? "bk-ref-err" : undefined} />
            </FormField>
            <FormField id="bk-nights" label="Number of Nights">
              <input id="bk-nights" readOnly tabIndex={-1} className={`${inputCls()} !bg-canvas`} value={nights ?? ""} placeholder="Calculated from the dates" />
            </FormField>
            <FormField id="bk-in" label="Check-in Date" required error={err.check_in}>
              <input id="bk-in" type="date" className={inputCls(err.check_in)} value={f.check_in} onChange={(e) => change({ check_in: e.target.value, ...(f.check_out && e.target.value && f.check_out <= e.target.value ? { check_out: "" } : {}) })} aria-invalid={!!err.check_in} aria-describedby={err.check_in ? "bk-in-err" : undefined} />
            </FormField>
            <FormField id="bk-out" label="Check-out Date" required error={err.check_out}>
              <input id="bk-out" type="date" min={f.check_in ? addDay(f.check_in) : undefined} className={inputCls(err.check_out)} value={f.check_out} onChange={text("check_out")} aria-invalid={!!err.check_out} aria-describedby={err.check_out ? "bk-out-err" : undefined} />
            </FormField>
            {conflicts.length > 0 && (
              <div className="sm:col-span-2 border border-amber-300 bg-amber-50 rounded-xl p-3 text-sm text-amber-900" role="alert">
                <div className="flex gap-2 font-semibold"><AlertTriangle size={18} className="shrink-0 mt-0.5" /> Possible scheduling conflict</div>
                <p className="mt-1">This property already has {conflicts.length === 1 ? "a confirmed booking" : `${conflicts.length} confirmed bookings`} that overlap these dates:</p>
                <ul className="mt-1.5 space-y-1">
                  {conflicts.map((c) => <li key={c.id} className="break-words"><span className="font-semibold">{c.reference}</span> · {c.guest_name || "Guest not recorded"} · {fmtDate(c.check_in)} to {fmtDate(c.check_out)}</li>)}
                </ul>
                <label className="flex items-start gap-2.5 mt-3 cursor-pointer min-h-[44px] sm:min-h-0">
                  <input type="checkbox" className="mt-1 h-4 w-4 accent-coral shrink-0" checked={ack} onChange={(e) => { setAck(e.target.checked); setAckMissing(false); }} />
                  <span>I have reviewed the conflict and still want to save this booking.</span>
                </label>
                {ackMissing && <p className="text-red-600 mt-1 font-medium">Tick the box above to save despite the overlap, or change the dates.</p>}
              </div>
            )}
          </Section>

          <Section icon={ClipboardList} title="Booking information">
            <FormField id="bk-source" label="Booking Source" required error={err.source}>
              <select id="bk-source" className={inputCls(err.source)} value={f.source} onChange={text("source")}>{SOURCES.map((s) => <option key={s}>{s}</option>)}</select>
            </FormField>
            <FormField id="bk-status" label="Booking Status" required error={err.status}>
              <select id="bk-status" className={inputCls(err.status)} value={f.status} onChange={text("status")}>{STATUS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
            </FormField>
            {f.source === "Other" && (
              <FormField id="bk-source-note" label="Other Source Description (optional)" error={err.source_note} className="sm:col-span-2">
                <input id="bk-source-note" className={inputCls(err.source_note)} value={f.source_note} onChange={text("source_note")} maxLength={120} placeholder="For example: referral, phone enquiry" />
              </FormField>
            )}
            <FormField id="bk-notes" label="Booking Notes" error={err.notes} className="sm:col-span-2">
              <textarea id="bk-notes" rows={3} className={inputCls(err.notes)} value={f.notes} onChange={text("notes")} maxLength={2000} />
            </FormField>
          </Section>

          <Section icon={Wallet} title="Payment information (AUD)">
            <FormField id="bk-total" label="Total Booking Amount (AUD)" required error={err.total_amount}>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted text-sm pointer-events-none">$</span>
                <input id="bk-total" type="number" min="0" step="0.01" inputMode="decimal" className={`${inputCls(err.total_amount)} !pl-7`} value={f.total_amount} onChange={(e) => onTotal(e.target.value)} placeholder="0.00" aria-invalid={!!err.total_amount} aria-describedby={err.total_amount ? "bk-total-err" : undefined} />
              </div>
            </FormField>
            <FormField id="bk-paystatus" label="Payment Status" required error={err.payment_status}>
              <select id="bk-paystatus" className={inputCls(err.payment_status)} value={f.payment_status} onChange={(e) => onPayStatus(e.target.value)} aria-invalid={!!err.payment_status}>
                {PAYMENT_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </FormField>
            <FormField id="bk-paid" label="Amount Paid (AUD)" error={err.amount_paid}>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted text-sm pointer-events-none">$</span>
                <input id="bk-paid" type="number" min="0" step="0.01" inputMode="decimal" className={`${inputCls(err.amount_paid)} !pl-7`} value={f.amount_paid} onChange={(e) => onPaid(e.target.value)} placeholder="0.00" aria-invalid={!!err.amount_paid} aria-describedby={err.amount_paid ? "bk-paid-err" : undefined} />
              </div>
            </FormField>
            <FormField id="bk-balance" label="Remaining Balance (AUD)">
              <input id="bk-balance" readOnly tabIndex={-1} className={`${inputCls()} !bg-canvas font-semibold`} value={aud(balance)} />
            </FormField>
          </Section>

          <Section icon={FileText} title="Booking summary">
            <dl className="sm:col-span-2 rounded-xl bg-canvas border border-line p-4 grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-2">
              <Row k="Guest" v={f.guest_name.trim()} />
              <Row k="Property" v={f.listing?.label} />
              <Row k="Check-in" v={f.check_in && fmtDate(f.check_in)} />
              <Row k="Check-out" v={f.check_out && fmtDate(f.check_out)} />
              <Row k="Nights" v={nights} />
              <Row k="Guests" v={f.guest_count} />
              <Row k="Source" v={sourceLabel} />
              <Row k="Status" v={statusLabel} />
              <Row k="Total amount" v={aud(total)} />
              <Row k="Amount paid" v={aud(paid)} />
              <Row k="Remaining balance" v={aud(balance)} />
            </dl>
          </Section>
        </form>
      )}
    </BookingModal>
  );
}
