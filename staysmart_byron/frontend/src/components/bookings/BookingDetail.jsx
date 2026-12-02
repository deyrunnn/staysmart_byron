import React from "react";
import { User, Home, CalendarDays, ClipboardList, Wallet, Pencil, Trash2 } from "lucide-react";
import api from "../../lib/api";
import { Loading, useApi, when } from "../ui.jsx";
import { BookingModal, StatusBadge, PaymentBadge, aud, fmtDate, sourceText } from "./shared.jsx";

function Block({ icon: Icon, title, children }) {
  return (
    <section className="border border-line rounded-xl p-4">
      <h4 className="flex items-center gap-2 text-sm font-semibold text-ink mb-3"><Icon size={16} className="text-forest-700" /> {title}</h4>
      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3">{children}</dl>
    </section>
  );
}
const Item = ({ k, children, wide }) => (
  <div className={`min-w-0 ${wide ? "sm:col-span-2" : ""}`}>
    <dt className="text-[11px] font-semibold uppercase tracking-wide text-muted">{k}</dt>
    <dd className="text-sm text-ink mt-0.5 break-words">{children || "-"}</dd>
  </div>
);

export default function BookingDetail({ id, onClose, onEdit, onDelete }) {
  const { data: b, error, reload } = useApi(() => api.booking(id), [id]);
  const stay = b && `${fmtDate(b.check_in)} to ${fmtDate(b.check_out)}`;
  return (
    <BookingModal size="xl" title={b ? `Booking ${b.reference}` : "Booking details"} onClose={onClose}
      subtitle={b ? `${b.guest_name || "Guest not recorded"} · ${stay}` : undefined}
      footer={b && <>
        <button type="button" className="btn-ghost" onClick={onClose}>Close</button>
        <button type="button" className="btn-ghost" onClick={() => onDelete(b)}><Trash2 size={16} className="text-coral-dark" /> Delete</button>
        <button type="button" className="btn-primary" onClick={() => onEdit(b)}><Pencil size={16} /> Edit Booking</button>
      </>}>
      {!b ? <Loading error={error} onRetry={reload} /> : (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2"><StatusBadge value={b.status} /><PaymentBadge value={b.payment_status} /></div>
          <Block icon={User} title="Guest information">
            <Item k="Guest name">{b.guest_name}</Item>
            <Item k="Number of guests">{b.guest_count}</Item>
            <Item k="Email">{b.guest_email}</Item>
            <Item k="Contact number">{b.guest_contact}</Item>
          </Block>
          <Block icon={Home} title="Property information">
            <Item k="Property" wide>{b.listing?.label || b.listing_name}</Item>
            <Item k="Listing ID">{b.listing_ref}</Item>
            <Item k="Neighbourhood">{b.listing?.neighbourhood || b.neighbourhood}</Item>
            {b.listing?.removed && <Item k="Note" wide>This listing is no longer in the database. The name and area saved with the booking are shown.</Item>}
          </Block>
          <Block icon={CalendarDays} title="Reservation details">
            <Item k="Booking reference">{b.reference}</Item>
            <Item k="Nights">{b.nights}</Item>
            <Item k="Check-in">{fmtDate(b.check_in)}</Item>
            <Item k="Check-out">{fmtDate(b.check_out)}</Item>
          </Block>
          <Block icon={ClipboardList} title="Booking information">
            <Item k="Source">{sourceText(b)}</Item>
            <Item k="Status"><StatusBadge value={b.status} /></Item>
            <Item k="Notes" wide><span className="whitespace-pre-wrap">{b.notes}</span></Item>
            <Item k="Created">{when(b.created_at)}</Item>
            <Item k="Last updated">{b.updated_at ? when(b.updated_at) : "-"}</Item>
          </Block>
          <Block icon={Wallet} title="Payment summary (AUD)">
            <Item k="Total amount">{aud(b.total_amount)}</Item>
            <Item k="Payment status"><PaymentBadge value={b.payment_status} /></Item>
            <Item k="Amount paid">{aud(b.amount_paid)}</Item>
            <Item k="Remaining balance"><span className={b.remaining_balance > 0 ? "font-semibold text-coral-dark" : ""}>{aud(b.remaining_balance)}</span></Item>
          </Block>
        </div>
      )}
    </BookingModal>
  );
}
