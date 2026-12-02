import React, { useContext } from "react";
import { Download, Database, Layers, GitBranch, Clock } from "lucide-react";
import api, { download } from "../lib/api";
import { Ctx } from "../lib/ctx";
import { PageHeader, Section, Card, Kpi, KpiGrid, Table, Loading, Notice, useApi, num, when } from "../components/ui.jsx";
import ListingsTable from "../components/ListingsTable.jsx";

export default function Master() {
  const { meta } = useContext(Ctx);
  const v = useApi(api.versions);
  const versions = v.data || [];
  const total = versions.reduce((m, x) => Math.max(m, x.cumulative_records || 0), 0);
  return (
    <div className="space-y-8">
      <PageHeader title="Master Dataset" intro="All approved listing records in one place: dataset information, export options and record management." />

      <Section title="Dataset information" sub="The version of the data every model and chart is built from.">
        <KpiGrid>
          <Kpi icon={Database} tone="forest" label="Current version" value={meta.version.label} hint={`Revision ${meta.version.revision}`} />
          <Kpi icon={Layers} tone="teal" label="Records" value={v.data ? num(total) : "-"} hint="Up to the current version" />
          <Kpi icon={GitBranch} tone="amber" label="Versions" value={v.data ? num(versions.length) : "-"} hint="One per confirmed import" />
          <Kpi icon={Clock} tone="slate" label="Created" value={new Date(meta.version.created_at).toLocaleDateString()} hint="Current version" />
        </KpiGrid>
        {meta.version.note && <p className="text-sm text-muted mt-3">{meta.version.note}</p>}
      </Section>

      <Section title="Export" sub="Download the data as a CSV file.">
        <Card>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="min-w-0"><div className="font-semibold text-ink">Entire master dataset</div><p className="text-sm text-muted mt-0.5">Every record in the current version, with source and dataset version columns. To export only some records, filter the table below and use its export button.</p></div>
            <button type="button" className="btn-primary shrink-0" onClick={() => download(api.exportUrl({}), "master_dataset.csv")}><Download size={16} aria-hidden="true" /> Export all as CSV</button>
          </div>
        </Card>
      </Section>

      <Section title="Record management" sub="Search, review, edit or delete individual records.">
        <ListingsTable master />
      </Section>

      <Section title="Version history" sub="A new version is created for every confirmed CSV import. Manual edits count as revisions of the current version.">
        <Card>
          {!v.data ? <Loading error={v.error} /> : (
            <Table cols={[{ label: "Version", key: "label" }, { label: "Description", key: "note", mobile: "hide" }, { label: "Revisions", key: "revision", right: true },
              { label: "Records added", right: true, render: (r) => num(r.added_records) }, { label: "Total records", right: true, render: (r) => num(r.cumulative_records) }, { label: "Created", render: (r) => when(r.created_at) }]} rows={v.data} />
          )}
        </Card>
      </Section>
    </div>
  );
}
