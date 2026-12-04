import React, { useContext, useState } from "react";
import { LogOut, User, KeyRound, SlidersHorizontal, Database, Server, Save } from "lucide-react";
import api, { setToken } from "../lib/api";
import { Ctx } from "../lib/ctx";
import { PageHeader, Card, Field, Select, Notice, Loading, InfoTile, Spinner, useApi, useToast, num } from "../components/ui.jsx";
import { LABELS } from "../lib/nav";

// Each settings group: a heading and explanation on the left, the controls on the right (stacked on phones).
const Group = ({ icon: Icon, title, desc, children }) => (
  <section className="grid lg:grid-cols-3 gap-x-8 gap-y-3 py-6 first:pt-0 border-b border-line last:border-0" aria-labelledby={`g-${title.replace(/\s+/g, "-")}`}>
    <div>
      <h2 id={`g-${title.replace(/\s+/g, "-")}`} className="font-semibold text-ink flex items-center gap-2"><Icon size={18} className="text-forest-700" aria-hidden="true" /> {title}</h2>
      <p className="text-sm text-muted mt-1 leading-relaxed">{desc}</p>
    </div>
    <div className="lg:col-span-2 min-w-0 max-w-xl">{children}</div>
  </section>
);

export default function Settings() {
  const { user, setUser } = useContext(Ctx);
  const toast = useToast();
  const [name, setName] = useState(user.name);
  const [pw, setPw] = useState({ current: "", next: "" });
  const [home, setHome] = useState(localStorage.getItem("ssb_home") || "overview");
  const [err, setErr] = useState({});
  const [busy, setBusy] = useState("");
  const sys = useApi(api.system);
  const set = useApi(api.settings);
  const [thr, setThr] = useState(null);

  const run = (key, fn, ok) => async (e) => {
    e?.preventDefault();
    setErr((x) => ({ ...x, [key]: "" })); setBusy(key);
    try { await fn(); toast.success(ok); } catch (x) { setErr((m) => ({ ...m, [key]: x.message })); } finally { setBusy(""); }
  };
  const saveName = run("p", async () => setUser(await api.updateMe(name)), "Profile saved.");
  const savePw = run("w", async () => { await api.password(pw.current, pw.next); setPw({ current: "", next: "" }); }, "Password changed.");
  const saveThr = run("d", async () => { await api.saveSettings({ min_price_obs: Number(thr) }); set.reload(); }, "Saved. Coverage and training checks now use this value.");
  const Btn = ({ k, children }) => <button className="btn-primary w-full sm:w-auto" disabled={busy === k}>{busy === k ? <Spinner /> : <Save size={16} aria-hidden="true" />} {children}</button>;
  const Err = ({ k }) => (err[k] ? <div className="mb-3"><Notice tone="error">{err[k]}</Notice></div> : null);

  return (
    <div className="space-y-5">
      <PageHeader title="Settings" intro="Manage your profile, security, preferences and the dataset rules used by the models." />
      <Card>
        <Group icon={User} title="Profile" desc="Your name appears in the sidebar and greeting. Email and role are managed by the system.">
          <form onSubmit={saveName} className="space-y-3.5">
            <div className="grid sm:grid-cols-2 gap-3.5">
              <Field label="Email"><input className="input" value={user.email} disabled /></Field>
              <Field label="Role"><input className="input capitalize" value={user.role} disabled /></Field>
            </div>
            <Field label="Name"><input className="input" value={name} autoComplete="name" onChange={(e) => setName(e.target.value)} required /></Field>
            <Err k="p" /><Btn k="p">Save profile</Btn>
          </form>
        </Group>

        <Group icon={KeyRound} title="Security" desc="Use a password you do not use anywhere else.">
          <form onSubmit={savePw} className="space-y-3.5">
            <Field label="Current password"><input className="input" type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} required /></Field>
            <Field label="New password" hint="At least 6 characters"><input className="input" type="password" autoComplete="new-password" minLength={6} value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} required /></Field>
            <Err k="w" /><Btn k="w">Change password</Btn>
          </form>
        </Group>

        <Group icon={SlidersHorizontal} title="Preferences" desc="Stored on this device only.">
          <Field label="Page to open when the app starts">
            <Select value={home} onChange={(v) => { setHome(v); localStorage.setItem("ssb_home", v); toast.success("Saved on this device."); }} options={Object.entries(LABELS).map(([value, label]) => ({ value, label }))} />
          </Field>
        </Group>

        <Group icon={Database} title="Dataset configuration" desc="Minimum valid price records a month needs before it counts as supported for price prediction.">
          {!set.data ? <Loading error={set.error} /> : user.role !== "admin" ? <p className="text-sm">Current value: <b>{set.data.min_price_obs}</b>. Only administrators can change it.</p> : (
            <form onSubmit={saveThr} className="space-y-3.5">
              <Field label="Minimum price records per month" hint="Between 50 and 5,000"><input className="input" type="number" inputMode="numeric" min="50" max="5000" value={thr ?? set.data.min_price_obs} onChange={(e) => setThr(e.target.value)} /></Field>
              <Err k="d" /><Btn k="d">Save</Btn>
            </form>
          )}
        </Group>

        <Group icon={Server} title="System information" desc="Versions and record counts from the running application.">
          {!sys.data ? <Loading error={sys.error} /> : (
            <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-3">
              {[["Database", `${sys.data.database} (${sys.data.db_name || sys.data.db_file || "connected"})`], ["Python", sys.data.python], ["pandas", sys.data.pandas], ["scikit-learn", sys.data.scikit_learn], ["FastAPI", sys.data.fastapi],
                ...Object.entries(sys.data.counts).map(([k, v]) => [k.replaceAll("_", " "), num(v)])].map(([l, v]) => <InfoTile key={l} label={l} value={v} />)}
            </div>
          )}
        </Group>
      </Card>
      <button type="button" className="btn-ghost w-full sm:w-auto" onClick={async () => { try { await api.logout(); } catch { /* ignore */ } setToken(""); location.reload(); }}><LogOut size={16} aria-hidden="true" /> Sign out</button>
    </div>
  );
}
