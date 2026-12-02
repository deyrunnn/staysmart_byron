import React, { useContext, useEffect, useRef, useState } from "react";
import { Sparkles, MapPin, Users, CalendarRange, Lightbulb } from "lucide-react";
import api from "../lib/api";
import { Ctx } from "../lib/ctx";
import { Field, Select, FormSection, Notice, Badge, Dl, Spinner, ProgressBar, Skeleton, useApi, money, pct, when } from "./ui.jsx";

const DEFAULTS = { neighbourhood: "Byron Shire", property_type: "Entire home", room_type: "Entire home/apt", accommodates: 4,
  bedrooms: 2, bathrooms: 1, amenities_count: 30, host_is_superhost: "No", number_of_reviews: 20, availability_365: 180, snapshot: "jun" };
const USES_MONTH = { price: true, demand: true, classification: false };
const USES_AVAIL = { price: true, classification: true, demand: false };
const COPY = {
  price: { run: "Estimate price", label: "Estimated nightly price", empty: "The estimated nightly price in AUD, how far off the model typically is, and whether the chosen month is supported by real price data." },
  classification: { run: "Predict class", label: "Predicted minimum-stay class", empty: "Whether this listing is likely to be Short-Stay-Friendly (2 nights or fewer) or Restrictive (3 nights or more), with the model's confidence." },
  demand: { run: "Estimate demand", label: "Availability-derived demand estimate", empty: "The predicted availability for this listing and the demand estimate that follows from it. This is an estimate, not actual occupancy." },
};
const human = (k) => k.replaceAll("_", " ");

// One prediction form for all three tasks. Unsupported price months are blocked before sending.
export default function PredictForm({ task, cov, onDone }) {
  const { meta, go } = useContext(Ctx);
  const [f, setF] = useState({ ...DEFAULTS, neighbourhood: meta.neighbourhoods[0] });
  const [res, setRes] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const resultRef = useRef(null);
  const models = useApi(() => api.models(task), [task]);
  const active = models.data?.runs.find((r) => r.status === "active");
  const set = (k) => (v) => setF({ ...f, [k]: v });
  const nSet = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const month = f.snapshot;
  const supported = !cov || task !== "price" || cov.price_supported_months.includes(month);
  const supportedNames = cov?.months.filter((m) => m.price_supported).map((m) => m.name) || [];
  const blockMsg = month === "dec" ? meta.december_message
    : `${meta.months.find((m) => m.key === month)?.name} has no validated price observations, so a price estimate is not available. Supported months: ${supportedNames.join(", ")}.`;

  // On phones and tablets the result sits below the form, so bring it into view.
  useEffect(() => {
    if (res && matchMedia("(max-width: 1023px)").matches) resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [res]);

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setErr(""); setRes(null);
    try {
      const body = { ...f };
      ["accommodates", "bedrooms", "bathrooms", "amenities_count", "number_of_reviews", "availability_365"].forEach((k) => (body[k] = Number(body[k])));
      const r = await api.predict(task, body);
      setRes({ ...r, inputs: body });
      onDone && onDone();
    } catch (e2) { setErr(e2.message); } finally { setBusy(false); }
  }

  const noModel = models.data && !active;
  return (
    <div className="grid lg:grid-cols-5 gap-5 items-start">
      <form onSubmit={submit} className="card p-4 sm:p-5 space-y-4 lg:col-span-3 min-w-0" aria-label="Prediction inputs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold text-ink">Listing details</h3>
          {active ? <Badge tone="green">Active model: {active.algorithm} v{active.version}</Badge> : models.data ? <Badge tone="amber">No active model</Badge> : null}
        </div>

        <FormSection title="Property" icon={MapPin} cols={2}>
          <Field label="Neighbourhood" required className="sm:col-span-2"><Select value={f.neighbourhood} onChange={set("neighbourhood")} options={meta.neighbourhoods} /></Field>
          <Field label="Property type" required><Select value={f.property_type} onChange={set("property_type")} options={meta.property_types} /></Field>
          <Field label="Room type" required><Select value={f.room_type} onChange={set("room_type")} options={meta.room_types} /></Field>
        </FormSection>

        <FormSection title="Capacity and features" icon={Users} cols={3}>
          <Field label="Accommodates" required><input className="input" type="number" inputMode="numeric" min="1" value={f.accommodates} onChange={nSet("accommodates")} /></Field>
          <Field label="Bedrooms"><input className="input" type="number" inputMode="decimal" min="0" step="0.5" value={f.bedrooms} onChange={nSet("bedrooms")} /></Field>
          <Field label="Bathrooms"><input className="input" type="number" inputMode="decimal" min="0" step="0.5" value={f.bathrooms} onChange={nSet("bathrooms")} /></Field>
          <Field label="Amenities"><input className="input" type="number" inputMode="numeric" min="0" value={f.amenities_count} onChange={nSet("amenities_count")} /></Field>
          <Field label="Reviews"><input className="input" type="number" inputMode="numeric" min="0" value={f.number_of_reviews} onChange={nSet("number_of_reviews")} /></Field>
          <Field label="Superhost"><Select value={f.host_is_superhost} onChange={set("host_is_superhost")} options={["Yes", "No"]} /></Field>
        </FormSection>

        {(USES_AVAIL[task] || USES_MONTH[task]) && (
          <FormSection title="Market context" icon={CalendarRange} cols={2}>
            {USES_AVAIL[task] && <Field label="Availability (days of 365)"><input className="input" type="number" inputMode="numeric" min="0" max="365" value={f.availability_365} onChange={nSet("availability_365")} /></Field>}
            {USES_MONTH[task] && (
              <Field label="Observation month" required hint={task === "price" && cov ? `Price data exists for ${supportedNames.join(", ")}.` : undefined}>
                <Select value={f.snapshot} onChange={set("snapshot")}
                  options={meta.months.map((m) => ({ value: m.key, label: `${m.name}${task === "price" && cov ? (cov.price_supported_months.includes(m.key) ? " (price data available)" : " (no price data)") : ""}` }))} />
              </Field>
            )}
          </FormSection>
        )}

        {!supported && <Notice tone="warn" title={month === "dec" ? "December is not supported for price estimates" : "Period not supported"}>{blockMsg}</Notice>}
        {noModel && (
          <Notice tone="warn" title="No active model for this task" action={<button type="button" className="btn-ghost btn-sm" onClick={() => go("performance")}>Open Model Performance</button>}>
            Train a model, then activate it in Model Performance before running predictions.
          </Notice>
        )}
        {err && <Notice tone="error">{err}</Notice>}
        <button className="btn-primary w-full sm:w-auto" disabled={busy || !supported || noModel}>{busy ? <Spinner /> : <Sparkles size={16} aria-hidden="true" />} {busy ? "Working" : COPY[task].run}</button>
      </form>

      <div ref={resultRef} className="lg:col-span-2 min-w-0 scroll-mt-20 lg:sticky lg:top-6" aria-live="polite">
        <ResultPanel task={task} res={res} busy={busy} mae={active?.metrics?.mae} />
      </div>
    </div>
  );
}

function ResultPanel({ task, res, busy, mae }) {
  if (busy) return <div className="card p-5 space-y-3"><Skeleton className="h-4 w-1/2" /><Skeleton className="h-12 w-2/3" /><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-5/6" /></div>;
  if (!res)
    return (
      <div className="rounded-2xl border-2 border-dashed border-line bg-white/60 p-6 text-center">
        <div className="mx-auto h-11 w-11 rounded-full bg-forest-50 text-forest-700 inline-flex items-center justify-center"><Lightbulb size={20} aria-hidden="true" /></div>
        <div className="font-semibold text-ink mt-3">Your result will appear here</div>
        <p className="text-sm text-muted mt-1 leading-relaxed">{COPY[task].empty}</p>
      </div>
    );
  if (res.status === "blocked")
    return (
      <div className="card p-4 sm:p-5 space-y-3">
        <Notice tone="warn" title="Prediction not available">{res.result.message}</Notice>
        {res.result.limitation && <Notice tone="info" title="Methodology note">{res.result.limitation}</Notice>}
        <p className="text-xs text-muted">This request was saved to Prediction History as blocked, so there is a record of what the data could not support.</p>
      </div>
    );
  const r = res.result;
  const short = r.label === "Short-Stay-Friendly";
  return (
    <div className="card overflow-hidden">
      <div className="bg-forest-900 text-white p-5">
        <div className="text-xs uppercase font-semibold tracking-wide text-white/75">{COPY[task].label}</div>
        <div className="mt-1.5 text-4xl sm:text-5xl font-bold tnum leading-tight break-words">
          {task === "price" && <>{money(r.price_aud)}<span className="text-base font-medium text-white/75 ml-2">AUD / night</span></>}
          {task === "classification" && <span className="text-3xl sm:text-4xl">{r.label}</span>}
          {task === "demand" && pct(r.demand_estimate_pct)}
        </div>
        {task === "price" && mae != null && <div className="text-sm text-white/85 mt-2">On unseen listings the model is typically off by about <b>${Math.round(mae)}</b> a night.</div>}
        {task === "demand" && <div className="text-sm text-white/85 mt-2">Predicted availability: <b>{r.availability_365}</b> of 365 days</div>}
      </div>
      <div className="p-4 sm:p-5 space-y-4">
        {task === "classification" && r.probability_short_stay != null && (
          <div>
            <div className="flex justify-between text-sm mb-1.5"><span className="text-muted">Chance of Short-Stay-Friendly</span><b className="tnum">{pct(r.probability_short_stay * 100)}</b></div>
            <ProgressBar value={r.probability_short_stay * 100} label="Probability of short-stay-friendly" />
            <div className="mt-2"><Badge tone={short ? "green" : "coral"}>{short ? "Guests can book 1 to 2 nights" : "Guests need 3 nights or more"}</Badge></div>
          </div>
        )}
        <p className="text-sm text-muted leading-relaxed">{r.explanation}</p>
        {r.warnings?.map((w) => <Notice key={w} tone="warn">{w}</Notice>)}
        <div className="border-t border-line pt-3 text-xs text-muted space-y-2">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">Model <Badge tone="teal">{res.model.algorithm} v{res.model.version}</Badge> <span>trained {when(res.model.trained_at)}</span></div>
          <details className="group">
            <summary className="cursor-pointer font-semibold text-ink min-h-[32px] flex items-center">Input summary</summary>
            <Dl cols={2} className="mt-2" items={Object.entries(res.inputs).map(([k, v]) => ({ k: human(k), v: String(v) }))} />
          </details>
        </div>
      </div>
    </div>
  );
}
