import React, { useState } from "react";
import { BarChart3, Sparkles, CalendarCheck, CalendarClock, ListChecks } from "lucide-react";
import api from "../lib/api";
import { PageHeader, Card, Kpi, KpiGrid, Loading, Empty, useApi, BarCard, PieCard, Table, Notice, Tabs, TabPanel, Badge, num, pct } from "../components/ui.jsx";
import { Filters, NO_FILTER } from "../components/Filters.jsx";
import PredictForm from "../components/PredictForm.jsx";

const STAY = [{ key: "Short-Stay-Friendly", color: "#1B4D3E" }, { key: "Restrictive", color: "#FF5A5F" }];

export default function MinStay() {
  const [tab, setTab] = useState("analysis");
  const [f, setF] = useState(NO_FILTER);
  const { data: m, error, reload } = useApi(() => api.minStay(f), [JSON.stringify(f)]);
  return (
    <div className="space-y-5">
      <PageHeader title="Minimum Stay Analysis" intro="How many listings ask for a short minimum stay, and where? Analysis counts real records; prediction asks the model about a listing you describe." />
      <Tabs label="Minimum stay views" value={tab} onChange={setTab} className="sm:max-w-xl"
        tabs={[{ id: "analysis", label: "Analysis", icon: BarChart3, badge: <Badge tone="forest">From dataset</Badge> }, { id: "predict", label: "Prediction", icon: Sparkles, badge: <Badge tone="coral">Model</Badge> }]} />

      <TabPanel id="analysis" active={tab === "analysis"}>
        <Notice tone="info" title="How the classification works">
          Minimum nights of 2 or fewer means Short-Stay-Friendly (guests can book a weekend or a couple of nights). Minimum nights of 3 or more means Restrictive.
          The prediction model never sees minimum nights as an input, because that would give away the answer.
        </Notice>
        <Filters f={f} setF={setF} month={false} />
        {!m ? <Loading error={error} onRetry={reload} /> : m.empty ? <Card><Empty title="No records match" action={<button className="btn-ghost" onClick={() => setF(NO_FILTER)}>Clear filters</button>}>Clear a filter to continue.</Empty></Card> : (
          <>
            <KpiGrid cols={3}>
              <Kpi icon={CalendarCheck} tone="green" label="Short-Stay-Friendly" value={num(m.short)} hint={pct(m.short_pct)} />
              <Kpi icon={CalendarClock} tone="red" label="Restrictive" value={num(m.restrictive)} hint={pct(m.restrictive_pct)} />
              <Kpi icon={ListChecks} tone="slate" label="Records analysed" value={num(m.total)} className="min-[360px]:col-span-2 lg:col-span-1" />
            </KpiGrid>
            <div className="grid lg:grid-cols-2 gap-4">
              <Card title="Percentage distribution"><PieCard data={[{ name: "Short-Stay-Friendly", value: m.short }, { name: "Restrictive", value: m.restrictive }]} /></Card>
              <Card title="Minimum-night distribution" sub="Nights above 8 are grouped as 8+"><BarCard data={m.distribution} x="nights" autoFlip={false} bars={[{ key: "count", name: "Records", color: "#0D9488" }]} /></Card>
              <Card title="By neighbourhood"><BarCard data={m.by_neighbourhood} x="neighbourhood" layout="vertical" stacked bars={STAY} /></Card>
              <Card title="By room type"><BarCard data={m.by_room_type} x="room_type" stacked bars={STAY} /></Card>
            </div>
            <Card title="Comparison table">
              <Table cols={[{ label: "Neighbourhood", key: "neighbourhood" }, { label: "Short-stay", right: true, render: (r) => num(r["Short-Stay-Friendly"]) }, { label: "Restrictive", right: true, render: (r) => num(r.Restrictive) }, { label: "Short-stay share", right: true, render: (r) => pct(r.short_pct) }]} rows={m.by_neighbourhood} />
            </Card>
          </>
        )}
      </TabPanel>

      <TabPanel id="predict" active={tab === "predict"}>
        <Notice tone="info" title="This is a model prediction">The result below is not counted from the dataset. It is the active classification model's best guess for the listing you describe, with a confidence level.</Notice>
        <PredictForm task="classification" />
      </TabPanel>
    </div>
  );
}
