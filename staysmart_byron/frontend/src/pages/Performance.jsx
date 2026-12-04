import React, { useContext, useState } from "react";
import { CheckCircle2, XCircle, Tag, CalendarCheck } from "lucide-react";
import api from "../lib/api";
import { Ctx } from "../lib/ctx";
import { PageHeader, Card, Notice, Table, Badge, StatusBadge, Metric, Loading, Empty, Tabs, ConfirmDialog, useApi, useToast, BarCard, Limitation, num, when } from "../components/ui.jsx";

const TASKS = { classification: "Minimum Stay", price: "Nightly Price" };
const TAB_ICON = { classification: CalendarCheck, price: Tag };
const HELP = {
  accuracy: "Out of all test listings, the share predicted correctly.",
  precision: "When the model says Short-Stay-Friendly, how often it is right.",
  recall: "Of the truly Short-Stay-Friendly listings, how many the model found.",
  f1: "One score balancing precision and recall. Higher is better.",
  mae: "Average size of the miss. Lower is better.",
  rmse: "Like MAE but big misses count more. Lower is better.",
  r2: "How much of the variation the model explains. 1 is perfect, 0 is no better than guessing the average.",
};
const BETTER = { accuracy: 1, precision: 1, recall: 1, f1: 1, mae: -1, rmse: -1, r2: 1 };
const fmt = (k, v, task) => (task === "price" && (k === "mae" || k === "rmse") ? `$${v.toFixed(0)}` : k === "mae" || k === "rmse" ? v.toFixed(1) : v.toFixed(3));
const name = (k) => (k === "r2" ? "R squared" : k.toUpperCase());

export default function Performance() {
  const { user, meta } = useContext(Ctx);
  const toast = useToast();
  const [task, setTask] = useState("price");
  const [sel, setSel] = useState(null);
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actErr, setActErr] = useState("");
  const { data, error, reload } = useApi(() => api.models(task), [task]);
  if (!data) return <div className="space-y-5"><PageHeader title="Model Performance" /><Loading error={error} onRetry={reload} /></div>;
  const runs = data.runs;
  const run = runs.find((r) => r.id === sel) || runs.find((r) => r.status === "active") || runs[0];
  const prev = run && runs.find((r) => r.version === run.version - 1);
  const hasMetrics = run && Object.keys(run.metrics || {}).length > 0;
  const hasBaseline = hasMetrics && run.baseline != null;
  const beatsBaseline = hasBaseline && (run.metrics.f1 != null ? run.metrics.f1 > run.baseline.f1 : run.metrics.rmse < run.baseline.rmse);
  const keyMetric = run?.metrics?.f1 != null ? "f1" : "rmse";

  async function activate() {
    setBusy(true);
    setActErr("");
    try {
      await api.activate(run.id);
      toast.success(`${run.algorithm} v${run.version} is now the active model.`);
      setAsk(false);
      reload();
    } catch (e) {
      setActErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader title="Model Performance" intro="Inspect and switch between the pre-trained Northern Rivers models." />
      <Tabs label="Prediction task" value={task} onChange={(t) => { setTask(t); setSel(null); }} className="sm:max-w-md"
        tabs={Object.entries(TASKS).map(([id, label]) => ({ id, label, icon: TAB_ICON[id] }))} />
      {task === "price" && <Limitation text={meta.limitation} />}

      {!run ? <Card><Empty title="No models available for this task">Add model artifacts to backend/models and restart the server.</Empty></Card> : (
        <>
          <Card
            title={`${run.algorithm} v${run.version}`}
            sub={run.n_train != null
              ? `Dataset ${run.dataset_version} · ${num(run.n_train)} training and ${num(run.n_test)} test records · trained ${when(run.trained_at)}`
              : `Pre-trained artifact (${run.config?.model_file || "pipeline"}) · loaded ${when(run.trained_at)}`}
            right={
              <div className="flex items-center gap-2">
                <StatusBadge status={run.status} />
                {user.role === "admin" && run.status !== "active" && (
                  <button type="button" className="btn-primary btn-sm" onClick={() => { setActErr(""); setAsk(true); }}>Activate</button>
                )}
              </div>
            }
          >
            {hasBaseline && (
              <Notice tone={beatsBaseline ? "ok" : "warn"} title={beatsBaseline ? "Beats the baseline" : "Does not beat the baseline"}>
                {beatsBaseline ? "This model does better than a simple baseline, which is the minimum bar for activating it." : "A simple baseline does as well or better. Do not activate this model."}
              </Notice>
            )}

            {hasMetrics ? (
              <>
                <div className="grid grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-4 gap-3 mt-4">
                  {Object.entries(run.metrics).map(([k, v]) => {
                    const b = run.baseline?.[k];
                    const good = b != null && (v - b) * BETTER[k] > 0;
                    return (
                      <Metric key={k} name={name(k)} value={fmt(k, v, task)} tone={good ? "good" : undefined}
                        sub={b != null ? <span className={good ? "text-emerald-700" : "text-amber-800"}>{good ? "Better" : "Not better"} than baseline ({fmt(k, b, task)})</span> : undefined}
                        help={`${HELP[k]}${prev?.metrics ? ` Previous version: ${fmt(k, prev.metrics[k], task)} (${(v - prev.metrics[k]) * BETTER[k] >= 0 ? "better" : "worse"}).` : ""}`} />
                    );
                  })}
                </div>
                {hasBaseline && <p className="text-xs text-muted mt-3">Baseline ({task === "classification" ? "Logistic Regression" : "Linear Regression"}).</p>}
              </>
            ) : (
              <div className="grid grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-4 gap-3">
                <Metric name="Numeric inputs" value={run.config?.num_cols?.length ?? 0} help="Numeric features expected by the pipeline." />
                <Metric name="Categorical inputs" value={run.config?.cat_cols?.length ?? 0} help="Categorical features expected by the pipeline." />
                <Metric name="scikit-learn" value={run.config?.sklearn_version || "1.9.1"} help="scikit-learn version used to export the artifact." />
                {run.config?.threshold != null && (
                  <Metric name="Threshold" value={`${(run.config.threshold * 100).toFixed(0)}%`} help="Probability threshold for Short-Stay-Friendly classification." />
                )}
              </div>
            )}
          </Card>

          <div className="grid lg:grid-cols-2 gap-5">
            {run.comparison?.length > 0 && (
              <Card title="Algorithm comparison" sub={`${name(keyMetric)} on the test set. ${keyMetric === "f1" ? "Higher" : "Lower"} is better.`}>
                <BarCard layout="vertical" x="model" fmt={(v) => fmt(keyMetric, v, task)} bars={[{ key: keyMetric, name: name(keyMetric), color: "#1B4D3E" }]} data={run.comparison} label={`${name(keyMetric)} by algorithm`} />
              </Card>
            )}
            <Card title="Feature importance" sub="Which inputs the model leaned on most" className={run.comparison?.length ? "" : "lg:col-span-2"}>
              {Object.keys(run.importance || {}).length ? (
                <BarCard layout="vertical" x="feature" bars={[{ key: "value", name: "Importance", color: "#0D9488" }]} data={Object.entries(run.importance).map(([feature, value]) => ({ feature, value }))} />
              ) : (
                <p className="text-sm text-muted">Feature importance is not exposed directly by this estimator (HistGradientBoosting).</p>
              )}
            </Card>
          </div>

          {run.checks?.length > 0 && (
            <Card title="Artifact checks">
              <ul className="text-sm space-y-2">
                {run.checks.map((c) => (
                  <li key={c.name} className="flex gap-2.5 items-start">
                    <Badge tone={c.status === "ok" ? "green" : c.status === "warn" ? "amber" : "red"} className="mt-0.5 shrink-0">
                      {c.status === "ok" ? <CheckCircle2 size={12} aria-hidden="true" /> : <XCircle size={12} aria-hidden="true" />}{c.status}
                    </Badge>
                    <span className="min-w-0"><b>{c.name}.</b> <span className="text-muted">{c.detail}</span></span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </>
      )}

      <Card title="Available model variants">
        <Table
          empty="No versions"
          cols={[
            { label: "Version", render: (r) => `v${r.version}` },
            { label: "Algorithm", key: "algorithm" },
            { label: "Artifact", render: (r) => r.config?.model_file || "-" },
            { label: "Features", right: true, render: (r) => (r.config?.num_cols?.length || 0) + (r.config?.cat_cols?.length || 0) },
            { label: "Status", mobile: "badge", render: (r) => <StatusBadge status={r.status} /> },
            { label: "Loaded", render: (r) => when(r.trained_at) },
            { label: "", render: (r) => <button type="button" className="btn-ghost btn-sm" onClick={() => { setSel(r.id); window.scrollTo({ top: 0, behavior: "smooth" }); }}>{r.id === run?.id ? "Shown above" : "Open"}</button> },
          ]}
          rows={runs.map((r) => ({ ...r, _hi: r.id === run?.id }))}
        />
      </Card>

      {ask && run && (
        <ConfirmDialog title="Activate this model?" confirmLabel="Activate model" busy={busy} error={actErr} onCancel={() => setAsk(false)} onConfirm={activate}>
          <p><b className="text-ink">{run.algorithm} v{run.version}</b> will replace the current active model for this task. New predictions will use it straight away.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
