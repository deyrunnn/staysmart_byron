import React, { useState } from "react";
import { Layers, Building2, Percent, Gauge } from "lucide-react";
import api from "../lib/api";
import { PageHeader, Section, Card, Kpi, KpiGrid, Loading, Empty, useApi, BarCard, Table, money, num, pct } from "../components/ui.jsx";
import { Filters, NO_FILTER } from "../components/Filters.jsx";

// Kept so older imports of these names from this module still work.
export { Filters, NO_FILTER };

export default function Market() {
  const [f, setF] = useState(NO_FILTER);
  const { data: m, error, reload } = useApi(() => api.market(f), [JSON.stringify(f)]);
  return (
    <div className="space-y-6">
      <PageHeader title="Market Analytics" intro="Understand how the Northern Rivers Airbnb market differs by area, room type and price. Listings are counted once per listing ID; records are monthly snapshots." />
      <Filters f={f} setF={setF} />
      {!m ? <Loading error={error} onRetry={reload} /> : m.empty ? <Card><Empty title="No records match these filters" action={<button className="btn-ghost" onClick={() => setF(NO_FILTER)}>Clear filters</button>}>Clear a filter to see results.</Empty></Card> : (
        <>
          <KpiGrid>
            <Kpi icon={Building2} tone="forest" label="Listings" value={num(m.listings)} />
            <Kpi icon={Layers} tone="teal" label="Records" value={num(m.records)} />
            <Kpi icon={Percent} tone="coral" label="Largest market" value={m.concentration.top_area} hint={`${pct(m.concentration.top_share_pct)} of records`} />
            <Kpi icon={Gauge} tone="amber" label="Concentration (HHI)" value={num(m.concentration.hhi)} hint="10,000 means one area only" />
          </KpiGrid>

          <Section title="Neighbourhoods" sub="Where the listings are and what they cost.">
            <div className="grid lg:grid-cols-2 gap-4">
              <Card title="Total listings by neighbourhood"><BarCard data={m.by_neighbourhood} x="neighbourhood" bars={[{ key: "listings", name: "Listings" }]} layout="vertical" /></Card>
              <Card title="Average and median nightly price" sub="AUD"><BarCard data={m.by_neighbourhood} x="neighbourhood" bars={[{ key: "avg_price", name: "Average" }, { key: "median_price", name: "Median" }]} fmt={(v) => money(v)} /></Card>
            </div>
            <Card title="Neighbourhood comparison" sub={m.concentration.note} className="mt-4">
              <Table cols={[{ label: "Neighbourhood", key: "neighbourhood" }, { label: "Listings", right: true, render: (r) => num(r.listings) },
                { label: "Share of records", right: true, render: (r) => pct(m.density.find((d) => d.neighbourhood === r.neighbourhood)?.share_pct) },
                { label: "Average price", right: true, render: (r) => money(r.avg_price) }, { label: "Median price", right: true, render: (r) => money(r.median_price) },
                { label: "Avg availability", right: true, render: (r) => `${num(r.avg_availability)} days` }]} rows={m.by_neighbourhood} />
            </Card>
          </Section>

          <Section title="Pricing" sub="How nightly prices are spread across the market.">
            <Card title="Price distribution" sub={`${num(m.priced_records)} records with a price`}><BarCard data={m.price_histogram} x="range" autoFlip={false} bars={[{ key: "count", name: "Records", color: "#FF5A5F" }]} /></Card>
          </Section>

          <Section title="Property mix" sub="The kinds of places on the market.">
            <div className="grid lg:grid-cols-2 gap-4">
              <Card title="Listings by room type"><BarCard data={m.by_room_type} x="room_type" bars={[{ key: "listings", name: "Listings", color: "#0D9488" }]} /></Card>
              <Card title="Listings by property type"><BarCard data={m.by_property_type} x="property_type" bars={[{ key: "listings", name: "Listings", color: "#D97706" }]} /></Card>
            </div>
          </Section>
        </>
      )}
    </div>
  );
}
