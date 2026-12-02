import React, { useEffect, useState } from "react";
import { Plus, Eye, Pencil, Trash2, ChevronDown, ClipboardList, CalendarCheck, CheckCircle2, XCircle, Banknote } from "lucide-react";
import api from "../lib/api";
import { PageHeader, Card, Empty, Notice, Loading, Pager, Kpi, Field, FilterBar, SearchInput, useApi, useToast, num } from "../components/ui.jsx";
import BookingForm from "../components/bookings/BookingForm.jsx";
import BookingDetail from "../components/bookings/BookingDetail.jsx";
import { ConfirmDelete, StatusBadge, PaymentBadge, aud, fmtDate, sourceText, SOURCES, STATUS_OPTIONS, PAYMENT_OPTIONS } from "../components/bookings/shared.jsx";

const PAGE_SIZE = 10;
const NO_FILTERS = { search: "", status: "", payment_status: "", source: "", date_from: "", date_to: "" };

export default function Bookings() {
  const toast = useToast();
  const [filters, setFilters] = useState(NO_FILTERS);
  const [query, setQuery] = useState(""); // search text after a short pause, so we do not fetch on every key
  const [page, setPage] = useState(1);
  const [modal, setModal] = useState(null); // { type: "add" | "edit" | "view" | "delete", booking? }
  const [open, setOpen] = useState({});     // expanded cards
  const [fresh, setFresh] = useState(null); // id of a booking that was just saved, highlighted for a moment
  const [delBusy, setDelBusy] = useState(false);
  const [delErr, setDelErr] = useState("");

  useEffect(() => { const t = setTimeout(() => { setQuery(filters.search.trim()); setPage(1); }, 300); return () => clearTimeout(t); }, [filters.search]);
  useEffect(() => { if (fresh == null) return; const t = setTimeout(() => setFresh(null), 5000); return () => clearTimeout(t); }, [fresh]);

  const { status, payment_status, source, date_from, date_to } = filters;
  const list = useApi(() => api.bookings({ search: query, status, payment_status, source, date_from, date_to, page, page_size: PAGE_SIZE }),
    [query, status, payment_status, source, date_from, date_to, page]);
  const summary = useApi(api.bookingSummary);

  const set = (k) => (e) => { setFilters((f) => ({ ...f, [k]: e.target.value })); if (k !== "search") setPage(1); };
  const active = [status, payment_status, source, date_from, date_to].filter(Boolean).length + (filters.search ? 1 : 0);
  const filtered = active > 0 || !!query;
  const clear = () => { setFilters(NO_FILTERS); setQuery(""); setPage(1); };

  function saved(b, mode) {
    setModal(null);
    toast.success(mode === "add" ? `Booking ${b.reference} was added.` : `Booking ${b.reference} was updated.`);
    setFresh(b.id);
    // a new booking must not be hidden behind old filters or a later page: reset them, which reloads the list
    const needsReset = mode === "add" && (filtered || filters.search || page !== 1);
    if (needsReset) clear(); else list.reload();
    summary.reload();
  }

  async function remove() {
    setDelBusy(true); setDelErr("");
    try {
      await api.deleteBooking(modal.booking.id);
      toast.success(`Booking ${modal.booking.reference} was deleted.`);
      setModal(null);
      // if that was the last row on this page, step back one page
      if (list.data?.rows.length === 1 && page > 1) setPage(page - 1); else list.reload();
      summary.reload();
    } catch (x) { setDelErr(x.message); } finally { setDelBusy(false); }
  }

  const rows = list.data?.rows || [];
  const s = summary.data;
  const nothingYet = s && s.total === 0 && !filtered;

  const actions = (b, big) => {
    const ask = () => { setDelErr(""); setModal({ type: "delete", booking: b }); };
    if (big) return (
      <>
        <button type="button" className="btn-ghost" onClick={() => setModal({ type: "view", booking: b })} aria-label={`View booking ${b.reference}`}><Eye size={16} aria-hidden="true" /> View</button>
        <button type="button" className="btn-ghost" onClick={() => setModal({ type: "edit", booking: b })} aria-label={`Edit booking ${b.reference}`}><Pencil size={16} aria-hidden="true" /> Edit</button>
        <button type="button" className="btn-ghost !text-coral-ink" onClick={ask} aria-label={`Delete booking ${b.reference}`}><Trash2 size={16} aria-hidden="true" /> Delete</button>
      </>
    );
    return (
      <>
        <button type="button" className="btn-icon" onClick={() => setModal({ type: "view", booking: b })} aria-label={`View booking ${b.reference}`} title="View details"><Eye size={16} /></button>
        <button type="button" className="btn-icon" onClick={() => setModal({ type: "edit", booking: b })} aria-label={`Edit booking ${b.reference}`} title="Edit booking"><Pencil size={16} /></button>
        <button type="button" className="btn-icon !text-coral-ink hover:!bg-blush" onClick={ask} aria-label={`Delete booking ${b.reference}`} title="Delete booking"><Trash2 size={16} /></button>
      </>
    );
  };

  return (
    <div className="space-y-5">
      <PageHeader title="Booking Records" intro="Manage and monitor manually recorded guest reservations across your properties.">
        <button type="button" className="btn-primary" onClick={() => setModal({ type: "add" })}><Plus size={18} aria-hidden="true" /> Add Booking</button>
      </PageHeader>

      <Notice tone="info">These are reservations entered by your team, in AUD. They are separate from the Airbnb availability data and are not used to train or change any model.</Notice>

      {/* KPI cards: always from the database, refreshed after every add, edit and delete */}
      {summary.error && !s ? <Loading error={summary.error} onRetry={summary.reload} /> : (
        <div className="grid grid-cols-1 min-[360px]:grid-cols-2 xl:grid-cols-5 gap-3">
          <Kpi icon={ClipboardList} tone="slate" label="Total Bookings" value={s ? num(s.total) : "-"} />
          <Kpi icon={CalendarCheck} tone="green" label="Confirmed" value={s ? num(s.confirmed) : "-"} />
          <Kpi icon={CheckCircle2} tone="teal" label="Completed" value={s ? num(s.completed) : "-"} />
          <Kpi icon={XCircle} tone="red" label="Cancelled" value={s ? num(s.cancelled) : "-"} />
          <Kpi className="min-[360px]:col-span-2 xl:col-span-1" icon={Banknote} tone="forest" label="Booking Revenue (AUD)" value={s ? aud(s.revenue) : "-"}
            hint={s ? `${aud(s.collected)} paid · cancelled excluded` : undefined} />
        </div>
      )}

      <FilterBar activeCount={active} onClear={clear} cols="sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5"
        search={<SearchInput placeholder="Search reference, guest or listing" value={filters.search} onChange={(v) => set("search")({ target: { value: v } })} />}>
        <Field label="Booking status"><select className="select" value={status} onChange={set("status")}><option value="">All statuses</option>{STATUS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></Field>
        <Field label="Payment status"><select className="select" value={payment_status} onChange={set("payment_status")}><option value="">All payments</option>{PAYMENT_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></Field>
        <Field label="Source"><select className="select" value={source} onChange={set("source")}><option value="">All sources</option>{SOURCES.map((o) => <option key={o}>{o}</option>)}</select></Field>
        <Field label="Check-in from"><input type="date" className="input" value={date_from} max={date_to || undefined} onChange={set("date_from")} /></Field>
        <Field label="Check-in to"><input type="date" className="input" value={date_to} min={date_from || undefined} onChange={set("date_to")} /></Field>
      </FilterBar>

      <Card title={list.data ? `${num(list.data.total)} ${list.data.total === 1 ? "booking" : "bookings"}${filtered ? " match" : ""}` : "Bookings"}>
        {!list.data ? <Loading error={list.error} onRetry={list.reload} /> : nothingYet ? (
          <Empty title="No bookings recorded yet" action={<button type="button" className="btn-primary" onClick={() => setModal({ type: "add" })}><Plus size={16} aria-hidden="true" /> Add the first booking</button>}>Bookings you add will appear here.</Empty>
        ) : rows.length === 0 ? (
          <Empty title="No bookings match your search" action={<button type="button" className="btn-ghost" onClick={clear}>Clear filters</button>}>Try a different reference, guest or listing, or widen the filters.</Empty>
        ) : (
          <>
            {list.error && <div className="mb-3"><Notice tone="error">Could not refresh the list: {list.error} <button type="button" className="underline font-semibold ml-1" onClick={list.reload}>Try again</button></Notice></div>}

            {/* Wide desktop: table with the Actions column pinned */}
            <div className="hidden wide:block table-wrap">
              <table className="min-w-[960px]">
                <thead><tr>
                  <th>Reference</th><th>Guest</th><th>Property</th><th>Stay</th>
                  <th className="text-right">Guests</th><th className="text-right">Amount (AUD)</th>
                  <th>Payment</th><th>Status</th>
                  <th className="sticky right-0 bg-canvas text-right shadow-[-8px_0_8px_-8px_rgba(15,23,42,.12)]">Actions</th>
                </tr></thead>
                <tbody>
                  {rows.map((b) => (
                    <tr key={b.id} className={fresh === b.id ? "bg-blush" : ""}>
                      <td className="font-semibold text-ink whitespace-nowrap">{b.reference}</td>
                      <td className="max-w-[150px] truncate" title={b.guest_name || ""}>{b.guest_name || <span className="text-muted">Not recorded</span>}</td>
                      <td className="max-w-[200px] truncate" title={b.listing_name || ""}>{b.listing_name || "-"}</td>
                      <td className="whitespace-nowrap"><div>{fmtDate(b.check_in)} to {fmtDate(b.check_out)}</div><div className="text-xs text-muted">{b.nights ?? "-"} nights</div></td>
                      <td className="text-right tnum">{b.guest_count ?? "-"}</td>
                      <td className="text-right font-medium tnum whitespace-nowrap">{aud(b.total_amount)}</td>
                      <td><PaymentBadge value={b.payment_status} /></td><td><StatusBadge value={b.status} /></td>
                      <td className={`sticky right-0 text-right shadow-[-8px_0_8px_-8px_rgba(15,23,42,.12)] ${fresh === b.id ? "bg-blush" : "bg-white"}`}><div className="inline-flex">{actions(b)}</div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Phones, tablets and small laptops: record cards with expandable details */}
            <ul className="wide:hidden grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 items-start">
              {rows.map((b) => (
                <li key={b.id} className={`border border-line rounded-xl p-3.5 min-w-0 ${fresh === b.id ? "bg-blush" : "bg-white"}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-ink break-words">{b.reference}</div>
                      <div className="text-sm text-ink break-words">{b.guest_name || <span className="text-muted">Guest not recorded</span>}</div>
                    </div>
                    <StatusBadge value={b.status} />
                  </div>
                  <div className="text-sm text-muted mt-1 break-words">{b.listing_name || "No property recorded"}</div>
                  <div className="text-sm text-ink mt-2">{fmtDate(b.check_in)} to {fmtDate(b.check_out)}</div>
                  <div className="text-xs text-muted">{b.nights ?? "-"} nights · {b.guest_count ?? "-"} guests</div>
                  <div className="flex items-center justify-between gap-2 mt-2"><span className="font-semibold text-ink">{aud(b.total_amount)}</span><PaymentBadge value={b.payment_status} /></div>
                  <button type="button" className="mt-2 w-full min-h-[44px] flex items-center justify-between text-sm font-semibold text-forest-700 border-t border-line pt-2" aria-expanded={!!open[b.id]}
                    onClick={() => setOpen((o) => ({ ...o, [b.id]: !o[b.id] }))}>
                    {open[b.id] ? "Hide details" : "Show details"} <ChevronDown size={16} className={open[b.id] ? "rotate-180" : ""} aria-hidden="true" />
                  </button>
                  {open[b.id] && (
                    <dl className="text-sm space-y-1.5 pb-2">
                      {[["Email", b.guest_email], ["Contact", b.guest_contact], ["Neighbourhood", b.neighbourhood], ["Source", sourceText(b)],
                        ["Amount paid", aud(b.amount_paid)], ["Balance", aud(b.remaining_balance)], ["Notes", b.notes]].map(([k, v]) => (
                        <div key={k} className="flex justify-between gap-3"><dt className="text-muted shrink-0">{k}</dt><dd className="text-right text-ink break-words min-w-0">{v || "-"}</dd></div>
                      ))}
                    </dl>
                  )}
                  <div className="flex gap-2 mt-2 [&>button]:flex-1 [&>button]:px-2">{actions(b, true)}</div>
                </li>
              ))}
            </ul>
            <Pager page={page} size={PAGE_SIZE} total={list.data.total} onPage={setPage} />
          </>
        )}
      </Card>

      {modal?.type === "add" && <BookingForm onClose={() => setModal(null)} onSaved={saved} />}
      {modal?.type === "edit" && <BookingForm bookingId={modal.booking.id} onClose={() => setModal(null)} onSaved={saved} />}
      {modal?.type === "view" && <BookingDetail id={modal.booking.id} onClose={() => setModal(null)} onEdit={(b) => setModal({ type: "edit", booking: b })} onDelete={(b) => { setDelErr(""); setModal({ type: "delete", booking: b }); }} />}
      {modal?.type === "delete" && <ConfirmDelete booking={modal.booking} busy={delBusy} error={delErr} onCancel={() => setModal(null)} onConfirm={remove} />}
    </div>
  );
}
