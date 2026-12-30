import { useEffect, useState } from "react";
import { Drawer } from "@base-ui/react/drawer";
import { BookOpen, ChartColumn, CircleUser, Fingerprint, KeyRound, LogOut, Menu, Plus, Radar, ScrollText, Search, Users } from "lucide-react";
import { API_URL } from "../api/axios";
import { CommandMenu } from "../components/CommandMenu";
import { Toasts } from "../components/UI/Toasts";
import { ConfirmModal } from "../components/UI/Modal";
import { Button, Face, Wordmark } from "../components/UI/kit";
import { cn } from "../lib/cn";
import { notify } from "../lib/notify";
import { ThreatIntelView } from "./ThreatIntelView";
import { AccessPanel, RequestAccessModal } from "./console/AccessPanel";
import { HandshakePanel } from "./console/HandshakePanel";
import { KeysPanel } from "./console/KeysPanel";
import { LedgerPanel } from "./console/LedgerPanel";
import { OverviewPanel } from "./console/OverviewPanel";

const TABS = [
  { id: "overview", label: "Overview", icon: ChartColumn, note: "What crossed the border, and what did not" },
  { id: "keys", label: "Key vault", icon: KeyRound, note: "Every machine that holds an AKIRA credential" },
  { id: "threat", label: "Threat sentinel", icon: Radar, note: "Requests scored against each machine's own baseline" },
  { id: "logs", label: "Audit ledger", icon: ScrollText, note: "Signed entries, each chained to the one before" },
  { id: "access", label: "Access", icon: Users, note: "Who can operate the console, and who is asking to" },
  { id: "nhi", label: "Guardian Eye", icon: Fingerprint, note: "Walk one credential through the handshake" },
];

const SHORTCUT = /Mac|iPhone|iPad/.test(navigator.userAgent) ? "⌘K" : "Ctrl K";
const avatarUrl = (path) => (path.startsWith("http") ? path : `${API_URL}${path}`);

export function DashboardView({ user, tab, onTab, keys, logs, loadError, onGenerateKey, onRefresh, onLogout, onProfile, onDocs }) {
  const active = TABS.find((t) => t.id === tab) || TABS[0];
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const [requesting, setRequesting] = useState(false);
  const [searching, setSearching] = useState(false);
  const [intent, setIntent] = useState(null); // What the command menu asked the key vault to open

  useEffect(() => {
    const onKey = (e) => {
      if (e.key.toLowerCase() !== "k" || !(e.metaKey || e.ctrlKey)) return;
      e.preventDefault();
      setSearching((now) => !now);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Containment, handshakes and exports all write audit entries, so reload on arrival.
  useEffect(() => { onRefresh(); }, [active.id, onRefresh]);

  const role = user?.role?.toLowerCase();
  const isAdmin = role === "admin" || role === "superadmin";
  const shared = { user, isAdmin, notify, confirm: setConfirm, onRequestAccess: () => setRequesting(true) };

  const leave = () => setConfirm({ title: "Sign out", message: "You will need a new verification code to get back in.", confirmLabel: "Sign out", onConfirm: onLogout });
  const goTo = (id) => { setIntent(null); setMenuOpen(false); onTab(id); };
  const openKeys = (next) => { setIntent({ ...next, at: Date.now() }); onTab("keys"); };
  const pages = [...TABS.map((t) => ({ ...t, run: () => goTo(t.id) })), { id: "docs", label: "Documentation", icon: BookOpen, run: onDocs }, { id: "profile", label: "Your account", icon: CircleUser, run: onProfile }];
  const actions = [
    role !== "auditor" && { id: "issue", label: "Issue a key", icon: Plus, run: () => openKeys({ type: "issue" }) },
    !isAdmin && { id: "request", label: "Request access", icon: Users, run: () => setRequesting(true) },
    { id: "leave", label: "Sign out", icon: LogOut, run: leave },
  ].filter(Boolean);

  const sidebar = (
    <>
      <div className="flex h-16 items-center px-5"><Wordmark /></div>
      <div className="px-3 pb-3">
        <button type="button" onClick={() => { setMenuOpen(false); setSearching(true); }} className="flex h-9 w-full items-center gap-2.5 rounded-lg border border-line bg-card px-2.5 text-sm text-ink-3 transition-colors hover:border-line-strong hover:text-ink-2">
          <Search size={16} strokeWidth={1.5} />Go to<kbd className="ml-auto font-mono text-xs">{SHORTCUT}</kbd>
        </button>
      </div>
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-3" aria-label="Console">
        {TABS.map((t) => <NavRow key={t.id} icon={t.icon} label={t.label} active={t.id === active.id} onClick={() => goTo(t.id)} />)}
        <div className="pt-5"><NavRow icon={BookOpen} label="Documentation" onClick={onDocs} /></div>
      </nav>
      <div className="border-t border-line p-3">
        <button type="button" onClick={onProfile} className="flex w-full items-center gap-3 rounded-lg p-2 text-left transition-colors hover:bg-raised">
          {user?.profilePicture?.trim()
            ? <img src={avatarUrl(user.profilePicture)} alt="" className="size-9 rounded object-cover" />
            : <Face seed={user?.email} className="size-9" />}
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium">{user?.username}</span>
            <span className="block text-[13px] text-ink-3">{user?.role}</span>
          </span>
        </button>
        <NavRow icon={LogOut} label="Sign out" onClick={() => { setMenuOpen(false); leave(); }} />
      </div>
    </>
  );

  return (
    <div className="flex min-h-svh bg-page text-ink">
      <header className="fixed inset-x-0 top-0 z-40 flex h-14 items-center justify-between border-b border-line bg-floor px-4 lg:hidden">
        <Wordmark />
        <div className="flex">
          <button type="button" onClick={() => setSearching(true)} aria-label="Search" className="rounded-lg p-2.5 text-ink-2"><Search size={20} strokeWidth={1.5} /></button>
          <button type="button" onClick={() => setMenuOpen(true)} aria-label="Open menu" className="-mr-2 rounded-lg p-2.5 text-ink-2"><Menu size={20} strokeWidth={1.5} /></button>
        </div>
      </header>
      <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col border-r border-line bg-floor lg:flex">{sidebar}</aside>
      <Drawer.Root open={menuOpen} onOpenChange={setMenuOpen} swipeDirection="left">
        <Drawer.Portal>
          <Drawer.Backdrop className="fixed inset-0 z-50 bg-black/70 transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0" />
          <Drawer.Viewport className="fixed inset-0 z-[51] flex">
            <Drawer.Popup aria-label="Menu" className="flex h-full w-72 max-w-[85vw] translate-x-(--drawer-swipe-movement-x) flex-col border-r border-line bg-floor text-ink outline-none transition-transform duration-300 ease-gate data-ending-style:-translate-x-full data-starting-style:-translate-x-full data-swiping:transition-none">{sidebar}</Drawer.Popup>
          </Drawer.Viewport>
        </Drawer.Portal>
      </Drawer.Root>

      <main className="min-w-0 flex-1 px-4 pt-20 pb-16 sm:px-6 lg:ml-64 lg:px-8 lg:pt-8">
        <div className="mx-auto max-w-[1400px]">
          <div className="mb-8">
            <h1 className="text-[28px] leading-tight heading">{active.label}</h1>
            <p className="mt-1 text-[15px] text-ink-2">{active.note}</p>
          </div>
          {loadError && (
            <div role="alert" className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-hold/40 bg-card px-4 py-3 text-sm">
              {loadError}
              <Button size="sm" onClick={onRefresh}>Try again</Button>
            </div>
          )}
          <div key={active.id} className="animate-fade-in">
            {active.id === "overview" && <OverviewPanel keys={keys} onTab={goTo} />}
            {active.id === "keys" && <KeysPanel key={intent?.at} {...shared} intent={intent} keys={keys} onGenerateKey={onGenerateKey} onRefresh={onRefresh} />}
            {active.id === "threat" && <ThreatIntelView {...shared} keys={keys} onRefresh={onRefresh} />}
            {active.id === "logs" && <LedgerPanel {...shared} logs={logs} onRefresh={onRefresh} />}
            {active.id === "access" && <AccessPanel {...shared} />}
            {active.id === "nhi" && <HandshakePanel />}
          </div>
        </div>
      </main>

      {confirm && <ConfirmModal {...confirm} onCancel={() => setConfirm(null)} />}
      {requesting && <RequestAccessModal notify={notify} onClose={() => setRequesting(false)} />}
      <CommandMenu open={searching} onOpenChange={setSearching} pages={pages} actions={actions} keys={keys} onMachine={(id) => openKeys({ type: "machine", id })} />
      <Toasts />
    </div>
  );
}

function NavRow({ icon, label, active, onClick }) {
  const Icon = icon;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={cn("flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-sm transition-colors", active ? "bg-raised text-ink" : "text-ink-2 hover:bg-raised/60 hover:text-ink")}
    >
      <Icon size={18} strokeWidth={1.5} className={active ? "text-signal" : "text-ink-3"} />
      {label}
    </button>
  );
}
