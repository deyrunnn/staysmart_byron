import React, { useContext, useRef, useState } from "react";
import { UploadCloud, Download, FileText, FileSpreadsheet, CheckCircle2, ListChecks, ArrowRight, ArrowLeft, RotateCcw, Rows3, CheckCheck, FileX2, CopyX } from "lucide-react";
import api, { download } from "../lib/api";
import { Ctx } from "../lib/ctx";
import { PageHeader, Card, Section, Kpi, KpiGrid, Notice, Table, Select, Field, Badge, Stepper, ActionBar, Spinner, useApi, Loading, num, when } from "../components/ui.jsx";

const STEPS = ["Upload", "Map columns", "Validate", "Confirm", "Done"];

export default function DatasetImport() {
  const { meta, reloadMeta, go } = useContext(Ctx);
  const [step, setStep] = useState(0);
  const [file, setFile] = useState(null);
  const [pre, setPre] = useState(null);
  const [mapping, setMapping] = useState({});
  const [month, setMonth] = useState("");
  const [rep, setRep] = useState(null);
  const [done, setDone] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const input = useRef();
  const hist = useApi(api.importHistory);
  const body = () => ({ filename: file.name, content: file.content, mapping: Object.fromEntries(Object.entries(mapping).filter(([, v]) => v)), default_month: month || null });

  async function pick(f) {
    if (!f) return;
    setErr(""); setBusy(true);
    try {
      const content = await f.text();
      const p = await api.importPreview({ filename: f.name, content });
      setFile({ name: f.name, size: f.size, content }); setPre(p); setMapping(p.mapping); setStep(1);
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }
  async function validate() {
    setErr(""); setBusy(true);
    try { setRep(await api.importValidate(body())); setStep(2); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }
  async function confirm() {
    setErr(""); setBusy(true);
    try { setDone(await api.importConfirm(body())); setStep(4); hist.reload(); reloadMeta(); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }
  const reset = () => { setStep(0); setFile(null); setPre(null); setRep(null); setDone(null); setErr(""); setMonth(""); };
  const missingRequired = pre ? pre.required.filter((f) => !mapping[f]) : [];

  return (
    <div className="space-y-6">
      <PageHeader title="Dataset Import" intro="Upload a CSV, match its columns, check the data, then save the accepted rows as a new dataset version.">
        <button type="button" className="btn-ghost" onClick={() => download("/import/template", "staysmart_import_template.csv")}><Download size={16} aria-hidden="true" /> CSV template</button>
      </PageHeader>
      <Stepper steps={STEPS} current={step} />
      {err && <Notice tone="error">{err}</Notice>}

      {step === 0 && (
        <div className="grid lg:grid-cols-3 gap-5">
          <Card className="lg:col-span-2" title="1. Choose a CSV file">
            <div onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
              onDrop={(e) => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files[0]); }}
              className={`border-2 border-dashed rounded-2xl px-4 py-10 sm:py-12 text-center transition-colors ${drag ? "border-coral bg-blush" : "border-slate-300 bg-canvas"}`}>
              <UploadCloud className="mx-auto text-forest-700" size={38} aria-hidden="true" />
              <p className="font-semibold mt-3 hidden sm:block">Drag and drop a CSV file here</p>
              <p className="text-sm text-muted sm:mt-1">or</p>
              <button type="button" className="btn-primary mt-2" disabled={busy} onClick={() => input.current.click()}>{busy ? <Spinner /> : <FileSpreadsheet size={16} aria-hidden="true" />} {busy ? "Reading file" : "Browse files"}</button>
              <input ref={input} type="file" accept=".csv,text/csv" hidden onChange={(e) => { pick(e.target.files[0]); e.target.value = ""; }} />
            </div>
          </Card>
          <Card title="Before you upload">
            <ul className="text-sm text-muted space-y-2.5">
              {["Required columns: neighbourhood, property_type, room_type, accommodates.", "Include a month column (for example dec) when the file has prices.", "Column names do not have to match. You will map them next.", "Existing records are never changed by an import."].map((t) => (
                <li key={t} className="flex gap-2.5"><ListChecks size={16} className="shrink-0 mt-0.5 text-forest-700" aria-hidden="true" /><span>{t}</span></li>
              ))}
            </ul>
          </Card>
        </div>
      )}

      {step === 1 && pre && (
        <Card title="2. Match your columns to StaySmart fields" sub={`${file.name} · ${(file.size / 1024).toFixed(0)} KB · ${num(pre.rows)} rows · ${pre.columns.length} columns detected`}>
          <div className="space-y-5">
            <div>
              <h4 className="text-sm font-semibold mb-2">Required fields</h4>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {pre.required.map((f) => <Field key={f} label={f.replaceAll("_", " ")} required error={!mapping[f] ? "Choose a column" : undefined}><Select value={mapping[f] || ""} onChange={(v) => setMapping({ ...mapping, [f]: v })} placeholder="Not in file" options={pre.columns} /></Field>)}
              </div>
            </div>
            <div>
              <h4 className="text-sm font-semibold mb-2">Optional fields</h4>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {pre.optional.map((f) => <Field key={f} label={f.replaceAll("_", " ")}><Select value={mapping[f] || ""} onChange={(v) => setMapping({ ...mapping, [f]: v })} placeholder="Not in file" options={pre.columns} /></Field>)}
              </div>
            </div>
            <div className="max-w-sm"><Field label="Observation month for rows without one" hint="Prices are only tied to a month if one is known.">
              <Select value={month} onChange={setMonth} placeholder="None" options={meta.months.map((m) => ({ value: m.key, label: m.name }))} /></Field></div>
            <div>
              <h4 className="text-sm font-semibold mb-2">Preview of the first rows</h4>
              <div className="table-wrap"><table><thead><tr>{pre.columns.map((c) => <th key={c}>{c}</th>)}</tr></thead>
                <tbody>{pre.sample.map((r, i) => <tr key={i}>{pre.columns.map((c) => <td key={c} className="whitespace-nowrap max-w-[220px] truncate">{r[c]}</td>)}</tr>)}</tbody></table></div>
              <p className="text-xs text-muted mt-1.5 sm:hidden">Swipe the table sideways to see every column.</p>
            </div>
            <ActionBar>
              <button type="button" className="btn-ghost" onClick={reset}><RotateCcw size={16} aria-hidden="true" /> Start over</button>
              <button type="button" className="btn-primary" disabled={busy || missingRequired.length > 0} onClick={validate}>{busy ? <Spinner /> : null} {busy ? "Checking" : "Validate and clean"} {!busy && <ArrowRight size={16} aria-hidden="true" />}</button>
            </ActionBar>
          </div>
        </Card>
      )}

      {step === 2 && rep && (
        <div className="space-y-4">
          <KpiGrid>
            <Kpi icon={Rows3} tone="slate" label="Uploaded rows" value={num(rep.uploaded)} />
            <Kpi icon={CheckCheck} tone="green" label="Accepted rows" value={num(rep.accepted)} />
            <Kpi icon={FileX2} tone="red" label="Rejected rows" value={num(rep.rejected)} />
            <Kpi icon={CopyX} tone="amber" label="Duplicates" value={num(rep.duplicates)} />
          </KpiGrid>
          <Card title="Missing values" sub="Fields left empty in the accepted rows.">
            {Object.keys(rep.missing).length ? <div className="flex flex-wrap gap-2">{Object.entries(rep.missing).map(([k, v]) => <Badge key={k} tone="amber">{k}: {num(v)}</Badge>)}</div> : <p className="text-sm text-muted">No missing values.</p>}
          </Card>
          {rep.warnings.map((w) => <Notice key={w} tone="warn" title="Validation warning">{w}</Notice>)}
          {rep.rejected_rows.length > 0 && <Card title="First rejected or duplicate rows"><Table cols={[{ label: "CSV row", key: "row" }, { label: "Reason", key: "reason", wrap: true }]} rows={rep.rejected_rows} /></Card>}
          <ActionBar>
            <button type="button" className="btn-ghost" onClick={() => setStep(1)}><ArrowLeft size={16} aria-hidden="true" /> Back to mapping</button>
            <button type="button" className="btn-primary" disabled={!rep.accepted} onClick={() => setStep(3)}>Continue <ArrowRight size={16} aria-hidden="true" /></button>
          </ActionBar>
        </div>
      )}

      {step === 3 && rep && (
        <Card title="4. Confirm import">
          <div className="grid sm:grid-cols-3 gap-3">
            <Kpi icon={CheckCheck} tone="green" label="Will be saved" value={num(rep.accepted)} hint="As a new dataset version" />
            <Kpi icon={FileX2} tone="red" label="Will be skipped" value={num(rep.rejected + rep.duplicates)} hint="Rejected or duplicate" />
            <Kpi icon={FileText} tone="slate" label="Source label" value="import" hint="Shown in Listing Management" />
          </div>
          <p className="text-sm text-muted mt-4">Existing records are not changed. The accepted rows are saved as a new dataset version.</p>
          <div className="mt-4"><ActionBar>
            <button type="button" className="btn-ghost" onClick={() => setStep(2)} disabled={busy}><ArrowLeft size={16} aria-hidden="true" /> Back</button>
            <button type="button" className="btn-primary" disabled={busy} onClick={confirm}>{busy && <Spinner />} {busy ? "Saving" : "Confirm and save accepted records"}</button>
          </ActionBar></div>
        </Card>
      )}

      {step === 4 && done && (
        <Card>
          <div className="text-center py-4">
            <div className="mx-auto h-14 w-14 rounded-full bg-emerald-100 text-emerald-700 inline-flex items-center justify-center"><CheckCircle2 size={30} aria-hidden="true" /></div>
            <h3 className="text-xl font-bold mt-3">Import complete</h3>
            <p className="text-sm text-muted mt-1 max-w-md mx-auto">{num(done.accepted)} records were saved. Retrain the models from Model Training to use them.</p>
            <div className="mt-5 flex flex-col sm:flex-row gap-2 justify-center">
              <button type="button" className="btn-ghost" onClick={() => download(`/import/${done.import_id}/report`, `validation_report_${done.import_id}.csv`)}><FileText size={16} aria-hidden="true" /> Download validation report</button>
              <button type="button" className="btn-ghost" onClick={() => go("training")}>Go to Model Training</button>
              <button type="button" className="btn-primary" onClick={reset}>Import another file</button>
            </div>
          </div>
        </Card>
      )}

      <Section title="Import history">
        <Card>
          {!hist.data ? <Loading error={hist.error} /> : <Table empty="No imports yet" cols={[{ label: "File", key: "filename" }, { label: "Version", key: "version" }, { label: "Uploaded", right: true, key: "uploaded" }, { label: "Accepted", right: true, key: "accepted" },
            { label: "Rejected", right: true, key: "rejected" }, { label: "Duplicates", right: true, key: "duplicates" }, { label: "When", render: (r) => when(r.created_at) },
            { label: "", render: (r) => <button type="button" className="btn-ghost btn-sm" onClick={() => download(`/import/${r.id}/report`, `validation_report_${r.id}.csv`)}><Download size={14} aria-hidden="true" /> Report</button> }]} rows={hist.data} />}
        </Card>
      </Section>
    </div>
  );
}
