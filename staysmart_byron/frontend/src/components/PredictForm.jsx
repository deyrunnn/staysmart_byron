import React, { useContext, useEffect, useRef, useState } from "react";
import { Sparkles, MapPin, Home, Minus, Plus } from "lucide-react";
import api from "../lib/api";
import { Ctx } from "../lib/ctx";
import { Field, Select, FormSection, Notice, Badge, Dl, Disclosure, Spinner, ProgressBar, Skeleton, useApi, money, pct, when } from "./ui.jsx";
import LocationMap, { COUNCIL_COORDS, isInCoverage } from "./LocationMap.jsx";

const COPY = {
  price: {
    run: "Estimate price",
    label: "Estimated nightly price",
    empty: "The estimated nightly price in AUD, how far off the model typically is, and whether the chosen month is supported by real price data.",
  },
  classification: {
    run: "Predict class",
    label: "Predicted minimum-stay class",
    empty: "Whether this listing is likely to be Short-Stay-Friendly (2 nights or fewer) or Restrictive (3 nights or more), with the model's confidence.",
  },
};

const human = (k) => k.replaceAll("_", " ");

const TOP_PROPERTY_TYPES = [
  "Entire home",
  "Entire villa",
  "Entire condo",
  "Entire cabin",
  "Private room in home",
];

const ROUND_2 = [
  "reviews_per_month", "review_scores_rating", "review_scores_location",
  "review_scores_value", "review_scores_cleanliness",
  "cal_open_rate", "cal_open_30", "cal_open_peak", "cal_open_offpeak", "cal_peak_minus_off",
];

function cleanDefaults(raw) {
  const out = { ...raw };
  ROUND_2.forEach((k) => {
    if (out[k] != null && !Number.isNaN(Number(out[k]))) {
      out[k] = Number(Number(out[k]).toFixed(2));
    }
  });
  return out;
}

const PRESETS = [
  { id: "default", label: "Model default (Byron Entire Home)", values: null },
  {
    id: "byron_villa",
    label: "Byron Bay Luxury Villa (8 guests)",
    values: {
      neighbourhood_cleansed: "BYRON SHIRE COUNCIL",
      property_type: "Entire villa",
      room_type: "Entire home/apt",
      latitude: -28.6435,
      longitude: 153.612,
      accommodates: 8,
      bedrooms: 4,
      beds: 5,
      bathrooms: 3,
      amenities_count: 58,
      host_is_superhost: 1,
      host_years: 6,
      calculated_host_listings_count: 2,
      number_of_reviews: 45,
      reviews_per_month: 1.5,
      review_scores_rating: 4.95,
      review_scores_location: 4.98,
      review_scores_value: 4.82,
      review_scores_cleanliness: 4.96,
      availability_365: 190,
      cal_open_rate: 0.52,
      cal_open_30: 0.35,
      cal_open_peak: 0.3,
      cal_open_offpeak: 0.72,
      cal_peak_minus_off: -0.42,
    },
  },
  {
    id: "lismore_room",
    label: "Lismore Private Room (2 guests)",
    values: {
      neighbourhood_cleansed: "LISMORE CITY COUNCIL",
      property_type: "Private room in home",
      room_type: "Private room",
      latitude: -28.8135,
      longitude: 153.277,
      accommodates: 2,
      bedrooms: 1,
      beds: 1,
      bathrooms: 1,
      amenities_count: 24,
      host_is_superhost: 1,
      host_years: 4,
      calculated_host_listings_count: 1,
      number_of_reviews: 28,
      reviews_per_month: 1.1,
      review_scores_rating: 4.88,
      review_scores_location: 4.8,
      review_scores_value: 4.9,
      review_scores_cleanliness: 4.92,
      availability_365: 260,
      cal_open_rate: 0.71,
      cal_open_30: 0.65,
      cal_open_peak: 0.68,
      cal_open_offpeak: 0.75,
      cal_peak_minus_off: -0.07,
    },
  },
  {
    id: "tweed_apt",
    label: "Tweed Coastal Condo (4 guests)",
    values: {
      neighbourhood_cleansed: "TWEED SHIRE COUNCIL",
      property_type: "Entire condo",
      room_type: "Entire home/apt",
      latitude: -28.179,
      longitude: 153.541,
      accommodates: 4,
      bedrooms: 2,
      beds: 2,
      bathrooms: 2,
      amenities_count: 38,
      host_is_superhost: 0,
      host_years: 5,
      calculated_host_listings_count: 4,
      number_of_reviews: 19,
      reviews_per_month: 0.85,
      review_scores_rating: 4.82,
      review_scores_location: 4.9,
      review_scores_value: 4.75,
      review_scores_cleanliness: 4.85,
      availability_365: 220,
      cal_open_rate: 0.6,
      cal_open_30: 0.45,
      cal_open_peak: 0.48,
      cal_open_offpeak: 0.7,
      cal_peak_minus_off: -0.22,
    },
  },
];

function Stepper({ value, onChange, min = 0, max = 99, step = 1, label }) {
  const num = Number(value) || 0;
  const dec = () => onChange(Math.max(min, Number((num - step).toFixed(1))));
  const inc = () => onChange(Math.min(max, Number((num + step).toFixed(1))));
  return (
    <div className="flex items-center justify-between rounded-xl border border-line bg-white px-2 h-11">
      <button
        type="button"
        onClick={dec}
        disabled={num <= min}
        aria-label={`Decrease ${label}`}
        className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-ink hover:bg-slate-100 disabled:opacity-35"
      >
        <Minus size={14} />
      </button>
      <span className="font-semibold text-sm tnum text-ink">{num}</span>
      <button
        type="button"
        onClick={inc}
        disabled={num >= max}
        aria-label={`Increase ${label}`}
        className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-ink hover:bg-slate-100 disabled:opacity-35"
      >
        <Plus size={14} />
      </button>
    </div>
  );
}

function PctSlider({ label, value, onChange }) {
  const pctVal = Math.round((Number(value) || 0) * 100);
  return (
    <Field label={`${label}: ${pctVal}%`}>
      <input
        type="range"
        min="0"
        max="100"
        step="1"
        value={pctVal}
        onChange={(e) => onChange(Number((Number(e.target.value) / 100).toFixed(2)))}
        className="w-full accent-forest-800 cursor-pointer h-2 mt-2"
      />
    </Field>
  );
}

export default function PredictForm({ task, cov, onDone }) {
  const { meta, go } = useContext(Ctx);
  const models = useApi(() => api.models(task), [task]);
  const active = models.data?.runs.find((r) => r.status === "active");
  const info = active?.info;

  const [f, setF] = useState(null);
  const [preset, setPreset] = useState("default");
  const [res, setRes] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const resultRef = useRef(null);

  useEffect(() => {
    if (info?.defaults) {
      setF(cleanDefaults(info.defaults));
      setPreset("default");
      setRes(null);
      setErr("");
    }
  }, [active?.id, task]);

  useEffect(() => {
    if (res && matchMedia("(max-width: 1023px)").matches) {
      resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [res]);

  if (!models.data) return <Skeleton className="h-64 w-full" />;

  const noModel = !active || !info;
  const numCols = info?.num_cols || [];
  const opts = info?.options || {};

  const set = (k) => (v) => setF((prev) => ({ ...prev, [k]: v }));
  const nSet = (k) => (e) => setF((prev) => ({ ...prev, [k]: e.target.value }));

  const setCouncil = (council) => {
    const coords = COUNCIL_COORDS[council];
    setF((prev) => ({
      ...prev,
      neighbourhood_cleansed: council,
      ...(coords ? { latitude: coords.lat, longitude: coords.lng } : {}),
    }));
  };

  const setSeasonal = (key, val) => {
    setF((prev) => {
      const next = { ...prev, [key]: val };
      const peak = Number(next.cal_open_peak) || 0;
      const off = Number(next.cal_open_offpeak) || 0;
      next.cal_peak_minus_off = Number((peak - off).toFixed(2));
      return next;
    });
  };

  const applyPreset = (id) => {
    setPreset(id);
    const found = PRESETS.find((p) => p.id === id);
    if (!info?.defaults) return;
    setF(cleanDefaults(found?.values ? { ...info.defaults, ...found.values } : info.defaults));
    setRes(null);
    setErr("");
  };

  const monthIdx = Math.max(1, Math.min(12, Math.round(Number(f?.snapshot_month || 6)))) - 1;
  const monthObj = meta.months[monthIdx];
  const monthKey = monthObj?.key || "jun";
  const supported = !cov || task !== "price" || cov.price_supported_months.includes(monthKey);
  const supportedNames = cov?.months.filter((m) => m.price_supported).map((m) => m.name) || [];
  const blockMsg = monthKey === "dec"
    ? meta.december_message
    : `${monthObj?.name} has no validated price observations, so a price estimate is not available. Supported months: ${supportedNames.join(", ")}.`;

  const inCoverage = f ? isInCoverage(f.latitude, f.longitude) : true;

  async function submit(e) {
    e.preventDefault();
    if (!f) return;
    setBusy(true);
    setErr("");
    setRes(null);
    try {
      const body = { ...f };
      numCols.forEach((k) => {
        if (body[k] !== undefined && body[k] !== "") body[k] = Number(body[k]);
      });
      const r = await api.predict(task, body);
      setRes({ ...r, inputs: body });
      onDone && onDone();
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  }

  const hasSeasonal = numCols.includes("cal_open_peak");
  const availableChips = TOP_PROPERTY_TYPES.filter((pt) => (opts.property_type || []).includes(pt));

  return (
    <div className="grid lg:grid-cols-5 gap-5 items-start">
      <form onSubmit={submit} className="card p-4 sm:p-5 space-y-4 lg:col-span-3 min-w-0" aria-label="Prediction inputs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold text-ink">Listing details</h3>
          {active ? <Badge tone="green">Active model: {active.algorithm} v{active.version}</Badge> : <Badge tone="amber">No active model</Badge>}
        </div>

        {noModel || !f ? (
          <Notice tone="warn" title="No active model for this task" action={<button type="button" className="btn-ghost btn-sm" onClick={() => go("performance")}>Open Model Performance</button>}>
            Activate a model in Model Performance before running predictions.
          </Notice>
        ) : (
          <>
            <Field label="Quick-fill demo preset" hint="Pick a sample Northern Rivers property, or customize below.">
              <Select value={preset} onChange={applyPreset} options={PRESETS.map((p) => ({ value: p.id, label: p.label }))} />
            </Field>

            <FormSection title="Property & location" icon={MapPin} cols={2}>
              <Field label="Neighbourhood (Council)" required className="sm:col-span-2">
                <Select value={f.neighbourhood_cleansed} onChange={setCouncil} options={opts.neighbourhood_cleansed || []} />
              </Field>
              <Field label="Property type" required className="sm:col-span-2">
                {availableChips.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {availableChips.map((pt) => (
                      <button
                        key={pt}
                        type="button"
                        onClick={() => set("property_type")(pt)}
                        className={`rounded-full px-2.5 py-1 text-xs font-medium border transition-colors ${
                          f.property_type === pt
                            ? "bg-forest-900 text-white border-forest-900"
                            : "bg-white text-ink border-line hover:border-slate-400"
                        }`}
                      >
                        {pt}
                      </button>
                    ))}
                  </div>
                )}
                <Select value={f.property_type} onChange={set("property_type")} options={opts.property_type || []} />
              </Field>
              <Field label="Room type" required className="sm:col-span-2">
                <Select value={f.room_type} onChange={set("room_type")} options={opts.room_type || []} />
              </Field>
              <div className="sm:col-span-2 pt-1">
                <LocationMap
                  lat={f.latitude}
                  lng={f.longitude}
                  onChange={(la, ln) => setF((prev) => ({ ...prev, latitude: la, longitude: ln }))}
                />
              </div>
            </FormSection>

            <FormSection title="Listing basics" icon={Home} cols={2}>
              <Field label="Guests (Accommodates)" required>
                <Stepper value={f.accommodates} onChange={set("accommodates")} min={1} max={20} step={1} label="guests" />
              </Field>
              <Field label="Bedrooms">
                <Stepper value={f.bedrooms} onChange={set("bedrooms")} min={0} max={20} step={1} label="bedrooms" />
              </Field>
              <Field label="Bathrooms">
                <Stepper value={f.bathrooms} onChange={set("bathrooms")} min={0} max={15} step={0.5} label="bathrooms" />
              </Field>
              <Field label="Host tenure (years)">
                <Stepper value={f.host_years} onChange={set("host_years")} min={0} max={30} step={1} label="host tenure" />
              </Field>
              <Field label="Amenities count"><input className="input" type="number" min="0" value={f.amenities_count} onChange={nSet("amenities_count")} /></Field>
              <Field label="Superhost">
                <Select
                  value={Number(f.host_is_superhost) === 1 ? "1" : "0"}
                  onChange={(v) => set("host_is_superhost")(Number(v))}
                  options={[{ value: "0", label: "No" }, { value: "1", label: "Yes" }]}
                />
              </Field>
              <Field label="Availability (days/yr)"><input className="input" type="number" min="0" max="365" value={f.availability_365} onChange={nSet("availability_365")} /></Field>
              <Field
                label="Snapshot month"
                required
                hint={task === "price" && cov ? `Price data: ${supportedNames.join(", ")}.` : undefined}
              >
                <Select
                  value={String(Math.round(Number(f.snapshot_month)))}
                  onChange={(v) => set("snapshot_month")(Number(v))}
                  options={meta.months.map((m, idx) => ({
                    value: String(idx + 1),
                    label: `${m.name}${task === "price" && cov ? (cov.price_supported_months.includes(m.key) ? " (supported)" : " (no price data)") : ""}`,
                  }))}
                />
              </Field>
            </FormSection>

            <Disclosure title="Advanced & seasonal details" sub="Pre-filled with model defaults. Open only if you want to adjust coordinates, reviews, or calendar rates.">
              <div className="space-y-4">
                <div className="grid sm:grid-cols-3 gap-3">
                  <Field label="Latitude"><input className="input" type="number" step="0.0001" value={f.latitude} onChange={nSet("latitude")} /></Field>
                  <Field label="Longitude"><input className="input" type="number" step="0.0001" value={f.longitude} onChange={nSet("longitude")} /></Field>
                  <Field label="Beds"><input className="input" type="number" min="0" step="1" value={f.beds} onChange={nSet("beds")} /></Field>
                  <Field label="Host listings count"><input className="input" type="number" min="1" step="1" value={f.calculated_host_listings_count} onChange={nSet("calculated_host_listings_count")} /></Field>
                  <Field label="Total reviews"><input className="input" type="number" min="0" value={f.number_of_reviews} onChange={nSet("number_of_reviews")} /></Field>
                  <Field label="Reviews / month"><input className="input" type="number" min="0" step="0.01" value={f.reviews_per_month} onChange={nSet("reviews_per_month")} /></Field>
                  <Field label="Overall rating"><input className="input" type="number" min="0" max="5" step="0.01" value={f.review_scores_rating} onChange={nSet("review_scores_rating")} /></Field>
                  <Field label="Location score"><input className="input" type="number" min="0" max="5" step="0.01" value={f.review_scores_location} onChange={nSet("review_scores_location")} /></Field>
                  <Field label="Value score"><input className="input" type="number" min="0" max="5" step="0.01" value={f.review_scores_value} onChange={nSet("review_scores_value")} /></Field>
                  <Field label="Cleanliness score"><input className="input" type="number" min="0" max="5" step="0.01" value={f.review_scores_cleanliness} onChange={nSet("review_scores_cleanliness")} /></Field>
                </div>

                <div className="grid sm:grid-cols-2 gap-4 pt-2 border-t border-line">
                  <PctSlider label="Calendar open rate" value={f.cal_open_rate} onChange={set("cal_open_rate")} />
                  <PctSlider label="30-day open rate" value={f.cal_open_30} onChange={set("cal_open_30")} />
                  {hasSeasonal && (
                    <>
                      <PctSlider label="Summer peak open (Dec-Feb)" value={f.cal_open_peak} onChange={(v) => setSeasonal("cal_open_peak", v)} />
                      <PctSlider label="Winter off-peak open (Jun-Aug)" value={f.cal_open_offpeak} onChange={(v) => setSeasonal("cal_open_offpeak", v)} />
                      <div className="sm:col-span-2 flex items-center justify-between rounded-lg bg-slate-50 border border-line px-3 py-2 text-xs">
                        <span className="text-muted">Auto-calculated seasonal difference (Peak − Off-peak)</span>
                        <b className="tnum text-ink">{Math.round((Number(f.cal_peak_minus_off) || 0) * 100)}% ({Number(f.cal_peak_minus_off).toFixed(2)})</b>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </Disclosure>

            {!inCoverage && (
              <Notice tone="warn" title="Location is outside data coverage">
                This map pin ({Number(f.latitude).toFixed(4)}, {Number(f.longitude).toFixed(4)}) is outside the Northern Rivers training area. Move the pin inside the shaded Northern Rivers box or select a council above.
              </Notice>
            )}
            {!supported && <Notice tone="warn" title={monthKey === "dec" ? "December is not supported for price estimates" : "Period not supported"}>{blockMsg}</Notice>}
            {err && <Notice tone="error">{err}</Notice>}
            <button className="btn-primary w-full sm:w-auto" disabled={busy || !supported || !inCoverage || noModel}>
              {busy ? <Spinner /> : <Sparkles size={16} aria-hidden="true" />} {busy ? "Working" : COPY[task].run}
            </button>
          </>
        )}
      </form>

      <div ref={resultRef} className="lg:col-span-2 min-w-0 scroll-mt-20 lg:sticky lg:top-6" aria-live="polite">
        <ResultPanel task={task} res={res} busy={busy} mae={active?.metrics?.mae} />
      </div>
    </div>
  );
}

function ResultPanel({ task, res, busy, mae }) {
  if (busy) return <div className="card p-5 space-y-3"><Skeleton className="h-4 w-1/2" /><Skeleton className="h-12 w-2/3" /><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-5/6" /></div>;
  if (!res) {
    return (
      <div className="rounded-2xl border-2 border-dashed border-line bg-white/60 p-6 text-center">
        <div className="mx-auto h-11 w-11 rounded-full bg-forest-50 text-forest-700 inline-flex items-center justify-center"><Sparkles size={20} aria-hidden="true" /></div>
        <div className="font-semibold text-ink mt-3">Your result will appear here</div>
        <p className="text-sm text-muted mt-1 leading-relaxed">{COPY[task].empty}</p>
      </div>
    );
  }
  if (res.status === "blocked") {
    return (
      <div className="card p-4 sm:p-5 space-y-3">
        <Notice tone="warn" title="Prediction not available">{res.result.message}</Notice>
        {res.result.limitation && <Notice tone="info" title="Methodology note">{res.result.limitation}</Notice>}
        <p className="text-xs text-muted">This request was saved to Prediction History as blocked, so there is a record of what the data could not support.</p>
      </div>
    );
  }
  const r = res.result;
  const short = r.label === "Short-Stay-Friendly";
  return (
    <div className="card overflow-hidden">
      <div className="bg-forest-900 text-white p-5">
        <div className="text-xs uppercase font-semibold tracking-wide text-white/75">{COPY[task].label}</div>
        <div className="mt-1.5 text-4xl sm:text-5xl font-bold tnum leading-tight break-words">
          {task === "price" && <>{money(r.price_aud)}<span className="text-base font-medium text-white/75 ml-2">AUD / night</span></>}
          {task === "classification" && <span className="text-3xl sm:text-4xl">{r.label}</span>}
        </div>
        {task === "price" && mae != null && <div className="text-sm text-white/85 mt-2">On unseen listings the model is typically off by about <b>${Math.round(mae)}</b> a night.</div>}
      </div>
      <div className="p-4 sm:p-5 space-y-4">
        {task === "classification" && r.probability_short_stay != null && (
          <div>
            <div className="flex justify-between text-sm mb-1.5">
              <span className="text-muted">Chance of Short-Stay-Friendly{r.threshold != null ? ` (threshold ${(r.threshold * 100).toFixed(0)}%)` : ""}</span>
              <b className="tnum">{pct(r.probability_short_stay * 100)}</b>
            </div>
            <ProgressBar value={r.probability_short_stay * 100} label="Probability of short-stay-friendly" />
            <div className="mt-2"><Badge tone={short ? "green" : "coral"}>{short ? "Guests can book 1 to 2 nights" : "Guests need 3 nights or more"}</Badge></div>
          </div>
        )}
        <p className="text-sm text-muted leading-relaxed">{r.explanation}</p>
        {r.warnings?.map((w) => <Notice key={w} tone="warn">{w}</Notice>)}
        <div className="border-t border-line pt-3 text-xs text-muted space-y-2">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            Model <Badge tone="teal">{res.model.algorithm} v{res.model.version}</Badge> <span>loaded {when(res.model.trained_at)}</span>
          </div>
          <details className="group">
            <summary className="cursor-pointer font-semibold text-ink min-h-[32px] flex items-center">Input summary</summary>
            <Dl cols={2} className="mt-2" items={Object.entries(res.inputs).map(([k, v]) => ({ k: human(k), v: String(v) }))} />
          </details>
        </div>
      </div>
    </div>
  );
}
