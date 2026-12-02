import React, { useContext } from "react";
import { Plus } from "lucide-react";
import { PageHeader, Notice } from "../components/ui.jsx";
import ListingsTable from "../components/ListingsTable.jsx";
import { Ctx } from "../lib/ctx";

export default function Listings() {
  const { go } = useContext(Ctx);
  return (
    <div className="space-y-5">
      <PageHeader title="Listing Management" intro="Search, view, edit and delete listing records. The source badge shows whether a record came from the original dataset, manual entry or a CSV import.">
        <button type="button" className="btn-primary" onClick={() => go("entry")}><Plus size={16} aria-hidden="true" /> Add listing</button>
      </PageHeader>
      <Notice tone="info">Changes here update the Master Dataset straight away. Retrain the models from Model Training to learn from edited or deleted records.</Notice>
      <ListingsTable />
    </div>
  );
}
