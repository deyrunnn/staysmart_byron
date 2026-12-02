import React, { useContext, useRef, useState } from "react";
import { Fingerprint, MapPin, Users, CalendarRange, Save, RotateCcw } from "lucide-react";
import { Ctx } from "../lib/ctx";
import { Field, FormSection, Select, Notice, Spinner } from "./ui.jsx";

export const BLANK = { listing_id: "", name: "", snapshot: "", neighbourhood: "", property_type: "", room_type: "Entire home/apt",
  accommodates: "", bedrooms: "", bathrooms: "", amenities_count: "", host_is_superhost: "No", number_of_reviews: "",
  availability_365: "", minimum_nights: "", price: "" };
const NUMS = ["listing_id", "accommodates", "bedrooms", "bathrooms", "amenities_count", "number_of_reviews", "availability_365", "minimum_nights", "price"];

// Turns form text into the JSON the API expects (empty text becomes null).
export const toBody = (f) => {
  const b = { ...f };
  NUMS.forEach((k) => (b[k] = f[k] === "" || f[k] == null ? null : Number(f[k])));
  ["name", "snapshot"].forEach((k) => (b[k] = f[k] || null));
  return b;
};

// Shared structured form for Manual Data Entry and the Edit dialog.
export default function ListingForm({ initial = BLANK, onSubmit, submitLabel = "Save listing", onReset, lockId }) {
  const { meta } = useContext(Ctx);
  const [f, setF] = useState({ ...BLANK, ...initial });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");
  const [busy, setBusy] = useState(false);
  const form = useRef(null);
  const set = (k) => (v) => setF({ ...f, [k]: v });
  const bad = (k) => ({ "aria-invalid": !!errors[k] });
  const inp = (k, p = {}) => <input className={`input ${errors[k] ? "!border-red-400" : ""}`} value={f[k] ?? ""} onChange={(e) => set(k)(e.target.value)} {...bad(k)} {...p} />;

  function check() {
    const e = {};
    ["neighbourhood", "property_type", "room_type"].forEach((k) => !f[k] && (e[k] = "Required"));
    if (!f.accommodates || Number(f.accommodates) < 1) e.accommodates = "Enter 1 or more";
    if (f.availability_365 !== "" && (Number(f.availability_365) < 0 || Number(f.availability_365) > 365)) e.availability_365 = "Must be 0 to 365";
    if (f.minimum_nights !== "" && Number(f.minimum_nights) < 1) e.minimum_nights = "Must be 1 or more";
    if (f.price !== "" && Number(f.price) <= 0) e.price = "Must be above 0";
    if (f.price !== "" && !f.snapshot) e.snapshot = "Pick the month this price was observed";
    setErrors(e);
    if (Object.keys(e).length) setTimeout(() => form.current?.querySelector('[aria-invalid="true"]')?.focus(), 0);
    return !Object.keys(e).length;
  }
  async function submit(e) {
    e.preventDefault();
    setError(""); setOk("");
    if (!check()) return;
    setBusy(true);
    try {
      const body = toBody(f);
      if (lockId) body.listing_id = null; // editing never changes the ID
      await onSubmit(body);
      setOk("Saved. The record is now in the Master Dataset.");
      if (!lockId) setF(BLANK);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  return (
    <form ref={form} onSubmit={submit} noValidate className="space-y-4">
      <FormSection title="Identification" icon={Fingerprint} sub="The ID links monthly snapshots of the same listing.">
        <Field label="Listing ID" hint={lockId ? "An existing ID cannot be changed." : "Leave empty to create one"}>{inp("listing_id", { type: "number", inputMode: "numeric", disabled: lockId })}</Field>
        <Field label="Listing name">{inp("name", { autoComplete: "off" })}</Field>
      </FormSection>

      <FormSection title="Location and type" icon={MapPin} cols={3}>
        <Field label="Neighbourhood" required error={errors.neighbourhood}>{inp("neighbourhood", { list: "nb" })}<datalist id="nb">{meta.neighbourhoods.map((n) => <option key={n} value={n} />)}</datalist></Field>
        <Field label="Property type" required error={errors.property_type}>{inp("property_type", { list: "pt" })}<datalist id="pt">{meta.property_types.map((n) => <option key={n} value={n} />)}</datalist></Field>
        <Field label="Room type" required error={errors.room_type}><Select value={f.room_type} onChange={set("room_type")} options={meta.room_types} /></Field>
      </FormSection>

      <FormSection title="Capacity and features" icon={Users} cols={3}>
        <Field label="Accommodates" required error={errors.accommodates}>{inp("accommodates", { type: "number", inputMode: "numeric", min: 1 })}</Field>
        <Field label="Bedrooms">{inp("bedrooms", { type: "number", inputMode: "decimal", min: 0, step: 0.5 })}</Field>
        <Field label="Bathrooms">{inp("bathrooms", { type: "number", inputMode: "decimal", min: 0, step: 0.5 })}</Field>
        <Field label="Amenities count">{inp("amenities_count", { type: "number", inputMode: "numeric", min: 0 })}</Field>
        <Field label="Number of reviews">{inp("number_of_reviews", { type: "number", inputMode: "numeric", min: 0 })}</Field>
        <Field label="Superhost"><Select value={f.host_is_superhost} onChange={set("host_is_superhost")} options={["Yes", "No"]} /></Field>
      </FormSection>

      <FormSection title="Availability and pricing" icon={CalendarRange} cols={2} sub="A price only counts for the month it was observed in.">
        <Field label="Observation month" hint="Needed if you enter a price" error={errors.snapshot}><Select value={f.snapshot} onChange={set("snapshot")} placeholder="Not specified" options={meta.months.map((m) => ({ value: m.key, label: m.name }))} /></Field>
        <Field label="Nightly price (AUD)" error={errors.price}>{inp("price", { type: "number", inputMode: "decimal", min: 0, step: 0.01 })}</Field>
        <Field label="Availability (days of 365)" error={errors.availability_365}>{inp("availability_365", { type: "number", inputMode: "numeric", min: 0, max: 365 })}</Field>
        <Field label="Minimum nights" error={errors.minimum_nights}>{inp("minimum_nights", { type: "number", inputMode: "numeric", min: 1 })}</Field>
      </FormSection>

      {error && <Notice tone="error">{error}</Notice>}
      {ok && <Notice tone="ok">{ok}</Notice>}
      <p className="text-xs text-muted">Fields marked with <span className="text-coral-ink font-bold">*</span> are required.</p>
      {/* On phones the buttons stay pinned to the bottom of the screen while you fill in the form */}
      <div className="flex flex-col-reverse sm:flex-row gap-2 max-sm:sticky max-sm:bottom-0 max-sm:-mx-4 max-sm:px-4 max-sm:pt-3 max-sm:pb-[max(0.75rem,env(safe-area-inset-bottom))] max-sm:bg-white/95 max-sm:backdrop-blur max-sm:border-t max-sm:border-line">
        {onReset !== false && <button type="button" className="btn-ghost" onClick={() => { setF({ ...BLANK, ...initial }); setErrors({}); setError(""); setOk(""); }}><RotateCcw size={16} aria-hidden="true" /> Reset</button>}
        <button className="btn-primary" disabled={busy}>{busy ? <Spinner /> : <Save size={16} aria-hidden="true" />} {submitLabel}</button>
      </div>
    </form>
  );
}
