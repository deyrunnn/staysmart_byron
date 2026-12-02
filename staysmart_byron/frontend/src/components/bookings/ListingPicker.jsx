import React, { useEffect, useRef, useState } from "react";
import { Search, ChevronDown, Loader2 } from "lucide-react";
import api from "../../lib/api";
import { inputCls } from "./shared.jsx";

// Searchable dropdown over the listings already in the database. Only a row picked from the list
// can be chosen, so a made-up listing reference cannot reach the form.
export default function ListingPicker({ id, value, onChange, error }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState("");
  const [active, setActive] = useState(0);
  const box = useRef(null);

  useEffect(() => {
    if (!open) return;
    let stale = false;
    setLoading(true);
    const t = setTimeout(() => {
      api.bookingListings({ search: query.trim(), limit: 20 })
        .then((r) => { if (!stale) { setRows(r.rows); setActive(0); setFailed(""); } })
        .catch((e) => { if (!stale) setFailed(e.message); })
        .finally(() => { if (!stale) setLoading(false); });
    }, 250);
    return () => { stale = true; clearTimeout(t); };
  }, [open, query]);

  useEffect(() => {
    const away = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", away);
    document.addEventListener("touchstart", away);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("touchstart", away); };
  }, []);

  const pick = (r) => { onChange(r); setOpen(false); setQuery(""); };
  function onKey(e) {
    if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setActive((a) => Math.min(a + 1, rows.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
    else if (e.key === "Enter" && open && rows[active]) { e.preventDefault(); pick(rows[active]); }
    else if (e.key === "Escape" && open) { e.stopPropagation(); setOpen(false); }
  }

  return (
    <div ref={box} className="relative">
      <div className="relative">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted pointer-events-none" />
        <input id={id} role="combobox" aria-expanded={open} aria-controls={`${id}-list`} aria-autocomplete="list"
          aria-invalid={!!error} aria-describedby={error ? `${id}-err` : undefined}
          aria-activedescendant={open && rows[active] ? `${id}-opt-${active}` : undefined}
          className={`${inputCls(error)} !pl-9 !pr-9`} autoComplete="off"
          placeholder="Search by name, listing ID or neighbourhood"
          value={open ? query : value?.label || ""}
          onFocus={() => setOpen(true)} onClick={() => setOpen(true)} onChange={(e) => { setQuery(e.target.value); setOpen(true); }} onKeyDown={onKey} />
        {loading ? <Loader2 size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted animate-spin" />
          : <ChevronDown size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted pointer-events-none" />}
      </div>
      {open && (
        <ul id={`${id}-list`} role="listbox" className="absolute z-30 mt-1 w-full max-h-64 overflow-auto bg-white border border-line rounded-xl shadow-glass py-1">
          {failed && <li className="px-3.5 py-3 text-sm text-red-600">{failed}</li>}
          {!failed && !loading && rows.length === 0 && <li className="px-3.5 py-3 text-sm text-muted">No listings match "{query}".</li>}
          {rows.map((r, i) => (
            <li key={r.listing_id} id={`${id}-opt-${i}`} role="option" aria-selected={value?.listing_id === r.listing_id}
              onMouseDown={(e) => e.preventDefault()} onClick={() => pick(r)} onMouseEnter={() => setActive(i)}
              className={`px-3.5 py-2.5 cursor-pointer min-h-[44px] ${i === active ? "bg-blush" : ""}`}>
              <div className="text-sm font-medium text-ink break-words">{r.label}</div>
              <div className="text-xs text-muted break-words">#{r.listing_id} · {r.neighbourhood} · {r.property_type} · sleeps {r.accommodates}</div>
            </li>
          ))}
          {rows.length >= 20 && <li className="px-3.5 py-2 text-[11px] text-muted border-t border-line">Showing the first 20. Type to narrow the list.</li>}
        </ul>
      )}
    </div>
  );
}
