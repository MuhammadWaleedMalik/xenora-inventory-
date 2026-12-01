"use client";

import {
  ArrowDownLeft, ArrowRight, Bell, Boxes, Check, ChevronRight, CircleAlert,
  Clock3, LogOut, RefreshCw, ScanBarcode, ShieldCheck, X,
  type LucideIcon,
} from "lucide-react";
import {
  useCallback, useEffect, useId, useRef, useState,
  type FormEvent, type InputHTMLAttributes, type ReactNode,
  type SelectHTMLAttributes, type TextareaHTMLAttributes,
} from "react";

import type { components } from "../api/schema";

export type StaffUser = components['schemas']['Staff'];
export type Role = StaffUser['role'];
export type Notice = {
  id: string;
  title?: string;
  body?: string;
  message?: string;
  kind?: string;
  link?: string;
  createdAt?: string;
  orderId?: string;
  sku?: string;
  read?: boolean;
  readAt?: string | null;
};
export type NavItem = { id: string; label: string; icon: LucideIcon; access?: Role[] };

export const roles: Record<Role, string> = {
  main_admin: "Main Admin",
  inventory_manager: "Inventory Manager",
  inventory_staff: "Inventory Staff",
};

export class RequestError extends Error {
  constructor(message: string, public readonly status: number, public readonly code?: string) {
    super(message);
  }
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch("/api/" + path.replace(/^\//, ""), {
    ...init,
    cache: "no-store",
    credentials: "same-origin",
    headers: init.body ? { "Content-Type": "application/json", ...init.headers } : init.headers,
  });

  const content = await response.text();
  let data: unknown;
  try {
    data = content ? JSON.parse(content) : undefined;
  } catch {
    throw new RequestError("The workspace service is temporarily unavailable.", response.status);
  }
  if (!response.ok) {
    const error = data as { message?: string | string[]; error?: string; code?: string } | undefined;
    const message = Array.isArray(error?.message) ? error.message.join(" ") : error?.message;
    throw new RequestError(
      message || error?.error || "The request could not be completed. Try again.",
      response.status,
      error?.code,
    );
  }

  return data as T;
}

export function send<T>(path: string, method: "POST" | "PATCH" | "PUT", body = {}): Promise<T> {
  return api<T>(path, { method, body: JSON.stringify(body) });
}

export function messageFor(error: unknown) {
  if (error instanceof RequestError) return error.message;
  return "The workspace could not be reached. Check your connection and try again.";
}

const currency = new Intl.NumberFormat("en-PK", { maximumFractionDigits: 2 });
const dateTime = new Intl.DateTimeFormat("en-PK", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Karachi",
});

export function money(rupees: number | undefined) {
  return Number.isFinite(rupees) ? "Rs " + currency.format(rupees ?? 0) : "—";
}

export function prettyDate(value?: string | null) {
  if (!value || Number.isNaN(Date.parse(value))) return "—";
  return dateTime.format(new Date(value));
}

export function labelFor(value: string | undefined) {
  if (!value) return "Unknown";
  return value.replaceAll("_", " ").replaceAll("-", " ").replace(/^./, (first) => first.toUpperCase());
}

export function dataList<T>(data: T[] | Record<string, unknown> | undefined, key: string): T[] {
  if (Array.isArray(data)) return data;
  return Array.isArray(data?.[key]) ? data[key] as T[] : [];
}

export function useRemote<T>(path?: string, refreshEvery?: number, refreshKey?: number) {
  const [data, setData] = useState<T>();
  const [failure, setFailure] = useState("");
  const [loading, setLoading] = useState(Boolean(path));
  const request = useRef<AbortController | null>(null);
  const mounted = useRef(true);

  const refresh = useCallback(async () => {
    if (!path) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);

    try {
      const result = await api<T>(path, { signal: controller.signal });
      if (!controller.signal.aborted && mounted.current) {
        setData(result);
        setFailure("");
      }
    } catch (error) {
      if (!controller.signal.aborted && mounted.current) setFailure(messageFor(error));
    } finally {
      if (!controller.signal.aborted && mounted.current) setLoading(false);
    }
  }, [path]);

  useEffect(() => {
    mounted.current = true;
    setData(undefined);
    setFailure("");
    void refresh();

    if (!refreshEvery) {
      return () => { mounted.current = false; request.current?.abort(); };
    }

    const updateWhenVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    const timer = window.setInterval(updateWhenVisible, refreshEvery);
    window.addEventListener("focus", updateWhenVisible);
    window.addEventListener("online", updateWhenVisible);

    return () => {
      mounted.current = false;
      request.current?.abort();
      window.clearInterval(timer);
      window.removeEventListener("focus", updateWhenVisible);
      window.removeEventListener("online", updateWhenVisible);
    };
  }, [refresh, refreshEvery]);

  useEffect(() => {
    if (refreshKey) void refresh();
  }, [refreshKey, refresh]);

  return { data, failure, loading, refresh, update: setData };
}

export function useStockEvents(refresh: () => void, enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    const source = new EventSource("/api/stock/stream");
    let timeout: number | undefined;
    const stockChanged = () => {
      window.clearTimeout(timeout);
      timeout = window.setTimeout(refresh, 110);
    };
    source.addEventListener("stock", stockChanged);
    return () => {
      window.clearTimeout(timeout);
      source.close();
    };
  }, [refresh, enabled]);
}

export function Logo({ name }: { name?: string }) {
  return <div className="op-logo">
    <span className="op-logo-mark" aria-hidden="true"><span /><span /></span>
    <span>Xenora{name && <small>{name}</small>}</span>
  </div>;
}

export function Empty({ icon: Icon = Boxes, title, children }: {
  icon?: LucideIcon;
  title: string;
  children?: ReactNode;
}) {
  return <div className="op-empty">
    <span className="op-empty-icon"><Icon size={23} /></span>
    <strong>{title}</strong>
    {children && <p>{children}</p>}
  </div>;
}

export function LoadState({ loading, failure, retry }: {
  loading: boolean;
  failure?: string;
  retry?: () => void;
}) {
  if (failure) return <div className="op-notice op-notice-error" role="alert">
    <CircleAlert size={18} />
    <span>{failure}</span>
    {retry && <button className="op-button op-button-small" type="button" onClick={retry}>Retry</button>}
  </div>;
  if (loading) return <div className="op-placeholder" role="status">
    <span className="op-spinner" /> Loading workspace data…
  </div>;
  return null;
}

export function Status({ value }: { value: string | undefined }) {
  const normalized = value?.toLowerCase();
  const tone = normalized && [
    "delivered", "approved", "available", "reconciled", "active", "closed", "sellable", "collected", "confirmed", "matched", "published",
  ].includes(normalized) ? "good" : normalized && [
    "exception", "cancelled", "rejected", "paused", "damaged", "failed", "disabled", "mismatch", "missing_order",
  ].includes(normalized) ? "bad" : normalized && [
    "pending", "awaiting_confirmation", "packed", "reserved", "received", "return_requested", "shipped",
    "unreconciled", "requested",
  ].includes(normalized) ? "wait" : "neutral";
  return <span className={"op-status op-status-" + tone}>{labelFor(value)}</span>;
}

export function Metric({ icon: Icon, label, value, detail }: {
  icon: LucideIcon;
  label: string;
  value: ReactNode;
  detail: string;
}) {
  return <article className="op-metric">
    <span className="op-metric-icon"><Icon size={19} /></span>
    <span className="op-metric-value">{value}</span>
    <span className="op-metric-label">{label}</span>
    <span className="op-metric-detail">{detail}</span>
  </article>;
}

export function Heading({ title, detail, actions }: { title: string; detail: string; actions?: ReactNode }) {
  return <div className="op-page-heading">
    <div>
      <h1>{title}</h1>
      <p>{detail}</p>
    </div>
    {actions && <div className="op-actions">{actions}</div>}
  </div>;
}

export function Panel({ title, subtitle, action, children, className = "" }: {
  title?: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return <section className={"op-panel " + className}>
    {(title || subtitle || action) && <header className="op-panel-head">
      <div>{title && <h2>{title}</h2>}{subtitle && <p>{subtitle}</p>}</div>
      {action}
    </header>}
    {children}
  </section>;
}

export function Field({ label, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return <label className="op-field"><span>{label}</span><input {...props} /></label>;
}

export function Select({ label, children, ...props }: SelectHTMLAttributes<HTMLSelectElement> & {
  label: string;
}) {
  return <label className="op-field"><span>{label}</span><select {...props}>{children}</select></label>;
}

export function TextArea({ label, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string }) {
  return <label className="op-field"><span>{label}</span><textarea {...props} /></label>;
}

export function Drawer({ title, detail, onClose, children, closeLabel = "Close panel" }: {
  title: string;
  detail?: string;
  onClose: () => void;
  closeLabel?: string;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const dialogTitle = useId();
  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);

  return <dialog
    ref={dialog}
    className="op-drawer"
    aria-labelledby={dialogTitle}
    onCancel={(event) => { event.preventDefault(); onClose(); }}
    onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
  >
    <div className="op-drawer-inner">
      <header className="op-drawer-head">
        <div><h2 id={dialogTitle}>{title}</h2>{detail && <p>{detail}</p>}</div>
        <button className="op-drawer-close" type="button" onClick={onClose} aria-label={closeLabel} title={closeLabel}><span><X size={15} strokeWidth={2.3} /></span></button>
      </header>
      <div className="op-drawer-content">{children}</div>
    </div>
  </dialog>;
}

export function useAction() {
  const running = useRef(false);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState("");

  const run = async (work: () => Promise<unknown>, success?: () => void) => {
    if (running.current) return;
    running.current = true;
    setPending(true);
    setFailure("");
    try {
      await work();
      success?.();
    } catch (error) {
      setFailure(messageFor(error));
    } finally {
      running.current = false;
      setPending(false);
    }
  };
  return { run, pending, failure };
}

function Login({ onLogin, invitation, completed, activated }: {
  onLogin: (user: StaffUser) => void;
  invitation?: string;
  completed: () => void;
  activated?: boolean;
}) {
  const action = useAction();
  const [challenge, setChallenge] = useState<{email:string;password:string}>();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const credentials = challenge || { email: String(form.get("email")||""), password: String(form.get("password")||"") };
    signIn(credentials, challenge ? String(form.get("code")||"") : undefined);
  }

  function signIn(credentials: {email:string;password:string}, code?:string) {
    void action.run(async () => {
      try {
        const data = await send<{ user: StaffUser }>("auth/login", "POST", {...credentials,code});
        setChallenge(undefined);
        onLogin(data.user);
      } catch (error) {
        if (!code && error instanceof RequestError && error.code === "MFA_REQUIRED") {
          setChallenge(credentials);
          return;
        }
        throw error;
      }
    });
  }

  function activate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void action.run(() => send("auth/activate", "POST", { token: invitation, password: form.get("password") }), completed);
  }

  return <main className="op-login">
    <div className="op-login-story">
      <Logo />
      <div>
        <span className="op-login-emblem"><ScanBarcode size={76} strokeWidth={1.1} /></span>
        <h1>Every pair accounted for.</h1>
        <p>Scan stock, record counter sales, and get online orders ready to ship.</p>
      </div>
    </div>
    <div className="op-login-form-wrap">
      <div className="op-login-form">
        <span className="op-login-access"><ShieldCheck size={17} /> Staff access</span>
        <h2>{invitation ? "Activate your account" : challenge ? "Verify your sign-in" : "Sign in to inventory"}</h2>
        <p>{invitation ? "Set a password to activate your staff invitation." : "Use your Xenora staff account."}</p>
        {activated && <p className="op-notice" role="status">Your account is active. Sign in with your new password.</p>}
        {invitation ? <form className="op-form" onSubmit={activate}>
          <Field label="New password" type="password" name="password" autoComplete="new-password" minLength={12} maxLength={160} required />
          <LoadState loading={false} failure={action.failure} />
          <button className="op-button op-button-primary" type="submit" disabled={action.pending}>
            {action.pending ? "Activating…" : "Activate account"} <ArrowRight size={17} />
          </button>
        </form> : <form onSubmit={submit} className="op-form">
          {challenge ? <>
            <p>Enter the six-digit code for {challenge.email} from your authenticator app.</p>
            <Field label="Authenticator code" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" required autoFocus />
            <button className="op-button" type="button" disabled={action.pending} onClick={()=>setChallenge(undefined)}>Back to sign in</button>
          </> : <>
            <Field label="Email address" type="email" name="email" autoComplete="username" required />
            <Field label="Password" type="password" name="password" autoComplete="current-password" required />
          </>}
          <LoadState loading={false} failure={action.failure} />
          <button className="op-button op-button-primary" type="submit" disabled={action.pending}>
            {action.pending ? "Signing in…" : challenge ? "Verify code" : "Sign in"} <ArrowRight size={17} />
          </button>
        </form>}
      </div>
    </div>
  </main>;
}

function Notifications({ open, onClose, onOpenRecord, feed, admin, page, onPage }: {
  page:number;
  onPage:(page:number)=>void;
  open: boolean;
  onClose: () => void;
  onOpenRecord: (notice: Notice) => void;
  feed: ReturnType<typeof useRemote<Notice[] | { notifications: Notice[] }>>;
  admin: boolean;
}) {
  const action = useAction();
  const [feedback, setFeedback] = useState("");
  if (!open) return null;
  const notices = dataList<Notice>(feed.data, "notifications");

  return <Drawer title="Notifications" detail="Updates that need your attention." onClose={onClose}>
    <LoadState loading={feed.loading && !feed.data} failure={feed.failure} retry={feed.refresh} />
    <LoadState loading={false} failure={action.failure} />
    {feedback && <p className="op-notice" role="status">{feedback}</p>}
    {notices.length === 0 && !feed.loading && !feed.failure && (
      <Empty icon={Bell} title="You're caught up">New operational alerts appear here.</Empty>
    )}
    {notices.map((notice) => <article className="op-notification" key={notice.id}>
      <div className="op-notification-copy">
        <span className={"op-notification-dot" + (notice.read || notice.readAt ? " seen" : "")} />
        <div>
          <h3>{notice.title || labelFor(notice.kind) || "Workspace update"}</h3>
          <p>{notice.body || notice.message}</p>
          {notice.createdAt && <small>{prettyDate(notice.createdAt)}</small>}
        </div>
      </div>
      <div className="op-actions">
        {!(notice.read || notice.readAt) && <button className="op-button op-button-small" type="button"
          disabled={action.pending}
          onClick={() => { void action.run(() => send(`notifications/${notice.id}`, "PATCH", { read: true }), feed.refresh); }}>
          <Check size={15} /> Mark read
        </button>}
        {(notice.orderId || notice.sku || notice.link) && <button className="op-button op-button-small" type="button" onClick={() => {
          onClose();
          onOpenRecord(notice);
        }}>Open record <ArrowRight size={14} /></button>}
      </div>
    </article>)}
    <Pager page={page} count={notices.length} onPage={onPage} />
    {admin && <div className="op-form-actions"><button className="op-button op-button-small" type="button" disabled={action.pending}
      onClick={() => { void action.run(() => send("notifications/replay", "POST"), () => {
        setFeedback("Failed notifications queued for replay.");
        void feed.refresh();
      }); }}>
      <RefreshCw size={15} /> Replay failed notifications
    </button></div>}
  </Drawer>;
}

function MultiFactorSetup({ complete }: { complete: () => void }) {
  const [setup, setSetup] = useState<{ secret: string; uri: string }>();
  const action = useAction();

  function start() {
    void action.run(async () => {
      setSetup(await send<{ secret: string; uri: string }>("auth/mfa/setup", "POST"));
    });
  }

  function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = new FormData(event.currentTarget).get("code");
    void action.run(() => send("auth/mfa/enable", "POST", { code }), complete);
  }

  return <div className="op-form">
    <p>Link your authenticator app to protect access to shop operations.</p>
    <LoadState loading={false} failure={action.failure} />
    {!setup ? <button className="op-button op-button-primary" type="button" onClick={start} disabled={action.pending}>
      <ShieldCheck size={17} /> {action.pending ? "Preparing setup…" : "Set up authenticator"}
    </button> : <>
      <div className="op-notice">
        <ShieldCheck size={19} />
        <div><p>Add a time-based account for Xenora and enter this setup key.</p><code>{setup.secret}</code></div>
      </div>
      <a className="op-button" href={setup.uri}>Open authenticator <ArrowRight size={17} /></a>
      <form className="op-form" onSubmit={verify}>
        <Field label="Authenticator code" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" required />
        <button className="op-button op-button-primary" type="submit" disabled={action.pending}>
          {action.pending ? "Verifying…" : "Enable two-step sign-in"} <Check size={17} />
        </button>
      </form>
    </>}
  </div>;
}

export type WorkspaceContext = {
  user: StaffUser;
  view: string;
  record: string;
  navigate: (view: string, record?: string) => void;
  updated: number;
};

export function Workspace({ navigation, children, onNotice }: {
  navigation: NavItem[];
  children: (context: WorkspaceContext) => ReactNode;
  onNotice: (notice: Notice, navigate: WorkspaceContext["navigate"]) => void;
}) {
  const [user, setUser] = useState<StaffUser | null>();
  const [loginFailure, setLoginFailure] = useState("");
  const [view, setView] = useState(navigation[0].id);
  const [record, setRecord] = useState("");
  const [invitation, setInvitation] = useState("");
  const [activated, setActivated] = useState(false);
  const [alerts, setAlerts] = useState(false);
  const [alertPage,setAlertPage]=useState(1);
  const [security, setSecurity] = useState(false);
  const [updated, setUpdated] = useState(0);
  const alertsFeed = useRemote<Notice[] | { notifications: Notice[] }>(
    user && !user.mfaEnrollmentRequired ? "notifications?page="+alertPage : undefined,
    30_000,
  );
  const logout = useAction();

  const session = useCallback(async () => {
    try {
      const data = await api<{ user: StaffUser }>("auth/me");
      setUser(data.user ?? null);
      setLoginFailure("");
    } catch (error) {
      if (error instanceof RequestError && error.status === 401) setUser(null);
      else {
        setLoginFailure(messageFor(error));
        setUser(null);
      }
    }
  }, []);

  useEffect(() => { void session(); }, [session]);

  useEffect(() => {
    const updateFromHash = () => {
      const [next, key] = window.location.hash.slice(1).split("/");
      if (next === "workspace-main") return;
      setInvitation(next === "invite" && key && /^[A-Za-z0-9_-]{40,120}$/.test(key) ? key : "");
      setView(navigation.some((item) => item.id === next) ? next : navigation[0].id);
      try { setRecord(key ? decodeURIComponent(key) : ""); }
      catch { setRecord(""); }
    };
    updateFromHash();
    window.addEventListener("hashchange", updateFromHash);
    return () => window.removeEventListener("hashchange", updateFromHash);
  }, [navigation]);

  const navigate = useCallback((next: string, key = "") => {
    setView(next);
    setRecord(key);
    const hash = "#" + next + (key ? "/" + encodeURIComponent(key) : "");
    if (window.location.hash !== hash) window.location.hash = hash;
  }, []);

  const section = navigation.find((item) => item.id === view);
  const alertCount = dataList<Notice>(alertsFeed.data, "notifications").filter((notice) => !notice.read && !notice.readAt).length;
  if (user === undefined) return <div className="op-boot"><Logo name="Inventory" /><LoadState loading /></div>;
  if (invitation) return <Login invitation={invitation} completed={() => {
    setActivated(true);
    setInvitation("");
    setUser(null);
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
  }} onLogin={(account) => setUser(account)} />;
  if (!user) return <>
    {loginFailure && <div className="op-login-error"><LoadState loading={false} failure={loginFailure} retry={() => void session()} /></div>}
    <Login activated={activated} completed={() => {}} onLogin={(account) => {
      setUser(account); setLoginFailure(""); setActivated(false);
    }} />
  </>;

  function signOut() {
    void logout.run(() => send("auth/logout", "POST"), () => {
      setAlerts(false);
      setSecurity(false);
      setUser(null);
    });
  }

  if (user.mfaEnrollmentRequired) {
    return <main className="op-boot">
      <Logo name="Inventory" />
      <Panel title="Secure your staff account" subtitle="Two-step sign-in is required for this workspace.">
        <div className="op-panel-pad"><MultiFactorSetup complete={() => { void session(); }} /></div>
      </Panel>
      <button className="op-button" type="button" onClick={signOut}><LogOut size={16} /> Sign out</button>
    </main>;
  }

  return <div className="op-shell">
    <a href="#workspace-main" className="op-skip">Skip to workspace</a>
    <aside className="op-sidebar">
      <a className="op-home-link" href={"#" + navigation[0].id} aria-label="Inventory home"><Logo name="Inventory" /></a>
      <nav className="op-nav" aria-label="Inventory sections">
        {navigation.filter((item) => !item.access || item.access.includes(user.role)).map(({ id, label, icon: Icon }) => (
          <a key={id} href={"#" + id} aria-current={view === id ? "page" : undefined}>
            <Icon size={19} /><span>{label}</span>{view === id && <ChevronRight className="op-nav-current" size={15} />}
          </a>
        ))}
      </nav>
      <div className="op-sidebar-footer">
        <span className="op-avatar" aria-hidden="true">{user.name.charAt(0).toUpperCase()}</span>
        <div><strong>{user.name}</strong><small>{roles[user.role]}</small></div>
        <button className="op-icon-button" type="button" title="Sign out" aria-label="Sign out" onClick={signOut} disabled={logout.pending}><LogOut size={17} /></button>
      </div>
    </aside>
    <div className="op-body">
      <header className="op-topbar">
        <div className="op-breadcrumb"><span>Inventory</span><ChevronRight size={16} /><strong>{section?.label}</strong></div>
        <div className="op-top-actions">
          {!user.mfaEnabled && <button className="op-icon-button" title="Configure account security" aria-label="Configure account security"
            type="button" onClick={() => setSecurity(true)}><ShieldCheck size={18} /></button>}
          <button className="op-icon-button" title="Refresh this view" aria-label="Refresh this view" type="button" onClick={() => setUpdated((current) => current + 1)}><RefreshCw size={18} /></button>
          <button className="op-icon-button op-bell" title="Notifications" aria-label={alertCount ? `Notifications, ${alertCount} unread` : "Notifications"} type="button"
            onClick={() => { setAlerts(true); void alertsFeed.refresh(); }}>
            <Bell size={19} />{alertCount > 0 && <span>{alertCount > 9 ? "9+" : alertCount}</span>}
          </button>
          <button className="op-icon-button op-mobile-logout" type="button" title="Sign out" aria-label="Sign out" onClick={signOut} disabled={logout.pending}><LogOut size={17} /></button>
        </div>
      </header>
      <main className="op-main" id="workspace-main" tabIndex={-1}>
        <LoadState loading={false} failure={logout.failure} />
        {children({ user, view, record, navigate, updated })}
      </main>
    </div>
    <Notifications page={alertPage} onPage={setAlertPage} open={alerts} onClose={() => setAlerts(false)} feed={alertsFeed} admin={user.role === "main_admin"}
      onOpenRecord={(notice) => onNotice(notice, navigate)} />
    {security && <Drawer title="Account security" detail="Enable two-step sign-in for your staff account." onClose={() => setSecurity(false)}>
      <MultiFactorSetup complete={() => { setSecurity(false); void session(); }} />
    </Drawer>}
  </div>;
}

export function Timeline({ events }: { events: {
  id?: string;
  type?: string;
  action?: string;
  message?: string;
  note?: string;
  createdAt?: string;
  at?: string;
  actor?: { name?: string } | string;
}[] }) {
  if (!events.length) return <Empty icon={Clock3} title="No activity recorded yet" />;
  return <ol className="op-timeline">
    {events.map((event, index) => <li key={event.id ?? index}>
      <span className="op-timeline-icon"><ArrowDownLeft size={15} /></span>
      <div><strong>{labelFor(event.action || event.type)}</strong>
        {(event.note || event.message) && <p>{event.note || event.message}</p>}
        <small>{prettyDate(event.createdAt || event.at)}{event.actor && " · " + (typeof event.actor === "string" ? event.actor : event.actor.name)}</small>
      </div>
    </li>)}
  </ol>;
}


export function Pager({page,count,limit=24,onPage}:{page:number;count:number;limit?:number;onPage:(page:number)=>void}) {
  return <nav className="op-panel-pad op-pills" aria-label="Result pages">
    <button className="op-button" type="button" disabled={page===1} onClick={()=>onPage(page-1)}>Previous</button>
    <span>Page {page}</span>
    <button className="op-button" type="button" disabled={count<limit} onClick={()=>onPage(page+1)}>Next</button>
  </nav>;
}
