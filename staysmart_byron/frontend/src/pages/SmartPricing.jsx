import React, { useContext } from "react";
import { CheckCircle2, XCircle } from "lucide-react";
import api from "../lib/api";
import { Ctx } from "../lib/ctx";
import { PageHeader, Section, Card, Loading, useApi, BarCard, Limitation, Notice, Badge, Metric, money, when } from "../components/ui.jsx";
import PredictForm from "../components/PredictForm.jsx";
import Coverage from "../components/Coverage.jsx";

export default function SmartPricing() {
  const { meta, go } = useContext(Ctx);
  const cov = useApi(api.coverage);
  const mk = useApi(() => api.market({}));
  const mod = useApi(() => api.models("price"));
  if (!cov.data) return <Loading error={cov.error} onRetry={cov.reload} />;
  const active = mod.data?.runs.find((r) => r.status === "active");
  const months = cov.data.months.filter((m) => m.represented);
  return (
    <div className="space-y-6">
      <PageHeader title="Smart Pricing" intro="Estimate a nightly price in AUD from listings the model has actually seen. Estimates are limited to months that have real price observations." />

      {/* The December limitation, explained once and clearly, before anyone fills in a form */}
      <Notice tone="warn" title="Which months can be priced?">
        <p>{meta.december_message}</p>
        <div className="mt-2.5 flex flex-wrap gap-1.5" aria-label="Price support by month">
          {months.map((m) => (
            <span key={m.month} className={`inline-flex items-center gap-1 text-xs font-semibold rounded-full px-2.5 py-1 ${m.price_supported ? "bg-emerald-100 text-emerald-800" : "bg-white text-amber-900 border border-amber-300"}`}>
              {m.price_supported ? <CheckCircle2 size={12} aria-hidden="true" /> : <XCircle size={12} aria-hidden="true" />} {m.name} · {m.price_supported ? "supported" : "not supported"}
            </span>
          ))}
        </div>
      </Notice>

      <Section title="Estimate a nightly price" sub="Describe the listing, then run the active price model.">
        <PredictForm task="price" cov={cov.data} />
      </Section>

      <Section title="About the price model" sub="Active pre-trained pricing pipeline.">
        {!mod.data ? <Loading error={mod.error} /> : !active ? (
          <Notice tone="warn" title="No active price model" action={<button className="btn-ghost btn-sm" onClick={() => go("performance")}>Open Model Performance</button>}>Activate a price model in Model Performance before running estimates.</Notice>
        ) : (
          <Card title={`${active.algorithm} v${active.version}`} sub={`Pre-trained artifact · loaded ${when(active.trained_at)}`} right={<Badge tone="green">Active</Badge>}>
            {active.metrics?.mae != null ? (
              <div className="grid sm:grid-cols-3 gap-3">
                <Metric name="MAE" value={money(active.metrics.mae)} help="Typical miss, in dollars per night." />
                <Metric name="RMSE" value={money(active.metrics.rmse)} help="Like MAE but punishes big misses more." />
                <Metric name="R squared" value={active.metrics.r2.toFixed(2)} help="Share of price differences explained. 1 is perfect, 0 is no better than the average." />
              </div>
            ) : (
              <div className="grid sm:grid-cols-3 gap-3">
                <Metric name="Numeric features" value={active.config?.num_cols?.length ?? 23} help="Numeric inputs used by this pipeline." />
                <Metric name="Categorical features" value={active.config?.cat_cols?.length ?? 3} help="Council, property type, and room type." />
                <Metric name="scikit-learn" value={active.config?.sklearn_version || "1.9.1"} help="Pipeline artifact version." />
              </div>
            )}
          </Card>
        )}
      </Section>

      <Section title="Market context" sub="The prices the model learned from.">
        <div className="grid lg:grid-cols-2 gap-4">
          <Card title="Historical price distribution" sub="Records with a price, all supported months">
            {mk.data && !mk.data.empty ? <BarCard data={mk.data.price_histogram} x="range" autoFlip={false} bars={[{ key: "count", name: "Records", color: "#FF5A5F" }]} /> : <Loading error={mk.error} />}
          </Card>
          <Card title="Median price by neighbourhood" sub="AUD">
            {mk.data && !mk.data.empty ? <BarCard data={mk.data.by_neighbourhood} x="neighbourhood" bars={[{ key: "median_price", name: "Median price" }]} layout="vertical" fmt={(v) => money(v)} /> : <Loading error={mk.error} />}
          </Card>
        </div>
      </Section>
      <Coverage cov={cov.data} />
      <Limitation text={meta.limitation} />
    </div>
  );
}
