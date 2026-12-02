import React, { useContext, useState } from "react";
import { PlusSquare, Upload, Tag, Home, Banknote, CalendarCheck, CalendarDays, Database, Cpu, CalendarOff, TrendingUp, MapPin, ArrowRight, CheckCircle2, XCircle } from "lucide-react";
import api from "../lib/api";
import { Ctx } from "../lib/ctx";
import Coverage from "../components/Coverage.jsx";
import { PageHeader, Card, Section, Kpi, KpiGrid, Loading, useApi, BarCard, PieCard, LineCard, Table, Badge, StatusBadge, Notice, Tabs, TabPanel, Disclosure, ProgressBar, InfoTile, money, num, pct, when, whenDate } from "../components/ui.jsx";

const TASKS = [["price", "Nightly price"], ["classification", "Minimum stay"], ["demand", "Seasonal demand"]];
const keyMetric = (r) => (!r ? null : r.metrics.f1 != null ? `F1 ${r.metrics.f1.toFixed(2)}` : `R² ${r.metrics.r2.toFixed(2)}`);

export default function Overview() {
  const { user, go, meta } = useContext(Ctx);
  const { data: o, error, reload } = useApi(api.overview);
  const models = useApi(() => api.models());
  const [tab, setTab] = useState("listings");
  if (!o) return <Loading error={error} onRetry={reload} />;
  const { kpis: k, dataset: d, activities: a, coverage: cov } = o;
  const hour = new Date().getHours();
  const runs = models.data?.runs || [];
  const stateOf = (t) => { const r = runs.filter((x) => x.task === t); return r.find((x) => x.status === "active") || r.find((x) => x.status === "candidate") || null; };
  const activeCount = TASKS.filter(([t]) => stateOf(t)?.status === "active").length;
  const priceCov = cov.total_records ? (cov.price_records / cov.total_records) * 100 : 0;

  // Insights are worked out from the same neighbourhood figures the charts use.
  const nb = o.by_neighbourhood || [];
  const biggest = [...nb].sort((x, y) => y.listings - x.listings)[0];
  const priciest = [...nb].filter((x) => x.median_price != null).sort((x, y) => y.median_price - x.median_price)[0];
  const cheapest = [...nb].filter((x) => x.median_price != null).sort((x, y) => x.median_price - y.median_price)[0];

  return (
    <div className="space-y-6">
      <PageHeader title={`${hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening"}, ${user.name}`} eyebrow="Workspace"
        intro="A summary of the Northern Rivers Airbnb dataset and the models built from it. Every number on this page is calculated from the stored data.">
        <button className="btn-primary" onClick={() => go("entry")}><PlusSquare size={16} aria-hidden="true" /> Add listing</button>
        <button className="btn-ghost" onClick={() => go("import")}><Upload size={16} aria-hidden="true" /> Import CSV</button>
        <button className="btn-ghost" onClick={() => go("pricing")}><Tag size={16} aria-hidden="true" /> Price a listing</button>
      </PageHeader>

      {/* Health: can I trust the data, can I trust the models, what can't the data do */}
      <Section title="Platform health" sub="Dataset quality, model readiness and known limits at a glance.">
        <div className="grid lg:grid-cols-3 gap-4">
          <Card title="Dataset health" right={<Badge tone="forest">{d.version} · rev {d.revision}</Badge>}>
            <div className="space-y-4">
              <div>
                <div className="flex justify-between text-sm mb-1.5"><span className="text-muted">Price coverage</span><b className="tnum">{pct(priceCov)}</b></div>
                <ProgressBar value={priceCov} label="Share of records with a price" />
                <p className="text-xs text-muted mt-1.5">{num(cov.price_records)} of {num(cov.total_records)} records have a nightly price.</p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <InfoTile label="Months with data" value={`${cov.represented_months.length} of 12`} />
                <InfoTile label="Months with prices" value={`${cov.price_supported_months.length} of 12`} />
              </div>
              <div className="text-xs text-muted space-y-0.5">
                <div>Last data update: <span className="text-ink font-medium">{when(d.last_update)}</span></div>
                <div>Last import: <span className="text-ink font-medium">{d.last_import ? when(d.last_import) : "none yet"}</span></div>
              </div>
            </div>
          </Card>

          <Card title="Model readiness" right={<Badge tone={activeCount === 3 ? "green" : "amber"}>{activeCount} of 3 active</Badge>}>
            <ul className="divide-y divide-line -my-1">
              {TASKS.map(([t, label]) => {
                const r = stateOf(t);
                return (
                  <li key={t} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-ink">{label}</div>
                      <div className="text-xs text-muted truncate">{r ? `${r.algorithm} v${r.version} · ${keyMetric(r)}` : "Not trained yet"}</div>
                    </div>
                    {r ? <StatusBadge status={r.status} /> : <Badge>none</Badge>}
                  </li>
                );
              })}
            </ul>
            <button className="btn-ghost btn-sm mt-4" onClick={() => go(activeCount === 3 ? "performance" : "training")}>{activeCount === 3 ? "Review performance" : "Train and activate models"} <ArrowRight size={14} aria-hidden="true" /></button>
          </Card>

          <Card title="Known data limit" right={<Badge tone="amber">December</Badge>}>
            <div className="flex gap-3">
              <span className="h-9 w-9 shrink-0 rounded-lg bg-amber-100 text-amber-800 inline-flex items-center justify-center"><CalendarOff size={18} aria-hidden="true" /></span>
              <p className="text-sm text-muted leading-relaxed">{meta.limitation}</p>
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5" aria-label="Price support by month">
              {cov.months.filter((m) => m.represented).map((m) => (
                <span key={m.month} className={`inline-flex items-center gap-1 text-xs font-semibold rounded-full px-2.5 py-1 ${m.price_supported ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-900"}`}>
                  {m.price_supported ? <CheckCircle2 size={12} aria-hidden="true" /> : <XCircle size={12} aria-hidden="true" />}{m.name.slice(0, 3)}
                </span>
              ))}
            </div>
          </Card>
        </div>
      </Section>

      <KpiGrid>
        <Kpi icon={Home} tone="forest" label="Total listings" value={num(k.total_listings)} hint={`${num(k.total_records)} monthly records`} />
        <Kpi icon={Banknote} tone="coral" label="Median nightly price" value={money(k.median_price)} hint="AUD, records with a price" />
        <Kpi icon={CalendarCheck} tone="teal" label="Short-stay-friendly" value={num(k.short_stay)} hint={`${pct(k.short_stay_pct)} of records`} />
        <Kpi icon={CalendarDays} tone="amber" label="Average availability" value={`${num(k.avg_availability, 0)} days`} hint="out of 365" />
      </KpiGrid>

      <Section title="Market insights" sub="What the neighbourhood figures say right now.">
        <div className="grid sm:grid-cols-3 gap-3 mb-4">
          {biggest && <Insight icon={MapPin} label="Largest market" title={biggest.neighbourhood} text={`${num(biggest.listings)} listings, the most of any area.`} />}
          {priciest && <Insight icon={TrendingUp} label="Highest median price" title={priciest.neighbourhood} text={`${money(priciest.median_price)} per night.`} />}
          {cheapest && <Insight icon={Banknote} label="Most affordable" title={cheapest.neighbourhood} text={`${money(cheapest.median_price)} median per night.`} />}
        </div>
        <div className="grid lg:grid-cols-2 gap-4">
          <Card title="Listings by neighbourhood"><BarCard data={o.by_neighbourhood} x="neighbourhood" bars={[{ key: "listings", name: "Listings" }]} layout="vertical" label="Listings by neighbourhood" /></Card>
          <Card title="Median nightly price by neighbourhood" sub="AUD"><BarCard data={o.by_neighbourhood} x="neighbourhood" bars={[{ key: "median_price", name: "Median price", color: "#FF5A5F" }]} layout="vertical" fmt={(v) => money(v)} label="Median price by neighbourhood" /></Card>
          <Card title="Minimum stay classification" sub="Short-Stay-Friendly means 2 nights or fewer."><PieCard data={o.stay_split} label="Minimum stay split" /></Card>
          <Card title="Availability and demand estimate" sub="Availability is not occupancy. Demand is an availability-derived estimate.">
            <LineCard data={o.availability_trend} x="month" label="Availability and demand estimate by month"
              lines={[{ key: "avg_availability", name: "Avg availability (days)" }, { key: "demand_proxy_pct", name: "Demand estimate (%)", color: "#FF5A5F", axis: "right" }]} />
          </Card>
          <Card title="Room type distribution" className="lg:col-span-2"><BarCard data={o.by_room_type} x="room_type" bars={[{ key: "records", name: "Records", color: "#0D9488" }]} height={220} /></Card>
        </div>
      </Section>

      <Section title="Recent activity">
        <Card>
          <Tabs label="Recent activity" value={tab} onChange={setTab} className="mb-4"
            tabs={[{ id: "listings", label: "Listings" }, { id: "imports", label: "Imports" }, { id: "predictions", label: "Predictions" }, { id: "training", label: "Training" }]} />
          {tab === "listings" && <TabPanel id="listings"><Table empty="No manual or imported listings yet" cols={[{ label: "Listing", key: "listing_id", render: (r) => <span className="font-mono text-xs break-all">{r.listing_id}</span> }, { label: "Area", key: "neighbourhood" }, { label: "Source", key: "source" }, { label: "Added", render: (r) => when(r.created_at) }]} rows={a.listings} /></TabPanel>}
          {tab === "imports" && <TabPanel id="imports"><Table empty="No imports yet" cols={[{ label: "File", key: "filename" }, { label: "Accepted", right: true, key: "accepted" }, { label: "Rejected", right: true, key: "rejected" }, { label: "When", render: (r) => when(r.created_at) }]} rows={a.imports} /></TabPanel>}
          {tab === "predictions" && <TabPanel id="predictions"><Table empty="No predictions yet" cols={[{ label: "Task", key: "task" }, { label: "Status", mobile: "badge", render: (r) => <StatusBadge status={r.status} /> }, { label: "When", render: (r) => when(r.created_at) }]} rows={a.predictions} /></TabPanel>}
          {tab === "training" && <TabPanel id="training"><Table empty="No models trained yet" cols={[{ label: "Task", key: "task" }, { label: "Model", render: (r) => `${r.algorithm} v${r.version}` }, { label: "Status", mobile: "badge", render: (r) => <StatusBadge status={r.status} /> }, { label: "When", render: (r) => when(r.trained_at) }]} rows={a.training} /></TabPanel>}
        </Card>
      </Section>

      <Disclosure title="Data coverage details" sub="Records, prices and prediction support for each observation month."><Coverage cov={cov} compact /></Disclosure>
      <Notice tone="info" title="Methodology note">{meta.limitation}</Notice>
    </div>
  );
}

const Insight = ({ icon: Icon, label, title, text }) => (
  <div className="card p-4 flex gap-3 min-w-0">
    <span className="h-10 w-10 shrink-0 rounded-xl bg-forest-50 text-forest-700 inline-flex items-center justify-center"><Icon size={18} aria-hidden="true" /></span>
    <div className="min-w-0"><div className="text-[11px] font-semibold uppercase tracking-wide text-muted">{label}</div><div className="font-semibold text-ink break-words">{title}</div><div className="text-xs text-muted mt-0.5">{text}</div></div>
  </div>
);
