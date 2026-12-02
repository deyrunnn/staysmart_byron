import React from "react";
import { Card, Table, Badge, Notice, InfoTile, num } from "./ui.jsx";

// Data coverage: which months exist, which have prices, which are usable for prediction.
export default function Coverage({ cov, selected, compact }) {
  const rows = cov.months.filter((m) => m.represented);
  return (
    <Card title="Data coverage" sub="Worked out from the stored dataset, not assumed.">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        <InfoTile label="Months with data" value={cov.represented_months.join(", ") || "None"} />
        <InfoTile label="Months without data" value={`${cov.missing_months.length} of 12`} />
        <InfoTile label="Price records" value={num(cov.price_records)} />
        <InfoTile label="Valid training records" value={num(cov.valid_training_records)} />
      </div>

      {/* Twelve-month strip: the quickest way to see what the data can and cannot support */}
      <div className="grid grid-cols-4 sm:grid-cols-6 lg:grid-cols-12 gap-1.5 mb-1" role="list" aria-label="Coverage by month">
        {cov.months.map((m) => {
          const tone = m.price_supported ? "bg-emerald-100 text-emerald-900 border-emerald-200" : m.represented ? "bg-amber-100 text-amber-900 border-amber-300" : "bg-slate-50 text-slate-500 border-line";
          return (
            <div key={m.month} role="listitem" title={`${m.name}: ${m.price_supported ? "valid price observations" : m.represented ? "records, no usable prices" : "no data"}`}
              className={`rounded-lg border text-center py-1.5 text-xs font-semibold ${tone} ${selected === m.month ? "ring-2 ring-coral" : ""}`}>
              {m.name.slice(0, 3)}
            </div>
          );
        })}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted mb-4">
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-emerald-200" /> Valid prices</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-amber-200" /> Records but no usable prices</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-slate-200" /> No data</span>
      </div>

      <Table
        cols={[
          { label: "Month", render: (m) => <b className={selected === m.month ? "text-coral-ink" : ""}>{m.name}</b> },
          { label: "Records", key: "records", right: true, render: (m) => num(m.records) },
          { label: "Price records", right: true, render: (m) => num(m.valid_price_records) },
          { label: "Missing price", right: true, render: (m) => `${m.price_missing_pct}%` },
          { label: "Price coverage", mobile: "badge", render: (m) => (m.price_supported ? <Badge tone="green">Valid price observations</Badge> : <Badge tone="amber">Not supported</Badge>) },
        ]}
        rows={rows}
      />
      {!compact && (
        <p className="text-xs text-muted mt-3 leading-relaxed">
          A month being in the dataset, having valid prices, and being validated for prediction are three different things.
          A month needs at least {cov.min_price_obs} valid price records to count. {cov.inspection.listings_in_multiple_snapshots.toLocaleString()} of {cov.inspection.unique_listings.toLocaleString()} listings
          appear in more than one monthly snapshot, and a snapshot is not a full booking-price history.
        </p>
      )}
      {cov.months_without_prices.length > 0 && (
        <div className="mt-3"><Notice tone="warn">No price values at all for: {cov.months_without_prices.join(", ")}.</Notice></div>
      )}
    </Card>
  );
}
