import React, { useEffect, useState } from "react";
import api, { hasToken, setToken } from "./lib/api";
import { Ctx } from "./lib/ctx";
import Login from "./components/Login.jsx";
import Layout, { LABELS } from "./components/Layout.jsx";
import { Loading, ToastProvider } from "./components/ui.jsx";
import Overview from "./pages/Overview.jsx";
import Market from "./pages/Market.jsx";
import SmartPricing from "./pages/SmartPricing.jsx";
import MinStay from "./pages/MinStay.jsx";
import Seasonal from "./pages/Seasonal.jsx";
import Listings from "./pages/Listings.jsx";
import Bookings from "./pages/Bookings.jsx";
import ManualEntry from "./pages/ManualEntry.jsx";
import DatasetImport from "./pages/DatasetImport.jsx";
import Master from "./pages/Master.jsx";
import Training from "./pages/Training.jsx";
import Performance from "./pages/Performance.jsx";
import History from "./pages/History.jsx";
import Settings from "./pages/Settings.jsx";

const PAGES = { overview: Overview, market: Market, pricing: SmartPricing, minstay: MinStay, seasonal: Seasonal,
  listings: Listings, bookings: Bookings, entry: ManualEntry, import: DatasetImport, master: Master,
  training: Training, performance: Performance, history: History, settings: Settings };

export default function App() {
  const [user, setUser] = useState(null);
  const [meta, setMeta] = useState(null);
  const [checking, setChecking] = useState(hasToken());
  const [page, setPage] = useState((location.hash || `#${localStorage.getItem("ssb_home") || "overview"}`).slice(1));
  const go = (p) => { location.hash = p; setPage(p); };

  useEffect(() => {
    const h = () => setPage((location.hash || "#overview").slice(1));
    addEventListener("hashchange", h);
    return () => removeEventListener("hashchange", h);
  }, []);
  useEffect(() => {
    if (!hasToken()) return;
    api.me().then(setUser).catch(() => setToken("")).finally(() => setChecking(false));
  }, []);
  const loadMeta = () => api.meta().then(setMeta).catch(() => {});
  useEffect(() => { if (user) loadMeta(); }, [user]);

  async function signOut() {
    try { await api.logout(); } catch { /* already signed out */ }
    setToken(""); setUser(null); setMeta(null);
  }

  const splash = <div className="min-h-dvh grid place-items-center bg-canvas"><Loading /></div>;
  if (checking) return splash;
  if (!user) return <ToastProvider><Login onLogin={setUser} /></ToastProvider>;
  if (!meta) return splash;
  const Page = PAGES[LABELS[page] ? page : "overview"];
  return (
    <ToastProvider>
      <Ctx.Provider value={{ user, setUser, meta, reloadMeta: loadMeta, go, page: LABELS[page] ? page : "overview" }}>
        <Layout page={LABELS[page] ? page : "overview"} go={go} user={user} onSignOut={signOut}><Page /></Layout>
      </Ctx.Provider>
    </ToastProvider>
  );
}
