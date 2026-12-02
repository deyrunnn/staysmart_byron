import React, { useContext } from "react";
import { Ctx } from "../lib/ctx";
import { FilterBar, Field, Select } from "./ui.jsx";

export const NO_FILTER = { neighbourhood: "", room_type: "", snapshot: "", price_min: "", price_max: "" };

// Shared analytics filters. `month={false}` hides the observation month and price range.
export function Filters({ f, setF, month }) {
  const { meta } = useContext(Ctx);
  const s = (k) => (v) => setF({ ...f, [k]: v });
  const shown = month === false ? ["neighbourhood", "room_type"] : Object.keys(NO_FILTER);
  const active = shown.filter((k) => f[k] !== "" && f[k] != null).length;
  return (
    <FilterBar activeCount={active} onClear={() => setF(NO_FILTER)} cols={month === false ? "sm:grid-cols-3" : "sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6"}>
      <Field label="Neighbourhood"><Select value={f.neighbourhood} onChange={s("neighbourhood")} placeholder="All" options={meta.neighbourhoods} /></Field>
      <Field label="Room type"><Select value={f.room_type} onChange={s("room_type")} placeholder="All" options={meta.room_types} /></Field>
      {month !== false && (
        <>
          <Field label="Observation period"><Select value={f.snapshot} onChange={s("snapshot")} placeholder="All months" options={meta.months.map((m) => ({ value: m.key, label: m.name }))} /></Field>
          <Field label="Min price (AUD)"><input className="input" type="number" inputMode="numeric" min="0" value={f.price_min} onChange={(e) => s("price_min")(e.target.value)} placeholder="Any" /></Field>
          <Field label="Max price (AUD)"><input className="input" type="number" inputMode="numeric" min="0" value={f.price_max} onChange={(e) => s("price_max")(e.target.value)} placeholder="Any" /></Field>
        </>
      )}
    </FilterBar>
  );
}
