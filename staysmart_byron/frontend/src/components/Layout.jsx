import React, { useEffect, useRef, useState } from "react";
import { Menu, X, LogOut } from "lucide-react";
import { NAV, LABELS, groupOf } from "../lib/nav";
import { useScrollLock } from "./ui.jsx";

// Re-exported so existing imports keep working.
export { NAV, LABELS };

const initials = (name = "") => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("") || "U";

export default function Layout({ page, go, user, onSignOut, children }) {
  const [open, setOpen] = useState(false);
  const menuBtn = useRef(null);
  const drawer = useRef(null);
  const main = useRef(null);
  const wasOpen = useRef(false);

  // New page: close the drawer, return to the top, and update the tab title.
  useEffect(() => {
    setOpen(false);
    window.scrollTo(0, 0);
    document.title = `${LABELS[page] || "Overview"} | StaySmart Byron`;
  }, [page]);

  // The drawer only exists below lg. If the window grows past it, close it.
  useEffect(() => {
    const mq = matchMedia("(min-width: 1024px)");
    const h = () => mq.matches && setOpen(false);
    mq.addEventListener("change", h);
    return () => mq.removeEventListener("change", h);
  }, []);

  useScrollLock(open);
  useEffect(() => {
    const m = main.current;
    if (open) {
      m?.setAttribute("inert", "");
      drawer.current?.querySelector("[data-first]")?.focus();
      const key = (e) => {
        if (e.key === "Escape") setOpen(false);
        if (e.key === "Tab" && drawer.current) {
          const f = [...drawer.current.querySelectorAll("a[href],button:not([disabled])")];
          const first = f[0], last = f[f.length - 1];
          if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
          else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        }
      };
      addEventListener("keydown", key);
      wasOpen.current = true;
      return () => { removeEventListener("keydown", key); m?.removeAttribute("inert"); };
    }
    if (wasOpen.current) { menuBtn.current?.focus(); wasOpen.current = false; }
  }, [open]);

  return (
    <div className="flex min-h-dvh overflow-x-clip bg-canvas">
      <a href="#main" onClick={(e) => { e.preventDefault(); main.current?.focus(); }}
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[80] focus:bg-white focus:px-4 focus:py-2 focus:rounded-lg focus:shadow-pop focus:text-sm focus:font-semibold">Skip to content</a>

      {/* Backdrop for the mobile drawer */}
      <div className={`fixed inset-0 z-40 bg-slate-900/50 lg:hidden transition-opacity duration-200 ${open ? "opacity-100" : "opacity-0 pointer-events-none"}`} onClick={() => setOpen(false)} aria-hidden="true" />

      <aside ref={drawer} aria-label="Main navigation" role={open ? "dialog" : undefined} aria-modal={open ? "true" : undefined}
        className={`fixed inset-y-0 left-0 z-50 w-[min(86vw,20rem)] lg:w-64 lg:sticky lg:top-0 lg:h-dvh lg:shrink-0 lg:translate-x-0 lg:visible
          bg-forest-900 text-white flex flex-col transition-[transform,visibility] duration-200 ease-out
          ${open ? "translate-x-0 visible shadow-glass" : "-translate-x-full invisible"}`}>
        <div className="flex items-center justify-between gap-2 pl-3.5 pr-2.5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-4 shrink-0">
          <a href="#overview" onClick={(e) => { e.preventDefault(); go("overview"); }} className="flex items-center gap-2.5 min-w-0 flex-1 rounded-lg">
            <img src="/logo.png" alt="StaySmart Byron" className="h-12 w-12 shrink-0 rounded-lg object-cover" />
            <div className="min-w-0 flex-1">
              <div className="font-bold text-base leading-tight truncate">StaySmart Byron</div>
              <div className="text-[11px] text-white/70 mt-0.5 leading-tight truncate">Smarter Decisions. Greater Stays</div>
            </div>
          </a>
          <button type="button" data-first className="lg:hidden h-11 w-11 shrink-0 inline-flex items-center justify-center rounded-lg hover:bg-white/10" onClick={() => setOpen(false)} aria-label="Close navigation"><X size={22} /></button>
        </div>

        <nav className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-2 pb-3" aria-label="Pages">
          {NAV.map((g) => (
            <div key={g.group} className="mt-3 first:mt-0">
              <div className="px-2.5 pt-2 pb-1 text-[11px] tracking-[0.12em] uppercase text-white/60 font-semibold">{g.group}</div>
              <ul className="space-y-0.5">
                {g.items.map((i) => {
                  const on = page === i.id;
                  return (
                    <li key={i.id}>
                      <a href={`#${i.id}`} aria-current={on ? "page" : undefined} onClick={(e) => { e.preventDefault(); go(i.id); setOpen(false); }}
                        className={`relative flex items-center gap-2.5 pl-2.5 pr-2 min-h-[44px] lg:min-h-[38px] rounded-xl text-sm transition-colors ${on ? "bg-white/15 font-semibold text-white" : "text-white/85 hover:bg-white/10 hover:text-white"}`}>
                        {on && <span className="absolute left-0 top-2 bottom-2 w-1 rounded-full bg-coral" aria-hidden="true" />}
                        <i.icon size={17} className={on ? "text-coral" : "text-white/70"} aria-hidden="true" />
                        <span className="truncate">{i.label}</span>
                      </a>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        <div className="border-t border-white/10 px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] flex items-center gap-2.5 shrink-0">
          <div className="h-9 w-9 shrink-0 rounded-full bg-white/15 text-sm font-bold inline-flex items-center justify-center" aria-hidden="true">{initials(user.name)}</div>
          <div className="min-w-0 flex-1"><div className="text-sm font-semibold truncate">{user.name}</div><div className="text-xs text-white/70 capitalize">{user.role}</div></div>
          <button type="button" onClick={onSignOut} className="h-11 w-11 lg:h-9 lg:w-9 shrink-0 inline-flex items-center justify-center rounded-lg hover:bg-white/10" aria-label="Sign out" title="Sign out"><LogOut size={18} /></button>
        </div>
      </aside>

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Mobile and tablet header */}
        <header className="lg:hidden sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-line pt-[env(safe-area-inset-top)]">
          <div className="flex items-center gap-2 px-2 h-14">
            <button ref={menuBtn} type="button" onClick={() => setOpen(true)} aria-label="Open navigation" aria-expanded={open} className="h-11 w-11 shrink-0 inline-flex items-center justify-center rounded-lg hover:bg-slate-100"><Menu size={22} /></button>
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-forest-700 leading-none truncate">{groupOf(page)}</div>
              <div className="font-semibold text-ink truncate leading-tight mt-0.5">{LABELS[page]}</div>
            </div>
            <img src="/logo.png" alt="StaySmart Byron" className="h-11 w-11 mr-1 rounded-lg object-cover shrink-0" />
          </div>
        </header>
        <main ref={main} id="main" tabIndex={-1} className="flex-1 min-w-0 outline-none">
          <div className="mx-auto w-full max-w-[1440px] py-5 sm:py-6 lg:py-8 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] sm:px-4 lg:px-6 pb-[max(2rem,env(safe-area-inset-bottom))]">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}