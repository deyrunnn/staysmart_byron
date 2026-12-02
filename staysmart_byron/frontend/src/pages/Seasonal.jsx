import React, { useContext, useState } from "react";
import { BarChart3, Sparkles, CalendarDays, Activity, CalendarRange } from "lucide-react";
import api from "../lib/api";
import { Ctx } from "../lib/ctx";
import { PageHeader, Card, Kpi, KpiGrid, Loading, Empty, useApi, BarCard, LineCard, Table, Notice, Limitation, Tabs, TabPanel, Badge, num, pct } from "../components/ui.jsx";
import { Filters, NO_FILTER } from "../components/Filters.jsx";
import PredictForm from "../components/PredictForm.jsx";

const DEFS = [
  { term: "Availability", def: "Days a listing is open for booking in the next 365.", tag: <Badge tone="forest">In the dataset</Badge> },
  { term: "Demand estimate", def: "(365 − availability) ÷ 365. A proxy, not a booking count.", tag: <Badge tone="amber">Estimate</Badge> },
  { term: "Actual occupancy", def: "Nights guests really stayed. The data does not record this.", tag: <Badge tone="red">Not available</Badge> },
];

export default function Seasonal() {
  const { meta } = useContext(Ctx);
  const [tab, setTab] = useState("analysis");
  const [f, setF] = useState(NO_FILTER);
  const { data: s, error, reload } = useApi(() => api.seasonal(f), [JSON.stringify(f)]);
  return (
    <div className="space-y-5">
      <PageHeader title="Seasonal Occupancy" intro="Availability patterns across the monthly snapshots in the dataset, and a model-based demand estimate." />

      <div className="card p-4 sm:p-5">
        <h2 className="font-semibold text-ink">Availability is not occupancy</h2>
        <p className="text-sm text-muted mt-0.5">Everything on this page is derived from availability. Nothing here is a confirmed reservation.</p>
        <dl className="grid sm:grid-cols-3 gap-3 mt-3">
          {DEFS.map((d) => (
            <div key={d.term} className="rounded-xl border border-line bg-canvas p-3">
              <dt className="flex items-center justify-between gap-2 font-semibold text-sm text-ink">{d.term}{d.tag}</dt>
              <dd className="text-xs text-muted mt-1.5 leading-relaxed">{d.def}</dd>
            </div>
          ))}
        </dl>
      </div>

      <Tabs label="Seasonal views" value={tab} onChange={setTab} className="sm:max-w-xl"
        tabs={[{ id: "analysis", label: "Availability analysis", icon: BarChart3, badge: <Badge tone="forest">From dataset</Badge> }, { id: "predict", label: "Demand estimate", icon: Sparkles, badge: <Badge tone="coral">Model</Badge> }]} />

      <TabPanel id="analysis" active={tab === "analysis"}>
        <Filters f={f} setF={setF} month={false} />
        {!s ? <Loading error={error} onRetry={reload} /> : s.empty ? <Card><Empty title="No availability records match" action={<button className="btn-ghost" onClick={() => setF(NO_FILTER)}>Clear filters</button>}>Clear a filter to continue.</Empty></Card> : (
          <>
            <p className="text-sm text-muted">Observation months included: <b className="text-ink">{s.months_included.join(", ")}</b> ({num(s.records)} records)</p>
            <KpiGrid cols={3}>
              <Kpi icon={CalendarDays} tone="forest" label="Average availability" value={`${num(s.avg_availability)} days`} hint="Measured in the data" />
              <Kpi icon={Activity} tone="amber" label="Demand estimate" value={pct(s.demand_proxy_pct)} hint="(365 − availability) / 365, an estimate" />
              <Kpi icon={CalendarRange} tone="slate" label="Months compared" value={s.months_included.length} className="min-[360px]:col-span-2 lg:col-span-1" />
            </KpiGrid>
            <div className="grid lg:grid-cols-2 gap-4">
              <Card title="Monthly availability trend" sub="Only months present in the data">
                <LineCard data={s.monthly} x="month" label="Monthly availability and demand estimate"
                  lines={[{ key: "avg_availability", name: "Avg availability (days)" }, { key: "demand_proxy_pct", name: "Demand estimate (%)", color: "#FF5A5F", axis: "right" }]} />
              </Card>
              <Card title="Availability distribution" sub="Records by days available"><BarCard data={s.distribution} x="range" autoFlip={false} bars={[{ key: "count", name: "Records", color: "#0D9488" }]} /></Card>
              <Card title="Availability by neighbourhood and month" className="lg:col-span-2">
                <BarCard data={s.by_neighbourhood} x="neighbourhood" bars={s.neighbourhood_months.map((m) => ({ key: m, name: m }))} height={300} />
              </Card>
            </div>
            <Card title="Seasonal comparison" sub={s.season_comparison_ok ? "Seasons that have data" : "Only one season has data, so no comparison is shown."}>
              <Table cols={[{ label: "Season", key: "season" }, { label: "Avg availability", right: true, render: (r) => `${num(r.avg_availability, 1)} days` }, { label: "Demand estimate", right: true, render: (r) => pct(r.demand_proxy_pct) }]} rows={s.seasons} />
            </Card>
          </>
        )}
      </TabPanel>

      <TabPanel id="predict" active={tab === "predict"}>
        <Notice tone="info" title="This is a model prediction of an estimate">The model predicts a listing's availability, and the demand estimate follows from it. It is not a forecast of confirmed bookings.</Notice>
        <PredictForm task="demand" />
      </TabPanel>
      <Limitation text={`Demand here is an availability proxy. ${meta.limitation}`} />
    </div>
  );
}
