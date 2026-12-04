import React, { useContext, useEffect, useState } from "react";
import { Pencil, Trash2, Eye, Download, ArrowUpDown, ArrowUp, ArrowDown } from "lucide-react";
import api, { download } from "../lib/api";
import { Ctx } from "../lib/ctx";
import { Card, Select, Field, Dialog, ConfirmDialog, Dl, FilterBar, SearchInput, Table, Pager, Empty, Loading, Notice, sourceBadge, useToast, money, num, when } from "./ui.jsx";
import ListingForm from "./ListingForm.jsx";

const SORTS = [
  ["id:desc", "Newest first"], ["id:asc", "Oldest first"], ["price:desc", "Price: high to low"], ["price:asc", "Price: low to high"],
  ["neighbourhood:asc", "Neighbourhood A to Z"], ["availability_365:desc", "Most available"], ["minimum_nights:asc", "Shortest minimum stay"],
];
const NO_Q = { search: "", neighbourhood: "", room_type: "", source: "", snapshot: "", sort: "id", order: "desc", page: 1 };
const PAGE = 25;

// Server-side paginated listings: a table on wide screens, record cards everywhere else.
// Used by Listing Management and Master Dataset.
export default function ListingsTable({ master, refreshKey }) {
  const { meta } = useContext(Ctx);
  const toast = useToast();
  const [q, setQ] = useState(NO_Q);
  const [search, setSearch] = useState(""); // typed text; applied to q after a short pause
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const [view, setView] = useState(null);
  const [edit, setEdit] = useState(null);
  const [del, setDel] = useState(null);
  const [delBusy, setDelBusy] = useState(false);
  const [delErr, setDelErr] = useState("");
  const set = (k, v) => setQ((s) => ({ ...s, [k]: v, page: k === "page" ? v : 1 }));
  const load = () => api.listings({ ...q, page_size: PAGE }).then((d) => { setData(d); setErr(""); }).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, [q, refreshKey]); // eslint-disable-line
  useEffect(() => { const t = setTimeout(() => setQ((s) => (s.search === search.trim() ? s : { ...s, search: search.trim(), page: 1 })), 300); return () => clearTimeout(t); }, [search]);
  const sort = (k) => setQ((s) => ({ ...s, sort: k, order: s.sort === k && s.order === "asc" ? "desc" : "asc", page: 1 }));
  const active = ["neighbourhood", "room_type", "source", "snapshot"].filter((k) => q[k]).length + (q.search ? 1 : 0);
  const clear = () => { setSearch(""); setQ(NO_Q); };

  const th = (k, label, align = "left") => {
    const on = q.sort === k;
    const Icon = !on ? ArrowUpDown : q.order === "asc" ? ArrowUp : ArrowDown;
    const pos = align === "center" ? "justify-center w-full" : align === "right" ? "justify-end w-full" : "";
    return (
      <button type="button" className={`inline-flex items-center gap-1 uppercase tracking-wide font-semibold hover:text-ink ${pos}`} onClick={() => sort(k)} aria-label={`Sort by ${label}`}>
        {label}
        <Icon size={12} className={on ? "text-coral" : ""} aria-hidden="true" />
      </button>
    );
  };

  async function remove() {
    setDelBusy(true); setDelErr("");
    try {
      await api.deleteListing(del.id);
      toast.success(`Listing ${del.listing_id} was deleted.`);
      setDel(null);
      if (data.rows.length === 1 && q.page > 1) set("page", q.page - 1); else load();
    } catch (e) { setDelErr(e.message); } finally { setDelBusy(false); }
  }
  async function openEdit(r) { try { setEdit(await api.listing(r.id)); } catch (e) { toast.error(e.message); } }

  const iconBtn = "btn-icon";
  const cols = [
    { label: "Listing", mobile: "title", header: th("listing_id", "Listing"), wrap: true,
      render: (r) => <div className="min-w-0 max-w-[260px]"><div className="font-medium text-ink truncate" title={r.display_name}>{r.display_name}</div><div className="font-mono text-[11px] text-muted truncate">{r.listing_id}</div></div>,
      cardRender: (r) => <><div className="break-words">{r.display_name}</div><div className="font-mono text-[11px] font-normal text-muted break-all mt-0.5">ID {r.listing_id}</div></> },
    { label: "Source", mobile: "badge", header: th("source", "Source"), render: (r) => sourceBadge(r.source) },
    { label: "Neighbourhood", header: th("neighbourhood", "Area"), render: (r) => <div><div>{r.neighbourhood}</div><div className="text-xs text-muted">{r.room_type}</div></div>, cardRender: (r) => r.neighbourhood },
    { label: "Room type", mobile: "cardOnly", render: (r) => r.room_type },
    { label: "Month", align: "center", header: th("snapshot", "Month", "center"), render: (r) => <div className="text-center capitalize">{r.snapshot || "-"}</div> },
    { label: "Nightly price", align: "center", header: th("price", "Price", "center"), render: (r) => <div className="text-center">{money(r.price)}</div> },
    { label: "Min nights", align: "center", header: th("minimum_nights", "Min nights", "center"), render: (r) => <div className="text-center">{num(r.minimum_nights)}</div> },
    { label: "Availability", align: "center", header: th("availability_365", "Availability", "center"), render: (r) => <div className="text-center">{num(r.availability_365)}</div> },
    { label: "", render: (r) => (
        <div className="flex justify-end gap-0.5">
          <button type="button" title="View" aria-label={`View listing ${r.listing_id}`} onClick={() => setView(r)} className={iconBtn}><Eye size={16} /></button>
          <button type="button" title="Edit" aria-label={`Edit listing ${r.listing_id}`} onClick={() => openEdit(r)} className={iconBtn}><Pencil size={16} /></button>
          <button type="button" title="Delete" aria-label={`Delete listing ${r.listing_id}`} onClick={() => { setDelErr(""); setDel(r); }} className={`${iconBtn} !text-coral-ink hover:!bg-blush`}><Trash2 size={16} /></button>
        </div>),
      cardRender: (r) => (
        <>
          <button type="button" className="btn-ghost" aria-label={`View listing ${r.listing_id}`} onClick={() => setView(r)}><Eye size={16} aria-hidden="true" /> View</button>
          <button type="button" className="btn-ghost" aria-label={`Edit listing ${r.listing_id}`} onClick={() => openEdit(r)}><Pencil size={16} aria-hidden="true" /> Edit</button>
          <button type="button" className="btn-ghost !text-coral-ink" aria-label={`Delete listing ${r.listing_id}`} onClick={() => { setDelErr(""); setDel(r); }}><Trash2 size={16} aria-hidden="true" /> Delete</button>
        </>) },
  ];

  return (
    <div className="space-y-4">
      <FilterBar activeCount={active} onClear={clear} cols="sm:grid-cols-2 lg:grid-cols-4"
        search={<SearchInput value={search} onChange={setSearch} placeholder="Search listings" />}>
        <Field label="Neighbourhood"><Select value={q.neighbourhood} onChange={(v) => set("neighbourhood", v)} placeholder="All areas" options={meta.neighbourhoods} /></Field>
        <Field label="Room type"><Select value={q.room_type} onChange={(v) => set("room_type", v)} placeholder="All room types" options={meta.room_types} /></Field>
        <Field label="Source"><Select value={q.source} onChange={(v) => set("source", v)} placeholder="All sources" options={["original", "manual", "import"]} /></Field>
        <Field label="Observation month"><Select value={q.snapshot} onChange={(v) => set("snapshot", v)} placeholder="All months" options={meta.months.map((m) => ({ value: m.key, label: m.name }))} /></Field>
      </FilterBar>

      <Card
        title={data ? `${num(data.total)} ${data.total === 1 ? "record" : "records"}${active ? " match" : ""}` : "Records"}
        sub={active ? "Filtered view" : "All records"}
        right={
          <div className="flex flex-wrap items-end gap-2 w-full sm:w-auto">
            <div className="wide:hidden flex-1 sm:flex-none sm:w-56"><Select aria-label="Sort records" value={`${q.sort}:${q.order}`} onChange={(v) => { const [s, o] = v.split(":"); setQ((x) => ({ ...x, sort: s, order: o, page: 1 })); }} options={SORTS.map(([value, label]) => ({ value, label }))} /></div>
            {master && <button type="button" className="btn-ghost" onClick={() => download(api.exportUrl(q), "master_dataset_filtered.csv")}><Download size={16} aria-hidden="true" /> Export {active ? "filtered view" : "all"}</button>}
          </div>}>
        {err && !data ? <Loading error={err} onRetry={load} /> : !data ? <Loading /> : data.rows.length === 0 ? (
          <Empty title="No listings match" action={active ? <button type="button" className="btn-ghost" onClick={clear}>Clear filters</button> : null}>Try a different search or clear a filter.</Empty>
        ) : (
          <>
            {err && <div className="mb-3"><Notice tone="error">Could not refresh the list: {err}</Notice></div>}
            <Table cardsBelow="wide" cols={cols} rows={data.rows} />
            <Pager page={q.page} size={PAGE} total={data.total} onPage={(p) => set("page", p)} />
          </>
        )}
      </Card>

      {view && (
        <Dialog size="md" title={view.display_name} subtitle={`Listing ${view.listing_id}`} onClose={() => setView(null)}
          footer={<><button type="button" className="btn-ghost" onClick={() => setView(null)}>Close</button><button type="button" className="btn-primary" onClick={() => { const r = view; setView(null); openEdit(r); }}><Pencil size={16} aria-hidden="true" /> Edit listing</button></>}>
          <div className="space-y-5">
            <div><h3 className="text-sm font-semibold mb-2">Location and type</h3>
              <Dl items={[{ k: "Neighbourhood", v: view.neighbourhood }, { k: "Property type", v: view.property_type }, { k: "Room type", v: view.room_type }, { k: "Season", v: view.season }]} /></div>
            <div><h3 className="text-sm font-semibold mb-2">Capacity and features</h3>
              <Dl cols={3} items={[{ k: "Accommodates", v: view.accommodates }, { k: "Bedrooms", v: view.bedrooms }, { k: "Bathrooms", v: view.bathrooms }, { k: "Amenities", v: view.amenities_count }, { k: "Superhost", v: view.host_is_superhost }, { k: "Reviews", v: view.number_of_reviews }]} /></div>
            <div><h3 className="text-sm font-semibold mb-2">Availability and pricing</h3>
              <Dl cols={3} items={[{ k: "Month", v: view.snapshot && <span className="capitalize">{view.snapshot}</span> }, { k: "Nightly price", v: view.price != null ? money(view.price) : null }, { k: "Min nights", v: view.minimum_nights }, { k: "Availability", v: view.availability_365 != null ? `${view.availability_365} days` : null }]} /></div>
            <div><h3 className="text-sm font-semibold mb-2">Record</h3>
              <Dl items={[{ k: "Source", v: sourceBadge(view.source) }, { k: "Dataset version", v: view.dataset_version_id }, { k: "Added", v: when(view.created_at) }]} /></div>
          </div>
        </Dialog>
      )}
      {edit && (
        <Dialog size="lg" title={`Edit listing ${edit.listing_id}`} onClose={() => setEdit(null)}>
          <ListingForm lockId submitLabel="Save changes" onReset={false}
            initial={Object.fromEntries(Object.entries(edit).map(([k, v]) => [k, v ?? ""]))}
            onSubmit={async (b) => { await api.editListing(edit.id, b); setEdit(null); toast.success(`Listing ${edit.listing_id} was updated.`); load(); }} />
        </Dialog>
      )}
      {del && (
        <ConfirmDialog tone="danger" title="Delete this listing?" confirmLabel="Delete listing" busy={delBusy} error={delErr} onCancel={() => setDel(null)} onConfirm={remove}>
          <p>This permanently removes the record. It cannot be undone.</p>
          <Dl cols={1} className="mt-3 panel" items={[{ k: "Listing", v: del.display_name }, { k: "ID", v: <span className="font-mono text-xs break-all">{del.listing_id}</span> }, ...(del.snapshot ? [{ k: "Month", v: <span className="capitalize">{del.snapshot}</span> }] : [])]} />
        </ConfirmDialog>
      )}
    </div>
  );
}