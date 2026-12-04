import React, { useState } from "react";
import { LogIn, Eye, EyeOff } from "lucide-react";
import api, { setToken } from "../lib/api";
import { Notice, Spinner } from "./ui.jsx";

// Sign-in screen with the Byron Bay photo behind a card. The form comes first on phones.
export default function Login({ onLogin }) {
  const [mode, setMode] = useState("in");
  const [f, setF] = useState({ name: "", email: "", password: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setError(""); setBusy(true);
    try {
      const r = mode === "in" ? await api.login(f.email, f.password) : await api.register(f.name, f.email, f.password);
      setToken(r.token);
      onLogin(r.user);
    } catch (err) {
      setError(err.message);
    } finally { setBusy(false); }
  }

  return (
    <div className="relative min-h-dvh w-full overflow-x-hidden bg-forest-900">
      <img src="/byron_bay.png" alt="" className="absolute inset-0 h-full w-full object-cover" />
      <div className="absolute inset-0 bg-gradient-to-br from-black/60 via-black/45 to-forest-900/60" />
      <div className="relative z-10 grid grid-cols-1 lg:grid-cols-2 min-h-dvh">
        <div className="flex flex-col justify-end lg:justify-center px-6 sm:px-14 lg:px-20 pt-[max(2rem,env(safe-area-inset-top))] pb-6 lg:py-10 text-white order-1">
          <div className="flex items-center gap-3 mb-5">
            <img
              src="/logo.png"
              alt="StaySmart Byron"
              className="h-20 w-20 rounded-xl object-contain shrink-0"
            />
            <div className="text-xs font-semibold tracking-[0.16em] uppercase leading-snug">Northern Rivers<br className="sm:hidden" /> <span className="hidden sm:inline">· </span>New South Wales</div>
          </div>
          <h1 className="text-4xl sm:text-5xl font-bold leading-tight">StaySmart Byron</h1>
          <p className="mt-2 text-lg font-semibold text-coral">Smarter Decisions. Greater Stays</p>
          <p className="mt-4 text-white/90 max-w-xl hidden sm:block leading-relaxed">
            Northern Rivers Airbnb Predictive Analytics: minimum-stay classification, nightly price regression and
            seasonal demand modelling for Byron Bay hosts, built on the project's own dataset and models.
          </p>
        </div>
        <div className="flex items-start lg:items-center justify-center px-4 sm:px-6 pt-2 pb-[max(2rem,env(safe-area-inset-bottom))] lg:py-10 order-2">
          <form onSubmit={submit} className="w-full max-w-md bg-white rounded-2xl shadow-glass p-5 sm:p-7 space-y-4">
            <div>
              <h2 className="text-xl font-bold text-ink">{mode === "in" ? "Sign in" : "Create account"}</h2>
              <p className="text-sm text-muted mt-0.5">{mode === "in" ? "Welcome back. Enter your details to continue." : "Create an account to start using StaySmart Byron."}</p>
            </div>
            {mode === "up" && <div><label className="label" htmlFor="lg-name">Name</label><input id="lg-name" className="input" autoComplete="name" value={f.name} onChange={set("name")} required /></div>}
            <div><label className="label" htmlFor="lg-email">Email</label><input id="lg-email" className="input" type="email" inputMode="email" autoComplete="email" value={f.email} onChange={set("email")} required /></div>
            <div>
              <label className="label" htmlFor="lg-pw">Password</label>
              <div className="relative">
                <input id="lg-pw" className="input !pr-12" type={show ? "text" : "password"} autoComplete={mode === "in" ? "current-password" : "new-password"} value={f.password} onChange={set("password")} required />
                <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? "Hide password" : "Show password"} aria-pressed={show} className="absolute right-1 top-1/2 -translate-y-1/2 btn-icon">{show ? <EyeOff size={18} /> : <Eye size={18} />}</button>
              </div>
            </div>
            {error && <Notice tone="error">{error}</Notice>}
            <button className="btn-primary w-full" disabled={busy}>{busy ? <Spinner /> : <LogIn size={16} aria-hidden="true" />} {busy ? "Please wait" : mode === "in" ? "Sign in" : "Create account"}</button>
            <button type="button" className="btn-quiet w-full" onClick={() => { setMode(mode === "in" ? "up" : "in"); setError(""); }}>
              {mode === "in" ? "Need an account? Create one" : "Already have an account? Sign in"}
            </button>
            {mode === "in" && <p className="text-xs text-muted text-center">First run: admin@staysmartbyron.com / byron123</p>}
          </form>
        </div>
      </div>
    </div>
  );
}