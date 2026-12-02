import React, { useMemo, useState } from "react";
import { Tag, CalendarCheck, Sun, History as HistoryIcon, Download } from "lucide-react";
import api from "../lib/api";
import { PageHeader, Card, Table, Dialog, Dl, Notice, Select, Field, FilterBar, SearchInput, Loading, Empty, StatusBadge, Badge, useApi, money, pct, when, num } from "../components/ui.jsx";

const TASKS = { classification: "Minimum Stay", price: "Nightly Price", demand: "Seasonal Demand" };
const human = (k) => k.replaceAll("_", " ");
const summary = (r) => r.status !== "ok" ? "Blocked" : r.task === "price" ? money(r.result.price_aud) : r.task === "classification" ? r.result.label : pct(r.result.demand_estimate_pct);
const inputText = (r) => `${r.inputs.neighbourhood}, ${r.inputs.accommodates} guests${r.inputs.snapshot && r.task !== "classification" ? `, ${r.inputs.snapshot}` : ""}`;

export default function History() {
  const [task, setTask] = useState("");
  const [status, setStatus] = useState("");
  const [q, setQ] = useState("");
  const [view, setView] = useState(null);
  const { data, error, reload } = useApi(() => api.predictions(task), [task]);
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (data || []).filter((r) => (!status || r.status === status) && (!s || [TASKS[r.task], inputText(r), summary(r), r.algorithm, JSON.stringify(r.inputs), String(r.id)].join(" ").toLowerCase().includes(s)));
  }, [data, q, status]);
  const active = (task ? 1 : 0) + (status ? 1 : 0) + (q ? 1 : 0);
  const clear = () => { setTask(""); setStatus(""); setQ(""); };

  return (
    <div className="space-y-5">
      <PageHeader title="Prediction History" intro="Every prediction request, including the ones that were blocked because the data does not support them." />
      <FilterBar activeCount={active} onClear={clear} cols="sm:grid-cols-2" search={<SearchInput value={q} onChange={setQ} placeholder="Search area, result, model or ID" />}>
        <Field label="Prediction type"><Select value={task} onChange={setTask} placeholder="All types" options={Object.entries(TASKS).map(([value, label]) => ({ value, label }))} /></Field>
        <Field label="Status"><Select value={status} onChange={setStatus} placeholder="All statuses" options={[{ value: "ok", label: "Completed" }, { value: "blocked", label: "Blocked" }]} /></Field>
      </FilterBar>
      <Card title={data ? `${num(rows.length)} ${rows.length === 1 ? "prediction" : "predictions"}${active ? " match" : ""}` : "Predictions"}>
        {!data ? <Loading error={error} onRetry={reload} /> : rows.length === 0 ? (
          <Empty icon={HistoryIcon} title={active ? "No predictions match" : "No predictions yet"} action={active ? <button type="button" className="btn-ghost" onClick={clear}>Clear filters</button> : null}>
            {active ? "Try a different search or clear a filter." : "Run a prediction from Smart Pricing, Minimum Stay Analysis or Seasonal Occupancy and it will appear here."}</Empty>
        ) : (
          <Table cols={[{ label: "Type", mobile: "title", render: (r) => TASKS[r.task] }, { label: "Status", mobile: "badge", render: (r) => <StatusBadge status={r.status} /> },
            { label: "Date", render: (r) => when(r.created_at) }, { label: "Input", wrap: true, render: inputText }, { label: "Result", render: (r) => <b>{summary(r)}</b> },
            { label: "Model", render: (r) => (r.algorithm ? `${r.algorithm} v${r.model_version}` : "-") },
            { label: "", render: (r) => <button type="button" className="btn-ghost btn-sm" onClick={() => setView(r)} aria-label={`Details of prediction ${r.id}`}>Details</button> }]} rows={rows} />
        )}
      </Card>

      {view && (
        <Dialog size="md" title={`Prediction ${view.id}`} subtitle={`${TASKS[view.task]} · ${when(view.created_at)}`} onClose={() => setView(null)}
          footer={<button type="button" className="btn-ghost" onClick={() => setView(null)}>Close</button>}>
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2"><StatusBadge status={view.status} />{view.algorithm && <Badge tone="teal">{view.algorithm} v{view.model_version}</Badge>}</div>
            {view.status === "ok" && <div className="rounded-xl bg-forest-900 text-white p-4"><div className="text-xs uppercase font-semibold tracking-wide text-white/75">Result</div><div className="text-3xl font-bold mt-1 break-words">{summary(view)}</div></div>}
            {view.status !== "ok" && view.result.message && <Notice tone="warn" title="Blocked">{view.result.message}</Notice>}
            <div><h3 className="text-sm font-semibold mb-2">Inputs</h3><Dl items={Object.entries(view.inputs).map(([k, v]) => ({ k: human(k), v: String(v) }))} /></div>
            <div><h3 className="text-sm font-semibold mb-2">Result details</h3><Dl items={Object.entries(view.result).filter(([k]) => !["warnings", "message"].includes(k)).map(([k, v]) => ({ k: human(k), v: String(v), wide: String(v).length > 60 }))} /></div>
            {view.result.warnings?.length > 0 && <Notice tone="warn" title="Warnings">{view.result.warnings.join(" ")}</Notice>}
          </div>
        </Dialog>
      )}
    </div>
  );
}
