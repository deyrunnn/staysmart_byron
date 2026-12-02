import React, { useContext, useEffect, useRef, useState } from "react";
import { Play, CheckCircle2, AlertTriangle, XCircle, Tag, CalendarCheck, Sun } from "lucide-react";
import api from "../lib/api";
import { Ctx } from "../lib/ctx";
import { PageHeader, Card, Notice, Select, Field, Table, StatusBadge, Badge, Loading, ProgressBar, Spinner, ActionBar, useApi, useToast, num, when } from "../components/ui.jsx";

const ICON = { ok: <CheckCircle2 size={16} className="text-emerald-600" aria-label="Passed" />, warn: <AlertTriangle size={16} className="text-amber-600" aria-label="Warning" />, fail: <XCircle size={16} className="text-red-600" aria-label="Failed" /> };
const ALGOS = {
  classification: ["Logistic Regression", "Decision Tree", "Random Forest"],
  price: ["Linear Regression", "Decision Tree Regressor", "Random Forest Regressor"],
  demand: ["Linear Regression", "Decision Tree Regressor", "Random Forest Regressor", "Gradient Boosting"],
};
const TASKS = {
  price: { title: "Nightly Price Regression", target: "Nightly price in AUD", icon: Tag },
  classification: { title: "Minimum Stay Classification", target: "Short stay: minimum nights of 2 or fewer", icon: CalendarCheck },
  demand: { title: "Seasonal Demand Regression", target: "Availability, shown as a demand estimate", icon: Sun },
};

// One numbered stage of the guided workflow.
const Step = ({ n, title, sub, children }) => (
  <section className="card p-4 sm:p-5" aria-labelledby={`step-${n}`}>
    <div className="flex items-start gap-3 mb-4">
      <span className="h-8 w-8 shrink-0 rounded-full bg-forest-800 text-white text-sm font-bold inline-flex items-center justify-center" aria-hidden="true">{n}</span>
      <div className="min-w-0"><h2 id={`step-${n}`} className="font-semibold text-ink leading-8">{title}</h2>{sub && <p className="text-sm text-muted -mt-0.5">{sub}</p>}</div>
    </div>
    {children}
  </section>
);

export default function Training() {
  const { user, go } = useContext(Ctx);
  const toast = useToast();
  const [task, setTask] = useState("price");
  const [version, setVersion] = useState("");
  const [algos, setAlgos] = useState(ALGOS.price);
  const [test, setTest] = useState(0.2);
  const [seed, setSeed] = useState(42);
  const [val, setVal] = useState(null);
  const [err, setErr] = useState("");
  const [job, setJob] = useState(null);
  const timer = useRef();
  const versions = useApi(api.versions);
  const hist = useApi(() => api.models());
  const isAdmin = user.role === "admin";

  const poll = () => {
    clearInterval(timer.current);
    timer.current = setInterval(async () => {
      try {
        const s = await api.trainingStatus();
        setJob(s);
        if (!s.running) { clearInterval(timer.current); hist.reload(); if (!s.error && s.run_ids?.length) toast.success("Training finished. The new model is a candidate."); }
      } catch { clearInterval(timer.current); }
    }, 1200);
  };
  useEffect(() => {
    if (!isAdmin) return;
    setVal(null); setErr("");
    api.trainingValidate(task, version || undefined).then(setVal).catch((e) => setErr(e.message));
  }, [task, version, isAdmin]);
  // If a run is already in progress (page reloaded, or started elsewhere), pick up its progress.
  useEffect(() => { if (isAdmin) api.trainingStatus().then((s) => { if (s.running) { setJob(s); poll(); } }).catch(() => {}); return () => clearInterval(timer.current); }, []); // eslint-disable-line

  if (!isAdmin) return <div className="space-y-5"><PageHeader title="Model Training" /><Notice tone="warn" title="Administrators only">Only administrator accounts can train models. You can still review results in Model Performance.</Notice></div>;

  const pickTask = (t) => { setTask(t); setAlgos(ALGOS[t]); };
  const toggle = (a) => setAlgos(algos.includes(a) ? algos.filter((x) => x !== a) : [...algos, a]);
  async function start() {
    setErr("");
    try {
      await api.trainingStart({ task, version_id: version ? Number(version) : null, algorithms: algos, test_size: Number(test), seed: Number(seed) });
      setJob({ running: true, messages: ["Starting training"], run_ids: [] });
      poll();
    } catch (e) { setErr(e.message); }
  }
  const checks = val?.checks || [];
  const fails = checks.filter((c) => c.status === "fail").length, warns = checks.filter((c) => c.status === "warn").length;
  const running = !!job?.running;
  const testBad = !(Number(test) >= 0.1 && Number(test) <= 0.4);
  const canStart = val?.can_train && !running && algos.length > 0 && !testBad;

  return (
    <div className="space-y-5 max-w-4xl">
      <PageHeader title="Model Training" intro="Follow the four steps. A finished training run is only a candidate: it is never switched on automatically, so you can review it first." />

      <Step n={1} title="Choose what to predict">
        <div role="radiogroup" aria-label="Prediction task" className="grid sm:grid-cols-3 gap-3">
          {Object.entries(TASKS).map(([k, t]) => (
            <button key={k} type="button" role="radio" aria-checked={task === k} onClick={() => pickTask(k)} disabled={running}
              className={`text-left rounded-xl border p-3.5 transition-colors min-h-[44px] ${task === k ? "border-coral bg-blush ring-2 ring-coral/25" : "border-line bg-white hover:border-slate-300"} disabled:opacity-60`}>
              <span className="flex items-center gap-2 font-semibold text-ink"><t.icon size={16} className={task === k ? "text-coral-ink" : "text-forest-700"} aria-hidden="true" />{t.title}</span>
              <span className="block text-xs text-muted mt-1.5">Target: {t.target}</span>
            </button>
          ))}
        </div>
      </Step>

      <Step n={2} title="Check the data" sub={val ? `${val.title}: ${num(val.records)} usable records, target ${val.target}` : "Checking the stored data"}>
        {!val ? <Loading error={err} label="Running checks" /> : (
          <>
            <div className="flex flex-wrap gap-2 mb-3">
              <Badge tone="green">{checks.length - fails - warns} passed</Badge>{warns > 0 && <Badge tone="amber">{warns} warning{warns > 1 ? "s" : ""}</Badge>}{fails > 0 && <Badge tone="red">{fails} failed</Badge>}
            </div>
            <ul className="space-y-2.5 text-sm">{checks.map((c) => <li key={c.name} className="flex gap-2.5"><span className="mt-0.5 shrink-0">{ICON[c.status]}</span><div className="min-w-0"><b>{c.name}.</b> <span className="text-muted">{c.detail}</span></div></li>)}</ul>
            {!val.can_train && <div className="mt-3"><Notice tone="error" title="This dataset cannot support this model">Fix the failed checks above before training.</Notice></div>}
          </>
        )}
      </Step>

      <Step n={3} title="Configure the run">
        <div className="space-y-4">
          <Field label="Dataset version"><Select value={version} onChange={setVersion} disabled={running} placeholder="Current (latest)" options={(versions.data || []).map((v) => ({ value: v.id, label: `${v.label}: ${num(v.cumulative_records)} records` }))} /></Field>
          <Field as="div" label="Models to compare" hint="A baseline model is always added so the results can be judged fairly.">
            <div className="flex flex-wrap gap-2">
              {ALGOS[task].map((a) => (
                <label key={a} className={`inline-flex items-center gap-2 rounded-xl border px-3 min-h-[44px] sm:min-h-[40px] text-sm cursor-pointer ${algos.includes(a) ? "border-forest-800 bg-forest-50 font-semibold" : "border-line bg-white"}`}>
                  <input type="checkbox" className="h-4 w-4 accent-forest-800" checked={algos.includes(a)} disabled={running} onChange={() => toggle(a)} /> {a}
                </label>
              ))}
            </div>
          </Field>
          <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-3.5">
            <Field label="Test share" hint="Between 0.10 and 0.40" error={testBad ? "Enter 0.10 to 0.40" : undefined}><input className="input" type="number" inputMode="decimal" min="0.1" max="0.4" step="0.05" value={test} disabled={running} onChange={(e) => setTest(e.target.value)} /></Field>
            <Field label="Random seed" hint="Same seed gives the same split"><input className="input" type="number" inputMode="numeric" value={seed} disabled={running} onChange={(e) => setSeed(e.target.value)} /></Field>
          </div>
          <p className="text-xs text-muted">Listings are split by listing ID, so the same listing never appears in both the training and test sets.</p>
        </div>
      </Step>

      <Step n={4} title="Train" sub={`${TASKS[task].title} · ${algos.length} model${algos.length === 1 ? "" : "s"} + baseline · ${Math.round(Number(test) * 100) || 0}% held out for testing`}>
        {err && val && <div className="mb-3"><Notice tone="error">{err}</Notice></div>}
        <ActionBar className="sm:!justify-start">
          <button type="button" className="btn-primary" disabled={!canStart} onClick={start}>{running ? <Spinner /> : <Play size={16} aria-hidden="true" />} {running ? "Training in progress" : "Start training"}</button>
        </ActionBar>
        {!canStart && !running && <p className="text-xs text-muted mt-2">{!val?.can_train ? "Training is unavailable until the data checks pass." : !algos.length ? "Choose at least one model." : testBad ? "Fix the test share." : ""}</p>}
        {job && (
          <div className="mt-5 border-t border-line pt-4" aria-live="polite">
            <div className="font-semibold text-sm mb-2">Progress</div>
            {running && <div className="mb-3"><ProgressBar indeterminate label="Training progress" /></div>}
            <ul className="text-sm space-y-1">{job.messages.map((m, i) => <li key={i} className="text-muted flex gap-2"><CheckCircle2 size={14} className="mt-1 shrink-0 text-emerald-600" aria-hidden="true" />{m}</li>)}</ul>
            {job.error && <div className="mt-3"><Notice tone="error">{job.error}</Notice></div>}
            {!job.running && !job.error && job.run_ids.length > 0 && <div className="mt-3"><Notice tone="ok" title="Training finished" action={<button type="button" className="btn-ghost btn-sm" onClick={() => go("performance")}>Review in Model Performance</button>}>The new model is a candidate. Compare it with the baseline before activating it.</Notice></div>}
          </div>
        )}
      </Step>

      <Card title="Training history">
        {!hist.data ? <Loading error={hist.error} /> : (
          <Table empty="No models trained yet" cols={[{ label: "Task", key: "title" }, { label: "Version", render: (r) => `v${r.version}` }, { label: "Algorithm", key: "algorithm" }, { label: "Dataset", key: "dataset_version" },
            { label: "Training records", right: true, render: (r) => num(r.n_train) }, { label: "Status", mobile: "badge", render: (r) => <StatusBadge status={r.status} /> }, { label: "Trained", render: (r) => when(r.trained_at) }]} rows={hist.data.runs} />
        )}
      </Card>
    </div>
  );
}
