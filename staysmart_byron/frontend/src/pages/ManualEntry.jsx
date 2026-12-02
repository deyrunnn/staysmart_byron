import React, { useState } from "react";
import { ListChecks } from "lucide-react";
import api from "../lib/api";
import { PageHeader, Card, Section, Table, Notice, useApi, useToast, sourceBadge, money, when } from "../components/ui.jsx";
import ListingForm from "../components/ListingForm.jsx";

export default function ManualEntry() {
  const [k, setK] = useState(0);
  const toast = useToast();
  const recent = useApi(() => api.listings({ source: "manual", sort: "id", order: "desc", page_size: 8 }), [k]);
  return (
    <div className="space-y-6">
      <PageHeader title="Manual Data Entry" intro="Add one listing record at a time. Saved records join the Master Dataset straight away and count as manual entries." />
      <div className="grid xl:grid-cols-3 gap-5 items-start">
        <Card title="New listing" sub="Work through the four groups below." className="xl:col-span-2">
          <ListingForm onSubmit={async (b) => { await api.addListing(b); toast.success("Listing saved to the Master Dataset."); setK(k + 1); }} />
        </Card>
        <div className="space-y-4 xl:sticky xl:top-6">
          <Card title="Before you save">
            <ul className="text-sm text-muted space-y-2.5">
              {["Neighbourhood, property type, room type and accommodates are required.", "A price only counts for the month it was observed in, so pick an observation month with it.",
                "Leave the ID empty and StaySmart will create one.", "Retrain the models afterwards so they learn from the new record."].map((t) => (
                <li key={t} className="flex gap-2.5"><ListChecks size={16} className="shrink-0 mt-0.5 text-forest-700" aria-hidden="true" /><span>{t}</span></li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
      <Section title="Recently added records" sub="Your latest manual entries.">
        <Card>
          <Table empty="No manual records yet" cols={[{ label: "Listing ID", key: "listing_id", render: (r) => <span className="font-mono text-xs break-all">{r.listing_id}</span> }, { label: "Name", key: "display_name", mobile: "hide" }, { label: "Area", key: "neighbourhood" },
            { label: "Price", right: true, render: (r) => money(r.price) }, { label: "Source", mobile: "badge", render: (r) => sourceBadge(r.source) }, { label: "Added", render: (r) => when(r.created_at) }]} rows={recent.data?.rows || []} />
        </Card>
      </Section>
    </div>
  );
}
