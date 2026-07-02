import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { api, getToken, setToken, clearToken } from "./api.js";

/* ============================================================================
   CleanProof — proof-of-work reports for professional cleaners
   React client backed by the CleanProof API (see ../server).
   Demo mode keeps everything in memory so the app can be explored
   without an account.
============================================================================ */

/* Drafts stay on-device until "Save & finish" posts them to the API. */
const KD = "cleanproof:v1:draft";
const draftStore = {
  get() { try { const v = localStorage.getItem(KD); return v ? JSON.parse(v) : null; } catch { return null; } },
  set(v) { try { localStorage.setItem(KD, JSON.stringify(v)); } catch {} },
  del() { try { localStorage.removeItem(KD); } catch {} },
};

/* ------------------------------- catalog ---------------------------------- */
const CLEANING_TYPES = ["Regular cleaning", "Airbnb turnover", "Deep cleaning", "Move-in cleaning", "Move-out cleaning", "Office cleaning", "Custom"];

const ROOMS = [
  { key: "kitchen", name: "Kitchen", emoji: "🍳" },
  { key: "living", name: "Living room", emoji: "🛋️" },
  { key: "bedroom", name: "Bedroom", emoji: "🛏️" },
  { key: "bathroom", name: "Bathroom", emoji: "🚿" },
  { key: "hallway", name: "Hallway", emoji: "🚪" },
  { key: "balcony", name: "Balcony", emoji: "🌿" },
  { key: "garden", name: "Garden", emoji: "🌳" },
  { key: "office", name: "Office", emoji: "💼" },
  { key: "other", name: "Other", emoji: "✨" },
];

const TASKS = {
  kitchen: ["Surfaces cleaned", "Sink cleaned", "Hob cleaned", "Floor cleaned", "Rubbish removed", "Appliances checked", "Supplies replaced"],
  bathroom: ["Toilet cleaned", "Shower or bath cleaned", "Sink cleaned", "Mirror cleaned", "Floor cleaned", "Towels replaced", "Toiletries replaced"],
  bedroom: ["Bed made / linens changed", "Surfaces dusted", "Floor cleaned", "Mirrors cleaned", "Rubbish removed", "Wardrobe tidied"],
  living: ["Surfaces dusted", "Floor vacuumed", "Cushions arranged", "Rubbish removed", "Glass & windows wiped", "Electronics wiped"],
  hallway: ["Floor cleaned", "Surfaces dusted", "Mirrors cleaned", "Mats & shoes tidied"],
  balcony: ["Floor swept", "Furniture wiped", "Railings wiped", "Rubbish removed"],
  garden: ["Rubbish removed", "Furniture wiped", "Paths swept"],
  office: ["Desks cleaned", "Floor cleaned", "Bins emptied", "Surfaces dusted", "Supplies restocked"],
  other: ["Cleaned", "Tidied", "Floor cleaned", "Rubbish removed"],
};

const ISSUE_TYPES = ["Damage found", "Maintenance issue", "Missing item", "Low supplies", "Item left by guest", "Cleaning could not be completed", "General note"];
const SEVERITIES = [
  { key: "info", label: "Information only" },
  { key: "attn", label: "Attention needed" },
  { key: "urgent", label: "Urgent" },
];

/* ------------------------------- helpers ---------------------------------- */
const uid = (p = "id") => `${p}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
const todayISO = () => new Date().toISOString().slice(0, 10);

function fmtDate(iso) {
  if (!iso) return "—";
  try { return new Date(iso + "T00:00:00").toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }); }
  catch { return iso; }
}
function duration(start, finish) {
  if (!start || !finish) return "—";
  const [sh, sm] = start.split(":").map(Number);
  const [fh, fm] = finish.split(":").map(Number);
  let mins = fh * 60 + fm - (sh * 60 + sm);
  if (mins < 0) mins += 24 * 60;
  const h = Math.floor(mins / 60), m = mins % 60;
  return `${h ? h + "h " : ""}${m}m`;
}
function roomLabel(t, custom) { return t === "Custom" && custom ? custom : t; }

/* placeholder image as an SVG data URI (no network needed) */
function ph(room, phase) {
  const after = phase === "after";
  const a = after ? "#e8fbf4" : "#efece6";
  const b = after ? "#bff0e2" : "#ddd6ca";
  const floor = after ? "#8fe3cf" : "#c9bfad";
  const wall = after ? "#d6f6ec" : "#e6e0d5";
  const label = phase.toUpperCase();
  const chip = after ? "#0b7a75" : "#8a7f6b";
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 400 300'>
  <defs><linearGradient id='g' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='${a}'/><stop offset='1' stop-color='${b}'/></linearGradient></defs>
  <rect width='400' height='300' fill='url(#g)'/>
  <rect x='0' y='210' width='400' height='90' fill='${floor}' opacity='0.7'/>
  <rect x='40' y='120' width='120' height='90' fill='${wall}' stroke='${chip}' stroke-opacity='0.25'/>
  <rect x='250' y='90' width='110' height='120' fill='${wall}' stroke='${chip}' stroke-opacity='0.25'/>
  <circle cx='205' cy='70' r='22' fill='${wall}'/>
  <text x='24' y='42' font-family='monospace' font-size='19' font-weight='700' fill='${chip}'>${label}</text>
  <text x='24' y='64' font-family='sans-serif' font-size='13' fill='${chip}' opacity='0.75'>${room}</text>
  ${after ? "<text x='330' y='40' font-size='26'>✨</text>" : "<text x='330' y='40' font-size='22' opacity='0.5'>·</text>"}
</svg>`;
  return "data:image/svg+xml," + encodeURIComponent(svg);
}

/* compress a camera/file image to a small JPEG data URL */
function compress(file, max = 1200, q = 0.6) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        let { width: w, height: h } = img;
        if (w > h && w > max) { h = Math.round((h * max) / w); w = max; }
        else if (h > max) { w = Math.round((w * max) / h); h = max; }
        const c = document.createElement("canvas");
        c.width = w; c.height = h;
        c.getContext("2d").drawImage(img, 0, 0, w, h);
        try { resolve(c.toDataURL("image/jpeg", q)); } catch { resolve(reader.result); }
      };
      img.onerror = () => resolve(reader.result);
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

/* ------------------------------- demo data -------------------------------- */
function demoReport() {
  const mk = (room, tasks, done) => ({
    id: uid("rm"), key: room.key, name: room.name, emoji: room.emoji,
    tasks: TASKS[room.key].map((t, i) => ({ id: uid("t"), label: t, done: done.includes(i) })),
    photos: tasks ? [
      { id: uid("p"), phase: "before", src: ph(room.name, "before"), caption: "On arrival" },
      { id: uid("p"), phase: "after", src: ph(room.name, "after"), caption: "After cleaning" },
    ] : [],
  });
  const kitchen = mk(ROOMS[0], true, [0, 1, 2, 3, 4, 5, 6]);
  const living = mk(ROOMS[1], true, [0, 1, 2, 3, 4]);
  const bath = mk(ROOMS[3], true, [0, 1, 2, 3, 4, 5, 6]);
  return {
    id: uid("rep"), createdAt: Date.now(), status: "complete", demo: true,
    publicEnabled: true, publicId: uid("pub"),
    property: {
      name: "Marina Loft · 14 Passeig del Mar, Apt 3B",
      client: "Coastal Stays (Airbnb host)",
      cleaner: "Ana Reyes",
      company: "SparkleShift Cleaning",
      logo: "",
      date: todayISO(),
      start: "10:00", finish: "13:20",
      type: "Airbnb turnover", customType: "",
    },
    rooms: [kitchen, living, bath],
    issues: [
      { id: uid("i"), type: "Maintenance issue", severity: "attn", room: "Bathroom", description: "Shower head is loose and drips slightly. Recommend a plumber before next guest.", photo: ph("Bathroom", "before") },
      { id: uid("i"), type: "Low supplies", severity: "info", room: "Kitchen", description: "Only 1 dishwasher tablet and 2 bin bags left. Restock before next turnover.", photo: "" },
    ],
    comments: "Property left guest-ready. Extra time spent de-scaling the shower glass. Balcony not accessed (locked).",
    confirmName: "Ana Reyes",
    signature: "",
  };
}

/* ============================================================================
   APP
============================================================================ */
export default function App() {
  const [ready, setReady] = useState(false);
  const [view, setView] = useState({ name: "landing" });
  const [user, setUser] = useState(null);
  const [demo, setDemo] = useState(false);
  const [publicView, setPublicView] = useState(null);
  const [plan, setPlan] = useState("free");
  const [accent, setAccent] = useState("#0b7a75");
  const [reports, setReports] = useState([]);
  const [properties, setProperties] = useState([]);
  const [draft, setDraft] = useState(null);
  const [step, setStep] = useState(0);
  const [toast, setToast] = useState(null);
  const [authOpen, setAuthOpen] = useState(false);

  const notify = useCallback((msg) => { setToast(msg); }, []);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 2600); return () => clearTimeout(t); }, [toast]);

  /* ---- account loading ---- */
  const loadAccount = useCallback(async () => {
    const { user: u } = await api("GET", "/api/me");
    setUser(u); setPlan(u.plan); setAccent(u.accent);
    const { reports: reps } = await api("GET", "/api/reports");
    setReports(reps);
    if (u.plan === "pro") {
      const { properties: props } = await api("GET", "/api/properties");
      setProperties(props);
    } else {
      setProperties([]);
    }
    return u;
  }, []);

  /* ---- load: public share route first, then session restore ---- */
  useEffect(() => {
    (async () => {
      const m = window.location.hash.match(/^#\/r\/([\w-]+)/);
      if (m) {
        try {
          const { report, branding } = await api("GET", `/api/public/reports/${m[1]}`);
          setPublicView({ report, branding });
        } catch {
          setPublicView({ missing: true });
        }
        setView({ name: "public" });
        setReady(true);
        return;
      }
      if (getToken()) {
        try {
          await loadAccount();
          const d = draftStore.get(); if (d) setDraft(d);
          setView({ name: "dashboard" });
        } catch (err) {
          if (err.status === 401) clearToken();
        }
      }
      setReady(true);
    })();
  }, [loadAccount]);

  /* draft autosave (on-device until saved to the API) */
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => { draft ? draftStore.set(draft) : draftStore.del(); }, 500);
    return () => clearTimeout(t);
  }, [draft, ready]);

  const patchDraft = useCallback((fn) => setDraft((d) => (d ? fn(structuredCloneSafe(d)) : d)), []);

  /* ---- report ops ---- */
  const saveReport = useCallback(async (rep) => {
    if (demo) {
      const clean = { ...rep, id: rep.id || uid("rep"), publicId: rep.publicId || uid("pub"), createdAt: rep.createdAt || Date.now(), status: "complete" };
      setReports((rs) => [clean, ...rs.filter((r) => r.id !== clean.id)]);
      return clean;
    }
    const { report } = rep.id
      ? await api("PUT", `/api/reports/${rep.id}`, { ...rep, status: "complete" })
      : await api("POST", "/api/reports", { ...rep, status: "complete" });
    setReports((rs) => [report, ...rs.filter((r) => r.id !== report.id)].sort((a, b) => b.createdAt - a.createdAt));
    return report;
  }, [demo]);

  const deleteReport = useCallback(async (id) => {
    try {
      if (!demo) await api("DELETE", `/api/reports/${id}`);
      setReports((rs) => rs.filter((r) => r.id !== id));
      notify("Report deleted");
    } catch (err) { notify(err.message); }
  }, [demo, notify]);

  const toggleShare = useCallback(async (rep, enabled) => {
    if (!demo) await api("PATCH", `/api/reports/${rep.id}/sharing`, { enabled });
    setReports((rs) => rs.map((r) => (r.id === rep.id ? { ...r, publicEnabled: enabled } : r)));
  }, [demo]);

  /* ---- wizard control ---- */
  const startNew = useCallback(() => {
    if (plan === "free" && reportsThisMonth(reports) >= 3) { setView({ name: "pricing", reason: "limit" }); return; }
    const nd = {
      id: null, createdAt: Date.now(), status: "draft",
      publicEnabled: false, publicId: "",
      property: {
        name: "", client: "", cleaner: user?.name || "", company: user?.company || "",
        logo: "", date: todayISO(), start: "", finish: "", type: "Regular cleaning", customType: "",
      },
      rooms: [], issues: [], comments: "", confirmName: user?.name || "", signature: "",
    };
    setDraft(nd); setStep(0); setView({ name: "wizard" });
  }, [plan, reports, user]);

  const editReport = useCallback((rep) => { setDraft(structuredCloneSafe(rep)); setStep(0); setView({ name: "wizard" }); }, []);

  const finishWizard = useCallback(async () => {
    try {
      const saved = await saveReport(draft);
      setDraft(null); draftStore.del();
      setView({ name: "report", id: saved.id });
      notify("Report saved");
    } catch (err) {
      if (err.code === "report_limit") { setView({ name: "pricing", reason: "limit" }); return; }
      notify(err.message);
    }
  }, [draft, saveReport, notify]);

  /* ---- auth ---- */
  const handleAuth = useCallback(async (mode, f) => {
    const { token, user: u } = mode === "signup"
      ? await api("POST", "/api/auth/signup", { name: f.name, email: f.email, company: f.company, password: f.password })
      : await api("POST", "/api/auth/login", { email: f.email, password: f.password });
    setToken(token);
    setDemo(false);
    await loadAccount();
    setAuthOpen(false);
    setView({ name: "dashboard" });
    notify(`Welcome, ${(u.name || "there").split(" ")[0]}`);
  }, [loadAccount, notify]);

  const guest = useCallback(() => {
    setDemo(true);
    setUser(null); setPlan("free"); setAccent("#0b7a75");
    setReports([demoReport()]); setProperties([]);
    setAuthOpen(false); setView({ name: "dashboard" });
    notify("Demo mode — nothing is saved");
  }, [notify]);

  const signOut = useCallback(() => {
    clearToken(); draftStore.del();
    setUser(null); setDemo(false); setPlan("free"); setAccent("#0b7a75");
    setReports([]); setProperties([]); setDraft(null);
    setView({ name: "landing" }); notify("Signed out");
  }, [notify]);

  /* ---- plan (billing endpoints are a Stripe stub for now) ---- */
  const upgrade = useCallback(async () => {
    try {
      if (!demo && user) { await api("POST", "/api/billing/upgrade"); await loadAccount(); }
      else setPlan("pro");
      setView({ name: "dashboard" }); notify("Upgraded to Professional");
    } catch (err) { notify(err.message); }
  }, [demo, user, loadAccount, notify]);

  const downgrade = useCallback(async () => {
    try {
      if (!demo && user) { await api("POST", "/api/billing/downgrade"); await loadAccount(); }
      else setPlan("free");
      notify("Switched to Free");
    } catch (err) { notify(err.message); }
  }, [demo, user, loadAccount, notify]);

  const setAccentColor = useCallback(async (c) => {
    try {
      if (!demo && user) await api("PATCH", "/api/me", { accent: c });
      setAccent(c);
    } catch (err) { notify(err.message); }
  }, [demo, user, notify]);

  /* ---- saved properties (Professional) ---- */
  const saveProperty = useCallback(async (p) => {
    try {
      if (demo || !user) { setProperties((ps) => [{ id: uid("prop"), ...p }, ...ps]); notify("Property saved"); return; }
      const { property } = await api("POST", "/api/properties", p);
      setProperties((ps) => [property, ...ps]);
      notify("Property saved");
    } catch (err) { notify(err.message); }
  }, [demo, user, notify]);

  const brand = { "--brand": accent, "--brand-ink": accent };

  if (!ready) return <div style={{ ...brand }} className="cp-app cp-loading"><style>{CSS}</style><div className="spin" /></div>;

  if (view.name === "public") {
    const pubAccent = publicView?.branding?.accent || accent;
    return (
      <div className="cp-app" style={{ "--brand": pubAccent, "--brand-ink": pubAccent }}>
        <style>{CSS}</style>
        <PublicReport data={publicView} />
      </div>
    );
  }

  const current = reports.find((r) => view.id && r.id === view.id) || null;

  return (
    <div className="cp-app" style={brand}>
      <style>{CSS}</style>

      {view.name === "landing" && (
        <Landing
          onStart={() => { if (!user) setAuthOpen(true); else startNew(); }}
          onDemo={guest}
          onLogin={() => setAuthOpen(true)}
          onPricing={() => setView({ name: "pricing" })}
        />
      )}

      {["dashboard", "wizard", "report", "pricing"].includes(view.name) && (
        <div className="cp-shell">
          <TopBar
            user={user}
            plan={plan}
            onHome={() => setView({ name: "dashboard" })}
            onPricing={() => setView({ name: "pricing" })}
            onSignOut={signOut}
            onSignIn={() => setAuthOpen(true)}
          />

          {view.name === "dashboard" && (
            <Dashboard
              reports={reports} plan={plan}
              onNew={startNew}
              onOpen={(id) => setView({ name: "report", id })}
              onDelete={deleteReport}
              onEdit={editReport}
            />
          )}

          {view.name === "wizard" && draft && (
            <Wizard
              draft={draft} step={step} plan={plan} accent={accent}
              properties={properties}
              setStep={setStep}
              patch={patchDraft}
              onCancel={() => { setView({ name: "dashboard" }); }}
              onFinish={finishWizard}
              onSaveProperty={saveProperty}
              onLoadProperty={(p) => patchDraft((d) => { d.property = { ...d.property, name: p.name, client: p.client, type: p.type || d.property.type }; if (p.defaultRooms) d.rooms = p.defaultRooms; return d; })}
              notify={notify}
            />
          )}

          {view.name === "report" && current && (
            <ReportView
              report={current} plan={plan} accent={accent}
              onBack={() => setView({ name: "dashboard" })}
              onEdit={() => editReport(current)}
              onToggleShare={toggleShare}
              notify={notify}
            />
          )}

          {view.name === "pricing" && (
            <Pricing
              plan={plan} accent={accent} reason={view.reason}
              onUpgrade={upgrade}
              onDowngrade={downgrade}
              onAccent={setAccentColor}
              onBack={() => setView({ name: "dashboard" })}
            />
          )}
        </div>
      )}

      {authOpen && <AuthModal onClose={() => setAuthOpen(false)} onAuth={handleAuth} onDemo={() => { setAuthOpen(false); guest(); }} notify={notify} />}

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}

function structuredCloneSafe(o) { try { return structuredClone(o); } catch { return JSON.parse(JSON.stringify(o)); } }
function reportsThisMonth(reports) {
  const now = new Date(); const m = now.getMonth(), y = now.getFullYear();
  return reports.filter((r) => { const d = new Date(r.createdAt); return d.getMonth() === m && d.getFullYear() === y; }).length;
}

/* ============================================================================
   TOP BAR
============================================================================ */
function TopBar({ user, plan, onHome, onPricing, onSignOut, onSignIn }) {
  const [open, setOpen] = useState(false);
  return (
    <header className="topbar cp-no-print">
      <button className="brandmark" onClick={onHome} aria-label="CleanProof home">
        <Logo />
        <span className="brandname">CleanProof</span>
      </button>
      <div className="topbar-right">
        <span className={`plan-pill ${plan}`}>{plan === "pro" ? "Professional" : "Free"}</span>
        <button className="avatar" onClick={() => setOpen((v) => !v)} aria-label="Account">
          {(user?.name || "G").slice(0, 1).toUpperCase()}
        </button>
        {open && (
          <>
            <div className="sheet-scrim" onClick={() => setOpen(false)} />
            <div className="menu">
              <div className="menu-head">
                <strong>{user?.name || "Guest"}</strong>
                <span>{user?.email || "Demo mode"}</span>
              </div>
              <button onClick={() => { setOpen(false); onHome(); }}><Icon n="home" />Dashboard</button>
              <button onClick={() => { setOpen(false); onPricing(); }}><Icon n="star" />Plans & billing</button>
              {user
                ? <button onClick={() => { setOpen(false); onSignOut(); }}><Icon n="logout" />Sign out</button>
                : <button onClick={() => { setOpen(false); onSignIn(); }}><Icon n="user" />Sign in</button>}
            </div>
          </>
        )}
      </div>
    </header>
  );
}

/* ============================================================================
   LANDING
============================================================================ */
function Landing({ onStart, onDemo, onLogin, onPricing }) {
  return (
    <div className="landing">
      <header className="ln-nav">
        <div className="brandmark"><Logo /><span className="brandname">CleanProof</span></div>
        <nav>
          <a href="#how">How it works</a>
          <a href="#pricing" onClick={(e) => { e.preventDefault(); onPricing(); }}>Pricing</a>
          <a href="#faq">FAQ</a>
          <button className="btn btn-ghost sm" onClick={onLogin}>Sign in</button>
        </nav>
      </header>

      <section className="hero">
        <div className="hero-copy">
          <span className="eyebrow">Proof of work for cleaners</span>
          <h1>Professional cleaning reports in minutes.</h1>
          <p className="lede">Document completed work, share before-and-after photos, and keep property owners informed — right from your phone.</p>
          <div className="hero-cta">
            <button className="btn btn-primary lg" onClick={onStart}>Create a free report</button>
            <button className="btn btn-ghost lg" onClick={onDemo}>View the demo</button>
          </div>
          <p className="hero-sub"><Icon n="lock" /> Private property photos. No card required.</p>
        </div>
        <div className="hero-visual">
          <BeforeAfterSlider />
          <div className="proof-tag"><Icon n="seal" /> Verified clean · {fmtDate(todayISO())}</div>
        </div>
      </section>

      <section className="trust">
        {["Prove work was completed", "Reduce disputes", "Report damage immediately", "Win repeat business"].map((t) => (
          <div key={t} className="trust-item"><Icon n="check" />{t}</div>
        ))}
      </section>

      <section id="how" className="ln-section">
        <h2 className="sec-title">From finished clean to sent report in six taps</h2>
        <div className="steps-row">
          {[
            ["Property", "Client, address, times & cleaning type"],
            ["Rooms", "Pick the areas you cleaned"],
            ["Checklist", "Tick off completed tasks"],
            ["Photos", "Before & after, straight from the camera"],
            ["Issues", "Flag damage, low supplies or notes"],
            ["Send", "PDF, link, WhatsApp or email"],
          ].map(([t, d], i) => (
            <div key={t} className="how-card">
              <span className="how-num">{String(i + 1).padStart(2, "0")}</span>
              <strong>{t}</strong><span>{d}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="ln-section example">
        <div className="example-copy">
          <span className="eyebrow">Example report</span>
          <h2 className="sec-title left">A report an owner actually trusts</h2>
          <p>Every report pairs your checklist with timestamped before-and-after photos and any issues found — so there's no argument about what was done.</p>
          <ul className="tick-list">
            <li><Icon n="check" />Your logo and company name</li>
            <li><Icon n="check" />Side-by-side before & after</li>
            <li><Icon n="check" />Duration, checklist and cleaner confirmation</li>
          </ul>
          <button className="btn btn-primary" onClick={onDemo}>Open the example</button>
        </div>
        <div className="example-doc"><MiniReport /></div>
      </section>

      <section id="pricing" className="ln-section">
        <h2 className="sec-title">Simple pricing</h2>
        <div className="price-row">
          <PlanCard title="Free" price="€0" tagline="For getting started"
            features={["Up to 3 reports / month", "Before & after photos", "PDF & shareable link", "CleanProof branding"]}
            cta="Create a free report" onClick={onStart} />
          <PlanCard title="Professional" price="€14.99" per="/month" featured tagline="For working cleaners & companies"
            features={["Unlimited reports", "Your logo, no CleanProof branding", "Custom report colours", "Unlimited photo uploads", "Saved properties & checklists"]}
            cta="Go Professional" onClick={onPricing} />
        </div>
      </section>

      <section id="faq" className="ln-section faq">
        <h2 className="sec-title">Questions</h2>
        {[
          ["Do I need to install anything?", "No. CleanProof runs in your phone browser and can be added to your home screen like an app."],
          ["Are the property photos private?", "Yes. Reports are private to your account. You choose when to share a view-only link, and you can disable it anytime."],
          ["Can I send reports to Airbnb hosts?", "Yes — export a PDF or send a view-only link through WhatsApp or email in one tap."],
          ["What happens to my data if I leave?", "You can permanently delete any report, or your whole account and its data, whenever you want."],
        ].map(([q, a]) => <FAQ key={q} q={q} a={a} />)}
      </section>

      <footer className="ln-footer">
        <div className="brandmark"><Logo /><span className="brandname">CleanProof</span></div>
        <p>Proof-of-work cleaning reports. © {new Date().getFullYear()}</p>
      </footer>
    </div>
  );
}

function BeforeAfterSlider() {
  const [pos, setPos] = useState(52);
  const ref = useRef(null);
  const drag = (clientX) => {
    const r = ref.current.getBoundingClientRect();
    setPos(Math.max(4, Math.min(96, ((clientX - r.left) / r.width) * 100)));
  };
  return (
    <div className="ba-slider" ref={ref}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag(e.clientX); }}
      onPointerMove={(e) => { if (e.buttons) drag(e.clientX); }}>
      <img className="ba-img" src={ph("Kitchen", "after")} alt="After cleaning" draggable={false} />
      <img className="ba-img ba-before" style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }} src={ph("Kitchen", "before")} alt="Before cleaning" draggable={false} />
      <span className="ba-label before">Before</span>
      <span className="ba-label after">After</span>
      <div className="ba-handle" style={{ left: pos + "%" }}><span>‹ ›</span></div>
    </div>
  );
}

function PlanCard({ title, price, per, tagline, features, cta, featured, onClick }) {
  return (
    <div className={`plan-card ${featured ? "featured" : ""}`}>
      {featured && <span className="ribbon">Most popular</span>}
      <h3>{title}</h3>
      <div className="plan-price"><strong>{price}</strong>{per && <span>{per}</span>}</div>
      <p className="plan-tag">{tagline}</p>
      <ul>{features.map((f) => <li key={f}><Icon n="check" />{f}</li>)}</ul>
      <button className={`btn ${featured ? "btn-primary" : "btn-outline"} btn-block`} onClick={onClick}>{cta}</button>
    </div>
  );
}
function FAQ({ q, a }) {
  const [o, setO] = useState(false);
  return (
    <div className={`faq-item ${o ? "open" : ""}`} onClick={() => setO((v) => !v)}>
      <div className="faq-q"><span>{q}</span><Icon n="chev" /></div>
      {o && <p className="faq-a">{a}</p>}
    </div>
  );
}
function MiniReport() {
  return (
    <div className="mini-report">
      <div className="mini-head"><div><strong>SparkleShift Cleaning</strong><span>Airbnb turnover · Marina Loft</span></div><span className="mini-seal"><Icon n="seal" /></span></div>
      <div className="mini-ba"><img src={ph("Kitchen", "before")} alt="" /><img src={ph("Kitchen", "after")} alt="" /></div>
      <div className="mini-rows"><i /><i /><i style={{ width: "70%" }} /></div>
    </div>
  );
}

/* ============================================================================
   DASHBOARD
============================================================================ */
function Dashboard({ reports, plan, onNew, onOpen, onDelete, onEdit }) {
  const used = reportsThisMonth(reports);
  return (
    <main className="page">
      <div className="page-head">
        <div>
          <h1 className="h1">Your reports</h1>
          {plan === "free" && <p className="muted">{used}/3 reports used this month</p>}
        </div>
      </div>

      <button className="new-report" onClick={onNew}>
        <span className="nr-icon"><Icon n="plus" /></span>
        <span className="nr-text"><strong>New cleaning report</strong><small>Document a finished property</small></span>
        <Icon n="arrow" />
      </button>

      {reports.length === 0 ? (
        <div className="empty">
          <div className="empty-emoji">🧽</div>
          <strong>No reports yet</strong>
          <p>Your first report is one tap away. It takes about two minutes.</p>
        </div>
      ) : (
        <div className="report-list">
          {reports.map((r) => (
            <ReportRow key={r.id} r={r} onOpen={() => onOpen(r.id)} onDelete={() => onDelete(r.id)} onEdit={() => onEdit(r)} />
          ))}
        </div>
      )}
    </main>
  );
}

function ReportRow({ r, onOpen, onDelete, onEdit }) {
  const [menu, setMenu] = useState(false);
  const cover = r.rooms.flatMap((rm) => rm.photos).find((p) => p.phase === "after") || r.rooms.flatMap((rm) => rm.photos)[0];
  const tasks = r.rooms.reduce((n, rm) => n + rm.tasks.filter((t) => t.done).length, 0);
  const urgent = r.issues.some((i) => i.severity === "urgent");
  return (
    <div className="report-row">
      <button className="rr-main" onClick={onOpen}>
        <div className="rr-thumb">{cover ? <img src={cover.src} alt="" /> : <span>{ROOMS.find((x) => x.key === r.rooms[0]?.key)?.emoji || "🧹"}</span>}</div>
        <div className="rr-info">
          <strong>{r.property.name || "Untitled property"}</strong>
          <span className="rr-meta">{fmtDate(r.property.date)} · {roomLabel(r.property.type, r.property.customType)}</span>
          <div className="rr-tags">
            <span className={`status ${r.status}`}>{r.status === "complete" ? "Complete" : "Draft"}</span>
            <span className="tag-soft">{r.rooms.length} rooms · {tasks} tasks</span>
            {r.issues.length > 0 && <span className={`tag-soft ${urgent ? "danger" : ""}`}>{r.issues.length} issue{r.issues.length > 1 ? "s" : ""}</span>}
          </div>
        </div>
      </button>
      <div className="rr-actions">
        <button className="icon-btn" onClick={onOpen} aria-label="Open"><Icon n="share" /></button>
        <button className="icon-btn" onClick={() => setMenu((v) => !v)} aria-label="More"><Icon n="dots" /></button>
        {menu && (
          <>
            <div className="sheet-scrim" onClick={() => setMenu(false)} />
            <div className="menu right">
              <button onClick={() => { setMenu(false); onOpen(); }}><Icon n="share" />Open & share</button>
              <button onClick={() => { setMenu(false); onEdit(); }}><Icon n="edit" />Edit</button>
              <button className="danger" onClick={() => { setMenu(false); onDelete(); }}><Icon n="trash" />Delete</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/* ============================================================================
   WIZARD
============================================================================ */
const STEPS = ["Property", "Rooms", "Checklist", "Photos", "Issues", "Preview"];
function Wizard({ draft, step, plan, accent, properties, setStep, patch, onCancel, onFinish, onSaveProperty, onLoadProperty, notify }) {
  const canNext = useMemo(() => {
    if (step === 0) return draft.property.name.trim() && draft.property.date;
    if (step === 1) return draft.rooms.length > 0;
    return true;
  }, [step, draft]);

  const next = () => { if (step < 5) setStep(step + 1); };
  const back = () => { if (step > 0) setStep(step - 1); else onCancel(); };

  return (
    <main className="page wizard">
      <div className="wiz-head cp-no-print">
        <button className="link-back" onClick={back}><Icon n="chevL" />{step === 0 ? "Cancel" : STEPS[step - 1]}</button>
        <span className="wiz-count">Step {step + 1} of 6</span>
      </div>

      <Progress step={step} setStep={setStep} draft={draft} />

      <div className="wiz-body">
        {step === 0 && <StepProperty draft={draft} patch={patch} plan={plan} properties={properties} onSaveProperty={onSaveProperty} onLoadProperty={onLoadProperty} />}
        {step === 1 && <StepRooms draft={draft} patch={patch} />}
        {step === 2 && <StepChecklist draft={draft} patch={patch} />}
        {step === 3 && <StepPhotos draft={draft} patch={patch} notify={notify} />}
        {step === 4 && <StepIssues draft={draft} patch={patch} notify={notify} />}
        {step === 5 && <StepPreview draft={draft} plan={plan} accent={accent} patch={patch} />}
      </div>

      <div className="wiz-foot cp-no-print">
        {step < 5 ? (
          <button className="btn btn-primary btn-block lg" disabled={!canNext} onClick={next}>
            Continue{!canNext && step === 0 ? " — add property & date" : !canNext && step === 1 ? " — pick a room" : ""}
          </button>
        ) : (
          <button className="btn btn-primary btn-block lg" onClick={onFinish}><Icon n="check" />Save & finish report</button>
        )}
      </div>
    </main>
  );
}

function Progress({ step, setStep, draft }) {
  return (
    <div className="progress cp-no-print">
      {STEPS.map((s, i) => {
        const reachable = i <= step || (i === 1 && draft.property.name) ;
        return (
          <button key={s} className={`pstep ${i === step ? "active" : ""} ${i < step ? "done" : ""}`}
            disabled={!reachable} onClick={() => reachable && setStep(i)}>
            <span className="pdot">{i < step ? <Icon n="check" /> : i + 1}</span>
            <span className="plabel">{s}</span>
          </button>
        );
      })}
    </div>
  );
}

/* ---- Step 1: Property ---- */
function StepProperty({ draft, patch, plan, properties, onSaveProperty, onLoadProperty }) {
  const p = draft.property;
  const set = (k, v) => patch((d) => { d.property[k] = v; return d; });
  const onLogo = async (e) => { const f = e.target.files?.[0]; if (f) set("logo", await compress(f, 400, 0.8)); };
  return (
    <div className="step">
      <h2 className="step-title">Property & job details</h2>
      <p className="step-sub">Who was this clean for, and when?</p>

      {plan === "pro" && properties.length > 0 && (
        <div className="saved-props">
          <span className="mini-label">Saved properties</span>
          <div className="chips">
            {properties.map((sp) => <button key={sp.id} className="chip" onClick={() => onLoadProperty(sp)}>{sp.name}</button>)}
          </div>
        </div>
      )}

      <Field label="Property name or address" req>
        <input className="input" value={p.name} placeholder="e.g. Marina Loft, 14 Passeig del Mar" onChange={(e) => set("name", e.target.value)} />
      </Field>
      <Field label="Client name">
        <input className="input" value={p.client} placeholder="e.g. Coastal Stays (Airbnb host)" onChange={(e) => set("client", e.target.value)} />
      </Field>
      <div className="two">
        <Field label="Cleaner name"><input className="input" value={p.cleaner} onChange={(e) => set("cleaner", e.target.value)} /></Field>
        <Field label="Company name"><input className="input" value={p.company} onChange={(e) => set("company", e.target.value)} /></Field>
      </div>

      <Field label="Cleaning date" req>
        <input className="input" type="date" value={p.date} onChange={(e) => set("date", e.target.value)} />
      </Field>
      <div className="two">
        <Field label="Start time"><input className="input" type="time" value={p.start} onChange={(e) => set("start", e.target.value)} /></Field>
        <Field label="Finish time"><input className="input" type="time" value={p.finish} onChange={(e) => set("finish", e.target.value)} /></Field>
      </div>
      {p.start && p.finish && <p className="duration-hint"><Icon n="clock" />Duration: <b>{duration(p.start, p.finish)}</b></p>}

      <Field label="Type of cleaning">
        <div className="seg-grid">
          {CLEANING_TYPES.map((t) => (
            <button key={t} className={`seg ${p.type === t ? "on" : ""}`} onClick={() => set("type", t)}>{t}</button>
          ))}
        </div>
      </Field>
      {p.type === "Custom" && (
        <Field label="Custom cleaning type"><input className="input" value={p.customType} placeholder="Describe the cleaning" onChange={(e) => set("customType", e.target.value)} /></Field>
      )}

      <div className={`logo-row ${plan !== "pro" ? "locked" : ""}`}>
        <div className="logo-preview">{p.logo ? <img src={p.logo} alt="logo" /> : <Icon n="image" />}</div>
        <div className="logo-copy">
          <strong>Company logo {plan !== "pro" && <span className="pro-tag">PRO</span>}</strong>
          <span>Shown at the top of your report.</span>
        </div>
        {plan === "pro"
          ? <label className="btn btn-outline sm">Upload<input hidden type="file" accept="image/*" onChange={onLogo} /></label>
          : <span className="lock-mini"><Icon n="lock" /></span>}
      </div>

      {plan === "pro" && p.name && (
        <button className="btn btn-ghost sm save-prop" onClick={() => onSaveProperty({ name: p.name, client: p.client, type: p.type, defaultRooms: draft.rooms })}>
          <Icon n="star" />Save as property template
        </button>
      )}
    </div>
  );
}

/* ---- Step 2: Rooms ---- */
function StepRooms({ draft, patch }) {
  const [custom, setCustom] = useState("");
  const has = (key, name) => draft.rooms.some((r) => r.key === key && (key !== "other" || r.name === name));
  const toggle = (room) => patch((d) => {
    const i = d.rooms.findIndex((r) => r.id && r.key === room.key && r.name === room.name);
    if (i >= 0) d.rooms.splice(i, 1);
    else d.rooms.push({ id: uid("rm"), key: room.key, name: room.name, emoji: room.emoji, tasks: (TASKS[room.key] || TASKS.other).map((t) => ({ id: uid("t"), label: t, done: false })), photos: [] });
    return d;
  });
  const addCustom = () => {
    if (!custom.trim()) return;
    patch((d) => { d.rooms.push({ id: uid("rm"), key: "other", name: custom.trim(), emoji: "✨", tasks: TASKS.other.map((t) => ({ id: uid("t"), label: t, done: false })), photos: [] }); return d; });
    setCustom("");
  };
  return (
    <div className="step">
      <h2 className="step-title">Which areas did you clean?</h2>
      <p className="step-sub">Tap every room you worked on. You can add your own too.</p>
      <div className="room-grid">
        {ROOMS.map((room) => {
          const on = draft.rooms.some((r) => r.key === room.key && r.name === room.name);
          return (
            <button key={room.key} className={`room-tile ${on ? "on" : ""}`} onClick={() => toggle(room)}>
              <span className="room-emoji">{room.emoji}</span>
              <span className="room-name">{room.name}</span>
              {on && <span className="room-check"><Icon n="check" /></span>}
            </button>
          );
        })}
      </div>
      <div className="add-row">
        <input className="input" placeholder="Add a custom area (e.g. Utility room)" value={custom}
          onChange={(e) => setCustom(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addCustom()} />
        <button className="btn btn-outline" onClick={addCustom}><Icon n="plus" /></button>
      </div>
      {draft.rooms.filter((r) => r.key === "other" && !ROOMS.some((x) => x.name === r.name)).map((r) => (
        <div key={r.id} className="custom-room">
          <span>{r.emoji} {r.name}</span>
          <button className="icon-btn" onClick={() => patch((d) => { d.rooms = d.rooms.filter((x) => x.id !== r.id); return d; })}><Icon n="x" /></button>
        </div>
      ))}
    </div>
  );
}

/* ---- Step 3: Checklist ---- */
function StepChecklist({ draft, patch }) {
  return (
    <div className="step">
      <h2 className="step-title">Cleaning checklist</h2>
      <p className="step-sub">Tick off what you completed in each area.</p>
      {draft.rooms.map((room) => (
        <RoomChecklist key={room.id} room={room} patch={patch} />
      ))}
    </div>
  );
}
function RoomChecklist({ room, patch }) {
  const [nt, setNt] = useState("");
  const done = room.tasks.filter((t) => t.done).length;
  const toggle = (tid) => patch((d) => { const r = d.rooms.find((x) => x.id === room.id); const t = r.tasks.find((x) => x.id === tid); t.done = !t.done; return d; });
  const addTask = () => { if (!nt.trim()) return; patch((d) => { d.rooms.find((x) => x.id === room.id).tasks.push({ id: uid("t"), label: nt.trim(), done: true }); return d; }); setNt(""); };
  const allOn = done === room.tasks.length && room.tasks.length > 0;
  const setAll = () => patch((d) => { d.rooms.find((x) => x.id === room.id).tasks.forEach((t) => (t.done = !allOn)); return d; });
  return (
    <div className="check-card">
      <div className="check-head">
        <strong>{room.emoji} {room.name}</strong>
        <button className="mini-toggle" onClick={setAll}>{allOn ? "Clear all" : "Check all"}</button>
      </div>
      <span className="check-progress">{done}/{room.tasks.length} done</span>
      <div className="check-list">
        {room.tasks.map((t) => (
          <button key={t.id} className={`check-item ${t.done ? "on" : ""}`} onClick={() => toggle(t.id)}>
            <span className="cbox">{t.done && <Icon n="check" />}</span>{t.label}
          </button>
        ))}
      </div>
      <div className="add-row sm">
        <input className="input" placeholder="Add a task" value={nt} onChange={(e) => setNt(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addTask()} />
        <button className="btn btn-outline" onClick={addTask}><Icon n="plus" /></button>
      </div>
    </div>
  );
}

/* ---- Step 4: Photos ---- */
function StepPhotos({ draft, patch, notify }) {
  return (
    <div className="step">
      <h2 className="step-title">Before & after photos</h2>
      <p className="step-sub">Add proof for each area. Photos are compressed automatically.</p>
      {draft.rooms.map((room) => (
        <RoomPhotos key={room.id} room={room} patch={patch} notify={notify} />
      ))}
    </div>
  );
}
function RoomPhotos({ room, patch, notify }) {
  const [busy, setBusy] = useState(false);
  const add = async (phase, files) => {
    if (!files?.length) return;
    setBusy(true);
    const newPhotos = [];
    for (const f of Array.from(files)) newPhotos.push({ id: uid("p"), phase, src: await compress(f), caption: "" });
    patch((d) => { d.rooms.find((x) => x.id === room.id).photos.push(...newPhotos); return d; });
    setBusy(false); notify(`${newPhotos.length} photo${newPhotos.length > 1 ? "s" : ""} added`);
  };
  const rm = (pid) => patch((d) => { const r = d.rooms.find((x) => x.id === room.id); r.photos = r.photos.filter((p) => p.id !== pid); return d; });
  const cap = (pid, v) => patch((d) => { const r = d.rooms.find((x) => x.id === room.id); r.photos.find((p) => p.id === pid).caption = v; return d; });
  const before = room.photos.filter((p) => p.phase === "before");
  const after = room.photos.filter((p) => p.phase === "after");
  return (
    <div className="photo-card">
      <strong className="photo-room">{room.emoji} {room.name}</strong>
      <div className="ba-cols">
        {[["before", "Before", before], ["after", "After", after]].map(([phase, label, list]) => (
          <div key={phase} className="ba-col">
            <span className={`ba-tag ${phase}`}>{label}</span>
            {list.map((p) => (
              <div key={p.id} className="thumb">
                <img src={p.src} alt={label} />
                <button className="thumb-x" onClick={() => rm(p.id)}><Icon n="x" /></button>
                <input className="cap" placeholder="Add caption" value={p.caption} onChange={(e) => cap(p.id, e.target.value)} />
              </div>
            ))}
            <label className="photo-add">
              <Icon n="camera" /><span>Add {label.toLowerCase()}</span>
              <input hidden type="file" accept="image/*" capture="environment" multiple onChange={(e) => { add(phase, e.target.files); e.target.value = ""; }} />
            </label>
          </div>
        ))}
      </div>
      {busy && <span className="compressing">Compressing…</span>}
    </div>
  );
}

/* ---- Step 5: Issues ---- */
function StepIssues({ draft, patch, notify }) {
  const blank = { type: "Damage found", severity: "attn", room: "", description: "", photo: "" };
  const [form, setForm] = useState(blank);
  const addPhoto = async (e) => { const f = e.target.files?.[0]; if (!f) return; const src = await compress(f); setForm((s) => ({ ...s, photo: src })); };
  const add = () => {
    if (!form.description.trim()) { notify("Add a short description"); return; }
    patch((d) => { d.issues.push({ id: uid("i"), ...form }); return d; });
    setForm(blank); notify("Issue added");
  };
  const rm = (id) => patch((d) => { d.issues = d.issues.filter((i) => i.id !== id); return d; });
  return (
    <div className="step">
      <h2 className="step-title">Issues & notes</h2>
      <p className="step-sub">Flag anything the owner should know. This step is optional.</p>

      <div className="issue-form">
        <Field label="Type">
          <div className="chips">
            {ISSUE_TYPES.map((t) => <button key={t} className={`chip ${form.type === t ? "on" : ""}`} onClick={() => setForm((s) => ({ ...s, type: t }))}>{t}</button>)}
          </div>
        </Field>
        <div className="two">
          <Field label="Room / area">
            <select className="input" value={form.room} onChange={(e) => setForm((s) => ({ ...s, room: e.target.value }))}>
              <option value="">General</option>
              {draft.rooms.map((r) => <option key={r.id} value={r.name}>{r.name}</option>)}
            </select>
          </Field>
          <Field label="Severity">
            <select className="input" value={form.severity} onChange={(e) => setForm((s) => ({ ...s, severity: e.target.value }))}>
              {SEVERITIES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
            </select>
          </Field>
        </div>
        <Field label="Description">
          <textarea className="input" rows={3} placeholder="What did you find?" value={form.description} onChange={(e) => setForm((s) => ({ ...s, description: e.target.value }))} />
        </Field>
        <div className="issue-actions">
          <label className="btn btn-outline sm">{form.photo ? "Change photo" : "Add photo"}<input hidden type="file" accept="image/*" capture="environment" onChange={addPhoto} /></label>
          {form.photo && <img className="issue-thumb" src={form.photo} alt="" />}
          <button className="btn btn-primary sm push" onClick={add}><Icon n="plus" />Add issue</button>
        </div>
      </div>

      {draft.issues.length > 0 && (
        <div className="issue-list">
          {draft.issues.map((i) => (
            <div key={i.id} className={`issue-row sev-${i.severity}`}>
              {i.photo && <img className="issue-thumb" src={i.photo} alt="" />}
              <div className="issue-body">
                <div className="issue-top"><span className={`sev sev-${i.severity}`}>{SEVERITIES.find((s) => s.key === i.severity)?.label}</span><strong>{i.type}</strong>{i.room && <em>{i.room}</em>}</div>
                <p>{i.description}</p>
              </div>
              <button className="icon-btn" onClick={() => rm(i.id)}><Icon n="trash" /></button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---- Step 6: Preview ---- */
function StepPreview({ draft, plan, accent, patch }) {
  return (
    <div className="step">
      <h2 className="step-title">Report preview</h2>
      <p className="step-sub">This is what your client sees. Add final comments below.</p>

      <Field label="Cleaner comments">
        <textarea className="input" rows={3} placeholder="Anything else worth noting…" value={draft.comments} onChange={(e) => patch((d) => { d.comments = e.target.value; return d; })} />
      </Field>
      <Field label="Confirmed by">
        <input className="input" value={draft.confirmName} placeholder="Your name" onChange={(e) => patch((d) => { d.confirmName = e.target.value; return d; })} />
      </Field>

      <div className="preview-wrap"><ReportDoc report={draft} plan={plan} accent={accent} /></div>
    </div>
  );
}

/* ============================================================================
   REPORT VIEW (share + document)
============================================================================ */
function ReportView({ report, plan, accent, onBack, onEdit, onToggleShare, notify }) {
  const [pub, setPub] = useState(report.publicEnabled);
  const link = `${window.location.origin}${window.location.pathname}#/r/${report.publicId}`;
  const summary = `Cleaning report — ${report.property.name} (${fmtDate(report.property.date)}) by ${report.property.company || report.property.cleaner || "CleanProof"}. View: ${link}`;

  const togglePublic = async () => {
    const v = !pub;
    try { await onToggleShare(report, v); setPub(v); notify(v ? "Public link enabled" : "Public link disabled"); }
    catch (err) { notify(err.message); }
  };
  const copy = async () => { try { await navigator.clipboard.writeText(pub ? link : "Enable the public link first"); notify(pub ? "Link copied" : "Enable the link first"); } catch { notify("Copy not available"); } };
  const wa = () => window.open(`https://wa.me/?text=${encodeURIComponent(summary)}`, "_blank");
  const email = () => window.open(`mailto:?subject=${encodeURIComponent("Cleaning report — " + report.property.name)}&body=${encodeURIComponent(summary)}`, "_blank");
  const print = () => window.print();

  return (
    <main className="page report-view">
      <div className="rv-bar cp-no-print">
        <button className="link-back" onClick={onBack}><Icon n="chevL" />Reports</button>
        <button className="btn btn-ghost sm" onClick={onEdit}><Icon n="edit" />Edit</button>
      </div>

      <div className="share-bar cp-no-print">
        <button className="share-btn primary" onClick={print}><Icon n="download" /><span>PDF</span></button>
        <button className="share-btn" onClick={wa}><Icon n="whatsapp" /><span>WhatsApp</span></button>
        <button className="share-btn" onClick={email}><Icon n="mail" /><span>Email</span></button>
        <button className="share-btn" onClick={copy}><Icon n="link" /><span>Copy link</span></button>
        <button className="share-btn" onClick={print}><Icon n="print" /><span>Print</span></button>
      </div>

      <div className="link-toggle cp-no-print">
        <div>
          <strong>Public view-only link</strong>
          <span className="mono link-url">{pub ? link : "Disabled — report is private"}</span>
        </div>
        <button className={`switch ${pub ? "on" : ""}`} onClick={togglePublic} aria-label="Toggle public link"><span /></button>
      </div>

      <div className="cp-print"><ReportDoc report={report} plan={plan} accent={accent} /></div>

      <p className="pdf-tip cp-no-print"><Icon n="download" /> “PDF” opens your print dialog — choose <b>Save as PDF</b> to download.</p>
    </main>
  );
}

/* ---- public view-only share page (#/r/<publicId>) ---- */
function PublicReport({ data }) {
  if (!data || data.missing) {
    return (
      <div className="cp-shell">
        <main className="page">
          <div className="empty">
            <div className="empty-emoji">🔒</div>
            <strong>This report isn't available</strong>
            <p>The owner may have disabled the link, or it never existed.</p>
          </div>
        </main>
      </div>
    );
  }
  const { report, branding } = data;
  return (
    <div className="cp-shell">
      <main className="page report-view">
        <div className="cp-print"><ReportDoc report={report} plan={branding.plan} accent={branding.accent} /></div>
      </main>
    </div>
  );
}

/* ---- the professional report document ---- */
function ReportDoc({ report, plan, accent }) {
  const p = report.property;
  const totalTasks = report.rooms.reduce((n, r) => n + r.tasks.length, 0);
  const doneTasks = report.rooms.reduce((n, r) => n + r.tasks.filter((t) => t.done).length, 0);
  const showBrand = plan !== "pro";
  return (
    <article className="cp-report" style={{ "--brand": accent }}>
      <header className="rp-head">
        <div className="rp-brand">
          {p.logo ? <img className="rp-logo" src={p.logo} alt="logo" /> : <div className="rp-logo ph"><Logo /></div>}
          <div>
            <strong className="rp-company">{p.company || p.cleaner || "Cleaning Report"}</strong>
            <span className="rp-type">{roomLabel(p.type, p.customType)}</span>
          </div>
        </div>
        <div className="rp-seal"><Icon n="seal" /><span>Verified<br />clean</span></div>
      </header>

      <h1 className="rp-title">Cleaning Report</h1>
      <p className="rp-property">{p.name || "Untitled property"}</p>

      <div className="rp-meta">
        <Meta k="Client" v={p.client || "—"} />
        <Meta k="Cleaner" v={p.cleaner || "—"} />
        <Meta k="Date" v={fmtDate(p.date)} mono />
        <Meta k="Time" v={p.start && p.finish ? `${p.start}–${p.finish}` : "—"} mono />
        <Meta k="Duration" v={duration(p.start, p.finish)} mono />
        <Meta k="Report ID" v={(report.publicId || "draft").slice(-8).toUpperCase()} mono />
      </div>

      <Section title={`Areas cleaned (${report.rooms.length})`}>
        <div className="rp-rooms">{report.rooms.map((r) => <span key={r.id} className="rp-room">{r.emoji} {r.name}</span>)}</div>
      </Section>

      <Section title={`Completed checklist (${doneTasks}/${totalTasks})`}>
        {report.rooms.map((r) => (
          <div key={r.id} className="rp-checkroom">
            <h4>{r.name}</h4>
            <ul className="rp-checks">
              {r.tasks.map((t) => <li key={t.id} className={t.done ? "done" : "skip"}><span className="rp-box">{t.done ? "✓" : "–"}</span>{t.label}</li>)}
            </ul>
          </div>
        ))}
      </Section>

      {report.rooms.some((r) => r.photos.length) && (
        <Section title="Before & after photos">
          {report.rooms.filter((r) => r.photos.length).map((r) => (
            <div key={r.id} className="rp-photoblock">
              <h4>{r.name}</h4>
              <PhotoPairs photos={r.photos} />
            </div>
          ))}
        </Section>
      )}

      {report.issues.length > 0 && (
        <Section title={`Issues & notes (${report.issues.length})`}>
          {report.issues.map((i) => (
            <div key={i.id} className={`rp-issue sev-${i.severity}`}>
              <div className="rp-issue-head">
                <span className={`sev sev-${i.severity}`}>{SEVERITIES.find((s) => s.key === i.severity)?.label}</span>
                <strong>{i.type}</strong>{i.room && <em>· {i.room}</em>}
              </div>
              <p>{i.description}</p>
              {i.photo && <img className="rp-issue-photo" src={i.photo} alt="" />}
            </div>
          ))}
        </Section>
      )}

      {report.comments && (
        <Section title="Cleaner comments"><p className="rp-comment">{report.comments}</p></Section>
      )}

      <footer className="rp-foot">
        <div className="rp-confirm">
          <span className="rp-label">Confirmed by cleaner</span>
          <strong>{report.confirmName || p.cleaner || "—"}</strong>
          <span className="mono rp-stamp">Completed {fmtDate(p.date)}</span>
        </div>
        <div className="rp-sign">
          <span className="rp-label">Client signature</span>
          <div className="rp-signline" />
        </div>
      </footer>

      {showBrand && <div className="rp-watermark">Made with <strong>CleanProof</strong> · cleanproof.app</div>}
    </article>
  );
}

function PhotoPairs({ photos }) {
  const before = photos.filter((p) => p.phase === "before");
  const after = photos.filter((p) => p.phase === "after");
  const rows = Math.max(before.length, after.length);
  const cells = [];
  for (let i = 0; i < rows; i++) cells.push([before[i], after[i]]);
  return (
    <div className="rp-pairs">
      {cells.map(([b, a], i) => (
        <div key={i} className="rp-pair">
          <figure>{b ? <img src={b.src} alt="before" /> : <div className="rp-nophoto">No before photo</div>}<figcaption><b>Before</b>{b?.caption ? ` · ${b.caption}` : ""}</figcaption></figure>
          <figure>{a ? <img src={a.src} alt="after" /> : <div className="rp-nophoto">No after photo</div>}<figcaption><b>After</b>{a?.caption ? ` · ${a.caption}` : ""}</figcaption></figure>
        </div>
      ))}
    </div>
  );
}
const Meta = ({ k, v, mono }) => <div className="meta-cell"><span className="meta-k">{k}</span><span className={`meta-v ${mono ? "mono" : ""}`}>{v}</span></div>;
const Section = ({ title, children }) => <section className="rp-section"><h3 className="rp-sec-title">{title}</h3>{children}</section>;

/* ============================================================================
   PRICING
============================================================================ */
function Pricing({ plan, accent, reason, onUpgrade, onDowngrade, onAccent, onBack }) {
  const swatches = ["#0b7a75", "#1f6feb", "#7c3aed", "#db2777", "#e0641c", "#0f766e", "#111827"];
  return (
    <main className="page pricing">
      <button className="link-back cp-no-print" onClick={onBack}><Icon n="chevL" />Dashboard</button>
      {reason === "limit" && <div className="notice"><Icon n="lock" />You've reached 3 reports this month on Free. Upgrade for unlimited reports.</div>}
      <h1 className="h1 center">Plans & billing</h1>
      <p className="muted center">Simple pricing for cleaners and cleaning companies.</p>

      <div className="price-row">
        <div className={`plan-card ${plan === "free" ? "current" : ""}`}>
          {plan === "free" && <span className="ribbon current">Current plan</span>}
          <h3>Free</h3>
          <div className="plan-price"><strong>€0</strong></div>
          <ul>
            <li><Icon n="check" />Up to 3 reports / month</li>
            <li><Icon n="check" />Before & after photos</li>
            <li><Icon n="check" />PDF & shareable link</li>
            <li className="muted-li"><Icon n="check" />CleanProof branding on reports</li>
          </ul>
          {plan === "pro" && <button className="btn btn-outline btn-block" onClick={onDowngrade}>Switch to Free</button>}
        </div>

        <div className={`plan-card featured ${plan === "pro" ? "current" : ""}`}>
          <span className={`ribbon ${plan === "pro" ? "current" : ""}`}>{plan === "pro" ? "Current plan" : "Most popular"}</span>
          <h3>Professional</h3>
          <div className="plan-price"><strong>€14.99</strong><span>/month</span></div>
          <ul>
            <li><Icon n="check" />Unlimited reports</li>
            <li><Icon n="check" />Your logo · no CleanProof branding</li>
            <li><Icon n="check" />Custom report colours</li>
            <li><Icon n="check" />Unlimited photo uploads</li>
            <li><Icon n="check" />Saved properties & checklists</li>
          </ul>
          {plan === "pro"
            ? <div className="pro-active"><Icon n="check" />Professional active</div>
            : <button className="btn btn-primary btn-block" onClick={onUpgrade}>Upgrade — €14.99/mo</button>}
        </div>
      </div>

      {plan === "pro" && (
        <div className="accent-panel">
          <strong>Custom report colour</strong>
          <p className="muted">Pick the accent used across your reports.</p>
          <div className="swatches">
            {swatches.map((c) => <button key={c} className={`swatch ${accent === c ? "on" : ""}`} style={{ background: c }} onClick={() => onAccent(c)} aria-label={c} />)}
          </div>
        </div>
      )}
      <p className="billing-note cp-no-print"><Icon n="lock" />Card payments via Stripe Checkout are coming soon. Until then, upgrades activate instantly so you can use every Professional feature.</p>
    </main>
  );
}

/* ============================================================================
   AUTH MODAL (local / demo)
============================================================================ */
function AuthModal({ onClose, onAuth, onDemo, notify }) {
  const [mode, setMode] = useState("signup");
  const [f, setF] = useState({ name: "", email: "", company: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (k, v) => setF((s) => ({ ...s, [k]: v }));

  const submit = async () => {
    setError("");
    if (mode === "reset") {
      if (!f.email) { setError("Enter your email address"); return; }
      setBusy(true);
      try {
        await api("POST", "/api/auth/forgot-password", { email: f.email });
        notify("If that account exists, a reset link has been sent");
        onClose();
      } catch (err) { setError(err.message); }
      setBusy(false);
      return;
    }
    if (!f.email || !f.password) { setError("Email and password are required"); return; }
    setBusy(true);
    try { await onAuth(mode, f); }
    catch (err) { setError(err.message); setBusy(false); }
  };

  return (
    <div className="modal-scrim" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <button className="modal-x" onClick={onClose}><Icon n="x" /></button>
        <div className="modal-brand"><Logo /><span className="brandname">CleanProof</span></div>

        {mode !== "reset" && (
          <div className="auth-tabs">
            <button className={mode === "signup" ? "on" : ""} onClick={() => { setMode("signup"); setError(""); }}>Sign up</button>
            <button className={mode === "login" ? "on" : ""} onClick={() => { setMode("login"); setError(""); }}>Log in</button>
          </div>
        )}

        {error && <div className="notice">{error}</div>}

        {mode === "reset" ? (
          <>
            <h3 className="modal-title">Reset password</h3>
            <p className="muted">Enter your email and we'll send a reset link.</p>
            <input className="input" placeholder="Email" value={f.email} onChange={(e) => set("email", e.target.value)} />
            <button className="btn btn-primary btn-block" disabled={busy} onClick={submit}>{busy ? "Sending…" : "Send reset link"}</button>
            <button className="link-btn" onClick={() => { setMode("login"); setError(""); }}>Back to log in</button>
          </>
        ) : (
          <>
            {mode === "signup" && <input className="input" placeholder="Your name" value={f.name} onChange={(e) => set("name", e.target.value)} />}
            <input className="input" placeholder="Email" type="email" value={f.email} onChange={(e) => set("email", e.target.value)} />
            {mode === "signup" && <input className="input" placeholder="Company (optional)" value={f.company} onChange={(e) => set("company", e.target.value)} />}
            <input className="input" placeholder={mode === "signup" ? "Password (min 8 characters)" : "Password"} type="password" value={f.password}
              onChange={(e) => set("password", e.target.value)} onKeyDown={(e) => e.key === "Enter" && submit()} />
            <button className="btn btn-primary btn-block" disabled={busy} onClick={submit}>{busy ? "Please wait…" : mode === "signup" ? "Create account" : "Log in"}</button>
            {mode === "login" && <button className="link-btn" onClick={() => { setMode("reset"); setError(""); }}>Forgot password?</button>}
          </>
        )}

        <div className="auth-divider"><span>or</span></div>
        <button className="btn btn-outline btn-block" onClick={onDemo}><Icon n="spark" />Continue with demo mode</button>
        <p className="auth-note">Free accounts include 3 reports a month. No card required.</p>
      </div>
    </div>
  );
}

/* ============================================================================
   FIELD + ICONS + LOGO
============================================================================ */
function Field({ label, req, children }) {
  return <label className="field"><span className="label">{label}{req && <i className="req">*</i>}</span>{children}</label>;
}

function Logo() {
  return (
    <svg className="logo" viewBox="0 0 32 32" width="26" height="26" aria-hidden="true">
      <rect x="1.5" y="1.5" width="29" height="29" rx="8" fill="var(--brand)" />
      <path d="M9 16.5l4.2 4.2L23 11" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="16" cy="16" r="12.5" fill="none" stroke="#fff" strokeOpacity="0.35" strokeWidth="1.4" strokeDasharray="2 3" />
    </svg>
  );
}

function Icon({ n }) {
  const p = { fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" };
  const paths = {
    plus: <><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></>,
    check: <polyline points="20 6 9 17 4 12" />,
    camera: <><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" /><circle cx="12" cy="13" r="4" /></>,
    image: <><rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="8.5" cy="8.5" r="1.5" /><path d="M21 15l-5-5L5 21" /></>,
    share: <><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><line x1="8.6" y1="13.5" x2="15.4" y2="17.5" /><line x1="15.4" y1="6.5" x2="8.6" y2="10.5" /></>,
    download: <><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></>,
    whatsapp: <path d="M20.5 3.5A11 11 0 0 0 3.2 17.1L2 22l5-1.3A11 11 0 1 0 20.5 3.5zM12 20a8 8 0 0 1-4.1-1.1l-.3-.2-2.9.8.8-2.8-.2-.3A8 8 0 1 1 12 20zm4.4-5.9c-.2-.1-1.4-.7-1.6-.8s-.4-.1-.5.1-.6.8-.8 1-.3.2-.5.1a6.5 6.5 0 0 1-1.9-1.2 7.2 7.2 0 0 1-1.3-1.7c-.1-.2 0-.4.1-.5l.4-.4.2-.4a.5.5 0 0 0 0-.5l-.8-1.8c-.2-.5-.4-.4-.5-.4H8a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.6 4 5 5 0 0 0 3 .6 2.6 2.6 0 0 0 1.7-1.2 2.1 2.1 0 0 0 .2-1.2c-.1-.1-.2-.2-.4-.3z" fill="currentColor" stroke="none" />,
    mail: <><rect x="2" y="4" width="20" height="16" rx="2" /><path d="M22 7l-10 6L2 7" /></>,
    link: <><path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1.5 1.5" /><path d="M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1.5-1.5" /></>,
    print: <><polyline points="6 9 6 2 18 2 18 9" /><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" /><rect x="6" y="14" width="12" height="8" /></>,
    trash: <><polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></>,
    chevL: <polyline points="15 18 9 12 15 6" />,
    chev: <polyline points="6 9 12 15 18 9" />,
    arrow: <><line x1="5" y1="12" x2="19" y2="12" /><polyline points="12 5 19 12 12 19" /></>,
    x: <><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></>,
    edit: <><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" /><path d="M18.5 2.5a2.1 2.1 0 0 1 3 3L12 15l-4 1 1-4z" /></>,
    lock: <><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></>,
    seal: <><circle cx="12" cy="12" r="9" /><polyline points="8.5 12 11 14.5 15.5 9.5" /></>,
    star: <polygon points="12 2 15 9 22 9.3 16.5 14 18.5 21 12 17 5.5 21 7.5 14 2 9.3 9 9" />,
    home: <><path d="M3 11l9-8 9 8" /><path d="M5 10v10a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V10" /></>,
    user: <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>,
    logout: <><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><polyline points="16 17 21 12 16 7" /><line x1="21" y1="12" x2="9" y2="12" /></>,
    dots: <><circle cx="12" cy="5" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="12" cy="19" r="1.6" /></>,
    clock: <><circle cx="12" cy="12" r="9" /><polyline points="12 7 12 12 15 14" /></>,
    spark: <path d="M12 2l1.8 6.2L20 10l-6.2 1.8L12 18l-1.8-6.2L4 10l6.2-1.8z" />,
  };
  return <svg className="ico" viewBox="0 0 24 24" width="18" height="18" {...p} aria-hidden="true">{paths[n] || null}</svg>;
}

/* ============================================================================
   STYLES
============================================================================ */
const CSS = `
@import url('https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;600;700&family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@500;600&display=swap');

.cp-app{
  --brand:#0b7a75; --ink:#10262e; --muted:#5c716c; --paper:#f5f8f7; --card:#ffffff;
  --line:#e3ebe8; --mint:#34d8c4; --amber:#e0961a; --red:#d9584a; --soft:#eef4f2;
  --sans:'Inter',system-ui,-apple-system,sans-serif; --disp:'Space Grotesk',var(--sans); --mono:'JetBrains Mono',ui-monospace,monospace;
  font-family:var(--sans); color:var(--ink); background:var(--paper);
  min-height:100vh; -webkit-font-smoothing:antialiased; line-height:1.5;
}
.cp-app *{box-sizing:border-box;}
.cp-app button{font-family:inherit; cursor:pointer;}
.cp-app input,.cp-app textarea,.cp-app select{font-family:inherit;}
.cp-app h1,.cp-app h2,.cp-app h3,.cp-app h4{font-family:var(--disp); margin:0; letter-spacing:-.01em;}
.mono{font-family:var(--mono);}
.muted{color:var(--muted);}
.center{text-align:center;}
.cp-loading{display:flex;align-items:center;justify-content:center;min-height:100vh;}
.spin{width:34px;height:34px;border-radius:50%;border:3px solid var(--line);border-top-color:var(--brand);animation:sp 0.8s linear infinite;}
@keyframes sp{to{transform:rotate(360deg);}}

/* buttons */
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;border:1px solid transparent;border-radius:12px;
  padding:11px 18px;font-weight:600;font-size:15px;transition:.15s;background:var(--soft);color:var(--ink);}
.btn:hover{transform:translateY(-1px);}
.btn:disabled{opacity:.5;cursor:not-allowed;transform:none;}
.btn .ico{width:18px;height:18px;}
.btn-primary{background:var(--brand);color:#fff;box-shadow:0 6px 16px -6px var(--brand);}
.btn-outline{background:var(--card);border-color:var(--line);}
.btn-ghost{background:transparent;color:var(--ink);}
.btn-ghost:hover{background:var(--soft);}
.btn-block{width:100%;}
.btn.lg{padding:15px 22px;font-size:16px;border-radius:14px;}
.btn.sm{padding:8px 13px;font-size:13.5px;border-radius:10px;}

/* shell / topbar */
.cp-shell{max-width:760px;margin:0 auto;padding-bottom:40px;}
.topbar{position:sticky;top:0;z-index:30;display:flex;align-items:center;justify-content:space-between;
  padding:12px 16px;background:rgba(245,248,247,.85);backdrop-filter:blur(12px);border-bottom:1px solid var(--line);}
.brandmark{display:flex;align-items:center;gap:9px;background:none;border:none;padding:0;}
.brandname{font-family:var(--disp);font-weight:700;font-size:19px;color:var(--ink);letter-spacing:-.02em;}
.topbar-right{display:flex;align-items:center;gap:10px;position:relative;}
.plan-pill{font-size:11px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;padding:4px 9px;border-radius:20px;}
.plan-pill.free{background:var(--soft);color:var(--muted);}
.plan-pill.pro{background:var(--ink);color:var(--mint);}
.avatar{width:36px;height:36px;border-radius:50%;border:none;background:var(--brand);color:#fff;font-weight:700;font-family:var(--disp);}
.menu{position:absolute;top:46px;right:0;z-index:40;background:var(--card);border:1px solid var(--line);border-radius:14px;
  box-shadow:0 20px 50px -18px rgba(16,38,46,.4);padding:6px;min-width:210px;display:flex;flex-direction:column;}
.menu.right{top:40px;}
.menu button{display:flex;align-items:center;gap:10px;background:none;border:none;padding:11px 12px;border-radius:9px;font-size:14.5px;font-weight:500;color:var(--ink);text-align:left;}
.menu button:hover{background:var(--soft);}
.menu button.danger{color:var(--red);}
.menu-head{padding:10px 12px 8px;border-bottom:1px solid var(--line);margin-bottom:4px;display:flex;flex-direction:column;}
.menu-head strong{font-family:var(--disp);}
.menu-head span{font-size:12.5px;color:var(--muted);}
.sheet-scrim{position:fixed;inset:0;z-index:35;}

/* page */
.page{max-width:640px;margin:0 auto;padding:20px 16px;}
.page-head{display:flex;align-items:flex-start;justify-content:space-between;margin-bottom:16px;}
.h1{font-size:26px;}
.h1.center{margin-top:10px;}

/* new report */
.new-report{width:100%;display:flex;align-items:center;gap:14px;padding:18px;border-radius:18px;border:none;
  background:linear-gradient(135deg,var(--ink),#173a44);color:#fff;text-align:left;box-shadow:0 14px 34px -16px rgba(16,38,46,.7);margin-bottom:22px;}
.new-report:hover{transform:translateY(-2px);}
.nr-icon{width:46px;height:46px;border-radius:13px;background:var(--mint);color:var(--ink);display:grid;place-items:center;flex:0 0 auto;}
.nr-icon .ico{width:24px;height:24px;stroke-width:2.5;}
.nr-text{flex:1;display:flex;flex-direction:column;}
.nr-text strong{font-family:var(--disp);font-size:17px;}
.nr-text small{opacity:.75;font-size:13px;}
.new-report .ico{color:var(--mint);}

/* report list */
.report-list{display:flex;flex-direction:column;gap:12px;}
.report-row{display:flex;align-items:stretch;gap:6px;background:var(--card);border:1px solid var(--line);border-radius:16px;overflow:hidden;position:relative;}
.rr-main{flex:1;display:flex;gap:13px;padding:13px;background:none;border:none;text-align:left;align-items:center;min-width:0;}
.rr-thumb{width:58px;height:58px;border-radius:12px;overflow:hidden;flex:0 0 auto;background:var(--soft);display:grid;place-items:center;font-size:26px;}
.rr-thumb img{width:100%;height:100%;object-fit:cover;}
.rr-info{min-width:0;display:flex;flex-direction:column;gap:3px;}
.rr-info strong{font-family:var(--disp);font-size:15.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.rr-meta{font-size:12.5px;color:var(--muted);}
.rr-tags{display:flex;gap:6px;flex-wrap:wrap;margin-top:3px;}
.status{font-size:11px;font-weight:700;padding:3px 8px;border-radius:6px;text-transform:uppercase;letter-spacing:.03em;}
.status.complete{background:#e4f7f0;color:#0b7a5f;}
.status.draft{background:#fdf3e0;color:#a5701a;}
.tag-soft{font-size:11.5px;color:var(--muted);background:var(--soft);padding:3px 8px;border-radius:6px;}
.tag-soft.danger{background:#fdecea;color:var(--red);}
.rr-actions{display:flex;flex-direction:column;justify-content:center;gap:4px;padding-right:8px;position:relative;}
.icon-btn{width:34px;height:34px;border-radius:9px;border:none;background:var(--soft);color:var(--muted);display:grid;place-items:center;}
.icon-btn:hover{background:var(--line);color:var(--ink);}

.empty{text-align:center;padding:44px 20px;background:var(--card);border:1px dashed var(--line);border-radius:18px;}
.empty-emoji{font-size:40px;}
.empty strong{display:block;font-family:var(--disp);font-size:18px;margin-top:8px;}
.empty p{color:var(--muted);margin:6px 0 0;}

/* fields */
.field{display:flex;flex-direction:column;gap:6px;margin-bottom:14px;}
.label{font-size:13px;font-weight:600;color:var(--ink);}
.req{color:var(--red);font-style:normal;margin-left:2px;}
.input{width:100%;border:1.5px solid var(--line);border-radius:12px;padding:13px 14px;font-size:16px;background:var(--card);color:var(--ink);transition:.15s;}
.input:focus{outline:none;border-color:var(--brand);box-shadow:0 0 0 3px color-mix(in srgb,var(--brand) 15%,transparent);}
textarea.input{resize:vertical;line-height:1.5;}
.two{display:grid;grid-template-columns:1fr 1fr;gap:12px;}
.mini-label{font-size:12px;font-weight:600;color:var(--muted);text-transform:uppercase;letter-spacing:.04em;}

/* wizard */
.wiz-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;}
.link-back{display:inline-flex;align-items:center;gap:5px;background:none;border:none;color:var(--brand);font-weight:600;font-size:14.5px;padding:0;}
.wiz-count{font-size:12.5px;color:var(--muted);font-family:var(--mono);}
.progress{display:flex;gap:4px;margin-bottom:22px;overflow-x:auto;padding-bottom:4px;-ms-overflow-style:none;scrollbar-width:none;}
.progress::-webkit-scrollbar{display:none;}
.pstep{display:flex;flex-direction:column;align-items:center;gap:5px;background:none;border:none;flex:1;min-width:52px;opacity:.5;}
.pstep.active,.pstep.done{opacity:1;}
.pstep:disabled{opacity:.35;}
.pdot{width:30px;height:30px;border-radius:50%;background:var(--soft);color:var(--muted);display:grid;place-items:center;font-weight:700;font-size:13px;border:2px solid transparent;transition:.15s;}
.pstep.active .pdot{background:var(--brand);color:#fff;box-shadow:0 4px 10px -3px var(--brand);}
.pstep.done .pdot{background:var(--mint);color:var(--ink);}
.pstep.done .pdot .ico{width:15px;height:15px;stroke-width:3;}
.plabel{font-size:10.5px;font-weight:600;color:var(--muted);white-space:nowrap;}
.pstep.active .plabel{color:var(--ink);}
.step-title{font-size:21px;margin-bottom:4px;}
.step-sub{color:var(--muted);margin:0 0 18px;font-size:14.5px;}
.wiz-foot{position:sticky;bottom:0;padding:14px 16px calc(14px + env(safe-area-inset-bottom));margin:20px -16px 0;
  background:linear-gradient(transparent,var(--paper) 24%);}

/* segmented / chips */
.seg-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px;}
.seg{padding:12px;border-radius:11px;border:1.5px solid var(--line);background:var(--card);font-size:13.5px;font-weight:500;color:var(--ink);text-align:center;transition:.12s;}
.seg.on{border-color:var(--brand);background:color-mix(in srgb,var(--brand) 8%,var(--card));color:var(--brand);font-weight:600;}
.chips{display:flex;flex-wrap:wrap;gap:7px;}
.chip{padding:8px 13px;border-radius:20px;border:1.5px solid var(--line);background:var(--card);font-size:13px;font-weight:500;color:var(--ink);}
.chip.on{background:var(--ink);color:#fff;border-color:var(--ink);}
.saved-props{margin-bottom:16px;display:flex;flex-direction:column;gap:8px;}

/* logo row */
.logo-row{display:flex;align-items:center;gap:13px;padding:13px;border:1.5px solid var(--line);border-radius:14px;margin:6px 0 14px;background:var(--card);}
.logo-row.locked{opacity:.85;}
.logo-preview{width:48px;height:48px;border-radius:11px;background:var(--soft);display:grid;place-items:center;overflow:hidden;color:var(--muted);}
.logo-preview img{width:100%;height:100%;object-fit:contain;}
.logo-copy{flex:1;display:flex;flex-direction:column;}
.logo-copy strong{font-family:var(--sans);font-size:14px;display:flex;align-items:center;gap:6px;}
.logo-copy span{font-size:12.5px;color:var(--muted);}
.pro-tag{font-size:9.5px;font-weight:800;letter-spacing:.06em;background:var(--ink);color:var(--mint);padding:2px 6px;border-radius:5px;}
.lock-mini{color:var(--muted);}
.duration-hint{display:flex;align-items:center;gap:6px;font-size:13.5px;color:var(--muted);margin:-6px 0 14px;}
.duration-hint .ico{width:16px;height:16px;}
.save-prop{margin-top:2px;color:var(--brand);}

/* rooms */
.room-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-bottom:16px;}
.room-tile{position:relative;display:flex;flex-direction:column;align-items:center;gap:7px;padding:16px 8px;border-radius:15px;border:1.5px solid var(--line);background:var(--card);transition:.12s;}
.room-tile.on{border-color:var(--brand);background:color-mix(in srgb,var(--brand) 7%,var(--card));}
.room-emoji{font-size:27px;}
.room-name{font-size:12.5px;font-weight:600;}
.room-check{position:absolute;top:7px;right:7px;width:20px;height:20px;border-radius:50%;background:var(--brand);color:#fff;display:grid;place-items:center;}
.room-check .ico{width:12px;height:12px;stroke-width:3.5;}
.add-row{display:flex;gap:8px;}
.add-row.sm{margin-top:8px;}
.add-row .btn{flex:0 0 auto;padding:0 16px;}
.custom-room{display:flex;align-items:center;justify-content:space-between;padding:11px 14px;background:var(--card);border:1px solid var(--line);border-radius:12px;margin-top:8px;font-weight:500;font-size:14px;}

/* checklist */
.check-card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:15px;margin-bottom:13px;}
.check-head{display:flex;align-items:center;justify-content:space-between;}
.check-head strong{font-family:var(--disp);font-size:16px;}
.mini-toggle{background:none;border:none;color:var(--brand);font-weight:600;font-size:13px;}
.check-progress{font-size:12px;color:var(--muted);font-family:var(--mono);}
.check-list{display:flex;flex-direction:column;gap:2px;margin:10px 0 6px;}
.check-item{display:flex;align-items:center;gap:11px;padding:10px 8px;border:none;background:none;border-radius:9px;font-size:14.5px;text-align:left;color:var(--ink);width:100%;transition:.1s;}
.check-item:hover{background:var(--soft);}
.check-item.on{color:var(--muted);}
.cbox{width:23px;height:23px;border-radius:7px;border:2px solid var(--line);flex:0 0 auto;display:grid;place-items:center;transition:.12s;}
.check-item.on .cbox{background:var(--brand);border-color:var(--brand);color:#fff;}
.cbox .ico{width:14px;height:14px;stroke-width:3.2;}

/* photos */
.photo-card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:15px;margin-bottom:13px;}
.photo-room{font-family:var(--disp);font-size:16px;display:block;margin-bottom:12px;}
.ba-cols{display:grid;grid-template-columns:1fr 1fr;gap:12px;}
.ba-col{display:flex;flex-direction:column;gap:9px;}
.ba-tag{font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.05em;padding:4px 9px;border-radius:6px;align-self:flex-start;}
.ba-tag.before{background:#f0ede7;color:#8a7f6b;}
.ba-tag.after{background:#e2f8f0;color:#0b7a5f;}
.thumb{position:relative;border-radius:11px;overflow:hidden;background:var(--soft);}
.thumb img{width:100%;height:104px;object-fit:cover;display:block;}
.thumb-x{position:absolute;top:5px;right:5px;width:24px;height:24px;border-radius:50%;background:rgba(16,38,46,.72);color:#fff;border:none;display:grid;place-items:center;}
.thumb-x .ico{width:13px;height:13px;}
.cap{width:100%;border:none;border-top:1px solid var(--line);padding:7px 9px;font-size:12px;background:var(--card);}
.cap:focus{outline:none;background:var(--soft);}
.photo-add{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;padding:16px 8px;border:1.5px dashed var(--line);border-radius:11px;color:var(--brand);font-size:12.5px;font-weight:600;background:color-mix(in srgb,var(--brand) 4%,var(--card));}
.photo-add .ico{width:22px;height:22px;}
.compressing{font-size:12px;color:var(--muted);display:block;margin-top:8px;}

/* issues */
.issue-form{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:15px;margin-bottom:16px;}
.issue-actions{display:flex;align-items:center;gap:10px;margin-top:6px;}
.issue-actions .push{margin-left:auto;}
.issue-thumb{width:44px;height:44px;border-radius:9px;object-fit:cover;}
.issue-list{display:flex;flex-direction:column;gap:10px;}
.issue-row{display:flex;gap:12px;align-items:flex-start;background:var(--card);border:1px solid var(--line);border-left-width:4px;border-radius:13px;padding:13px;}
.issue-row.sev-info{border-left-color:var(--muted);}
.issue-row.sev-attn{border-left-color:var(--amber);}
.issue-row.sev-urgent{border-left-color:var(--red);}
.issue-body{flex:1;min-width:0;}
.issue-top{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px;}
.issue-top strong{font-family:var(--disp);font-size:14.5px;}
.issue-top em{font-style:normal;font-size:12.5px;color:var(--muted);}
.issue-body p{margin:0;font-size:13.5px;color:#374b46;}
.sev{font-size:10.5px;font-weight:700;text-transform:uppercase;letter-spacing:.04em;padding:3px 7px;border-radius:5px;}
.sev-info{background:#eef2f1;color:#5c716c;}
.sev-attn{background:#fbf0d9;color:#9a6c11;}
.sev-urgent{background:#fdeae7;color:#c0402f;}

/* preview */
.preview-wrap{margin-top:8px;border:1px solid var(--line);border-radius:16px;overflow:hidden;background:#eceeed;padding:12px;}

/* report view bars */
.rv-bar{display:flex;align-items:center;justify-content:space-between;margin-bottom:12px;}
.share-bar{display:flex;gap:8px;overflow-x:auto;padding-bottom:4px;margin-bottom:12px;-ms-overflow-style:none;scrollbar-width:none;}
.share-bar::-webkit-scrollbar{display:none;}
.share-btn{display:flex;flex-direction:column;align-items:center;gap:4px;min-width:66px;padding:11px 8px;border-radius:13px;border:1px solid var(--line);background:var(--card);font-size:11.5px;font-weight:600;color:var(--ink);flex:0 0 auto;}
.share-btn .ico{width:20px;height:20px;}
.share-btn.primary{background:var(--brand);color:#fff;border-color:var(--brand);}
.link-toggle{display:flex;align-items:center;justify-content:space-between;gap:12px;background:var(--card);border:1px solid var(--line);border-radius:14px;padding:13px 15px;margin-bottom:16px;}
.link-toggle strong{font-family:var(--disp);font-size:14.5px;display:block;}
.link-url{font-size:11.5px;color:var(--muted);word-break:break-all;}
.switch{width:46px;height:27px;border-radius:20px;background:var(--line);border:none;position:relative;flex:0 0 auto;transition:.2s;}
.switch.on{background:var(--brand);}
.switch span{position:absolute;top:3px;left:3px;width:21px;height:21px;border-radius:50%;background:#fff;transition:.2s;box-shadow:0 1px 3px rgba(0,0,0,.3);}
.switch.on span{left:22px;}
.pdf-tip{font-size:12.5px;color:var(--muted);display:flex;align-items:center;gap:6px;margin-top:14px;justify-content:center;}
.pdf-tip .ico{width:15px;height:15px;}

/* THE REPORT DOCUMENT */
.cp-report{background:#fff;border-radius:14px;max-width:800px;margin:0 auto;padding:34px 32px;color:var(--ink);
  box-shadow:0 2px 12px -6px rgba(16,38,46,.2);}
.rp-head{display:flex;align-items:flex-start;justify-content:space-between;padding-bottom:18px;border-bottom:2px solid var(--brand);}
.rp-brand{display:flex;align-items:center;gap:12px;}
.rp-logo{width:52px;height:52px;border-radius:12px;object-fit:contain;background:var(--soft);display:grid;place-items:center;}
.rp-logo.ph{background:transparent;}
.rp-logo.ph .logo{width:44px;height:44px;}
.rp-company{font-family:var(--disp);font-size:19px;display:block;line-height:1.1;}
.rp-type{font-size:13px;color:var(--muted);font-weight:500;}
.rp-seal{display:flex;align-items:center;gap:7px;color:var(--brand);font-size:10.5px;font-weight:700;text-transform:uppercase;letter-spacing:.05em;text-align:left;line-height:1.1;}
.rp-seal .ico{width:30px;height:30px;stroke-width:1.7;}
.rp-title{font-size:28px;margin-top:20px;letter-spacing:-.02em;}
.rp-property{font-size:15px;color:var(--muted);margin:2px 0 18px;font-weight:500;}
.rp-meta{display:grid;grid-template-columns:repeat(3,1fr);gap:1px;background:var(--line);border:1px solid var(--line);border-radius:12px;overflow:hidden;margin-bottom:8px;}
.meta-cell{background:#fff;padding:11px 13px;display:flex;flex-direction:column;gap:2px;}
.meta-k{font-size:10.5px;text-transform:uppercase;letter-spacing:.05em;color:var(--muted);font-weight:600;}
.meta-v{font-size:14px;font-weight:600;}
.meta-v.mono{font-family:var(--mono);font-size:13px;}
.rp-section{margin-top:24px;}
.rp-sec-title{font-size:13px;text-transform:uppercase;letter-spacing:.06em;color:var(--brand);padding-bottom:7px;border-bottom:1px solid var(--line);margin-bottom:13px;}
.rp-rooms{display:flex;flex-wrap:wrap;gap:8px;}
.rp-room{background:var(--soft);padding:7px 13px;border-radius:20px;font-size:13.5px;font-weight:500;}
.rp-checkroom{margin-bottom:14px;}
.rp-checkroom h4{font-family:var(--disp);font-size:14.5px;margin-bottom:7px;}
.rp-checks{list-style:none;padding:0;margin:0;display:grid;grid-template-columns:1fr 1fr;gap:5px 16px;}
.rp-checks li{display:flex;align-items:center;gap:9px;font-size:13.5px;}
.rp-checks li.skip{color:#aab5b2;}
.rp-box{width:18px;height:18px;border-radius:5px;display:grid;place-items:center;font-size:12px;font-weight:800;flex:0 0 auto;background:var(--brand);color:#fff;}
.rp-checks li.skip .rp-box{background:#eef2f1;color:#b3bebb;}
.rp-photoblock{margin-bottom:18px;}
.rp-photoblock h4{font-family:var(--disp);font-size:14.5px;margin-bottom:9px;}
.rp-pairs{display:flex;flex-direction:column;gap:11px;}
.rp-pair{display:grid;grid-template-columns:1fr 1fr;gap:10px;}
.rp-pair figure{margin:0;border:1px solid var(--line);border-radius:11px;overflow:hidden;background:#fff;}
.rp-pair img{width:100%;height:150px;object-fit:cover;display:block;}
.rp-nophoto{height:150px;display:grid;place-items:center;color:#b3bebb;font-size:12.5px;background:var(--soft);}
.rp-pair figcaption{font-size:11.5px;padding:7px 10px;color:var(--muted);border-top:1px solid var(--line);}
.rp-pair figcaption b{color:var(--ink);}
.rp-issue{border:1px solid var(--line);border-left-width:4px;border-radius:11px;padding:12px 14px;margin-bottom:9px;}
.rp-issue.sev-info{border-left-color:var(--muted);}
.rp-issue.sev-attn{border-left-color:var(--amber);}
.rp-issue.sev-urgent{border-left-color:var(--red);}
.rp-issue-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:5px;}
.rp-issue-head strong{font-family:var(--disp);font-size:14px;}
.rp-issue-head em{font-style:normal;color:var(--muted);font-size:12.5px;}
.rp-issue p{margin:0;font-size:13.5px;color:#374b46;}
.rp-issue-photo{margin-top:9px;max-width:220px;width:100%;border-radius:9px;border:1px solid var(--line);}
.rp-comment{font-size:14px;color:#374b46;background:var(--soft);padding:13px 15px;border-radius:11px;margin:0;}
.rp-foot{display:grid;grid-template-columns:1fr 1fr;gap:18px;margin-top:28px;padding-top:20px;border-top:2px solid var(--line);}
.rp-label{font-size:10.5px;text-transform:uppercase;letter-spacing:.05em;color:var(--muted);font-weight:600;display:block;margin-bottom:6px;}
.rp-confirm strong{font-family:var(--disp);font-size:16px;display:block;}
.rp-stamp{font-size:11.5px;color:var(--muted);display:block;margin-top:3px;}
.rp-signline{height:40px;border-bottom:1.5px solid var(--line);}
.rp-watermark{text-align:center;font-size:11.5px;color:#a7b2af;margin-top:22px;padding-top:14px;border-top:1px dashed var(--line);}
.rp-watermark strong{color:var(--brand);}

/* pricing */
.pricing{max-width:680px;}
.notice{display:flex;align-items:center;gap:8px;background:#fbf0d9;color:#8a5f0e;padding:12px 15px;border-radius:12px;font-size:13.5px;font-weight:500;margin-bottom:16px;}
.price-row{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-top:18px;}
.plan-card{position:relative;background:var(--card);border:1.5px solid var(--line);border-radius:18px;padding:22px;display:flex;flex-direction:column;}
.plan-card.featured{border-color:var(--brand);box-shadow:0 16px 40px -20px var(--brand);}
.plan-card.current{outline:2px solid var(--brand);outline-offset:-1px;}
.plan-card h3{font-size:19px;}
.plan-price{display:flex;align-items:baseline;gap:3px;margin:8px 0 4px;}
.plan-price strong{font-family:var(--disp);font-size:30px;}
.plan-price span{color:var(--muted);font-size:14px;}
.plan-tag{color:var(--muted);font-size:13px;margin:0 0 14px;}
.plan-card ul{list-style:none;padding:0;margin:0 0 16px;display:flex;flex-direction:column;gap:9px;flex:1;}
.plan-card li{display:flex;align-items:flex-start;gap:9px;font-size:13.5px;}
.plan-card li .ico{width:17px;height:17px;color:var(--brand);flex:0 0 auto;margin-top:1px;stroke-width:2.6;}
.muted-li{color:var(--muted);}
.muted-li .ico{color:var(--muted);}
.ribbon{position:absolute;top:-11px;left:50%;transform:translateX(-50%);background:var(--brand);color:#fff;font-size:11px;font-weight:700;padding:4px 12px;border-radius:20px;white-space:nowrap;}
.ribbon.current{background:var(--ink);color:var(--mint);}
.pro-active{display:flex;align-items:center;justify-content:center;gap:7px;background:var(--soft);color:var(--brand);font-weight:600;padding:11px;border-radius:12px;font-size:14px;}
.pro-active .ico{stroke-width:3;}
.accent-panel{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:18px;margin-top:18px;}
.accent-panel strong{font-family:var(--disp);font-size:16px;}
.swatches{display:flex;gap:10px;margin-top:12px;flex-wrap:wrap;}
.swatch{width:38px;height:38px;border-radius:11px;border:2px solid transparent;box-shadow:0 0 0 1px var(--line);}
.swatch.on{border-color:#fff;box-shadow:0 0 0 2px var(--ink);}
.billing-note{display:flex;align-items:center;gap:7px;font-size:12.5px;color:var(--muted);margin-top:20px;justify-content:center;text-align:center;}
.billing-note .ico{width:15px;height:15px;flex:0 0 auto;}

/* modal */
.modal-scrim{position:fixed;inset:0;z-index:60;background:rgba(16,38,46,.55);backdrop-filter:blur(4px);display:flex;align-items:flex-end;justify-content:center;padding:0;}
.modal{background:var(--card);width:100%;max-width:420px;border-radius:22px 22px 0 0;padding:26px 22px calc(26px + env(safe-area-inset-bottom));position:relative;animation:up .25s ease;}
@keyframes up{from{transform:translateY(30px);opacity:.6;}}
.modal-x{position:absolute;top:16px;right:16px;width:34px;height:34px;border-radius:50%;background:var(--soft);border:none;display:grid;place-items:center;color:var(--muted);}
.modal-brand{display:flex;align-items:center;gap:9px;justify-content:center;margin-bottom:18px;}
.auth-tabs{display:flex;background:var(--soft);border-radius:12px;padding:4px;margin-bottom:16px;}
.auth-tabs button{flex:1;padding:9px;border:none;background:none;border-radius:9px;font-weight:600;font-size:14px;color:var(--muted);}
.auth-tabs button.on{background:var(--card);color:var(--ink);box-shadow:0 2px 6px -2px rgba(0,0,0,.15);}
.modal-title{text-align:center;font-size:18px;margin-bottom:6px;}
.modal .input{margin-bottom:11px;}
.modal .btn-block{margin-top:4px;}
.link-btn{display:block;width:100%;text-align:center;background:none;border:none;color:var(--brand);font-weight:600;font-size:13.5px;margin-top:12px;}
.auth-divider{display:flex;align-items:center;gap:12px;margin:16px 0;color:var(--muted);font-size:12px;}
.auth-divider::before,.auth-divider::after{content:"";flex:1;height:1px;background:var(--line);}
.auth-note{font-size:11.5px;color:var(--muted);text-align:center;margin:14px 0 0;}

/* toast */
.toast{position:fixed;bottom:22px;left:50%;transform:translateX(-50%);z-index:80;background:var(--ink);color:#fff;
  padding:12px 20px;border-radius:30px;font-size:13.5px;font-weight:500;box-shadow:0 14px 34px -12px rgba(0,0,0,.5);animation:up .2s ease;}

/* ===================== LANDING ===================== */
.landing{max-width:1080px;margin:0 auto;padding:0 20px 60px;}
.ln-nav{display:flex;align-items:center;justify-content:space-between;padding:20px 0;}
.ln-nav nav{display:flex;align-items:center;gap:22px;}
.ln-nav a{color:var(--ink);text-decoration:none;font-size:14.5px;font-weight:500;}
.ln-nav a:hover{color:var(--brand);}
.hero{display:grid;grid-template-columns:1.05fr .95fr;gap:44px;align-items:center;padding:36px 0 40px;}
.eyebrow{display:inline-block;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.09em;color:var(--brand);background:color-mix(in srgb,var(--brand) 10%,transparent);padding:5px 12px;border-radius:20px;margin-bottom:18px;}
.hero h1{font-size:52px;line-height:1.02;letter-spacing:-.03em;}
.lede{font-size:18px;color:var(--muted);margin:18px 0 26px;max-width:30ch;}
.hero-cta{display:flex;gap:12px;flex-wrap:wrap;}
.hero-sub{display:flex;align-items:center;gap:7px;font-size:13px;color:var(--muted);margin-top:16px;}
.hero-sub .ico{width:15px;height:15px;}
.hero-visual{position:relative;}
.proof-tag{position:absolute;bottom:-14px;left:24px;background:var(--ink);color:#fff;font-size:12.5px;font-weight:600;padding:9px 15px;border-radius:30px;display:flex;align-items:center;gap:8px;box-shadow:0 14px 30px -12px rgba(16,38,46,.6);}
.proof-tag .ico{width:17px;height:17px;color:var(--mint);}

.ba-slider{position:relative;border-radius:20px;overflow:hidden;aspect-ratio:4/3;box-shadow:0 30px 60px -30px rgba(16,38,46,.5);border:1px solid var(--line);touch-action:none;cursor:ew-resize;user-select:none;}
.ba-img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;}
.ba-before{pointer-events:none;}
.ba-label{position:absolute;bottom:14px;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;padding:5px 11px;border-radius:20px;background:rgba(16,38,46,.72);color:#fff;}
.ba-label.before{left:14px;}
.ba-label.after{right:14px;background:var(--mint);color:var(--ink);}
.ba-handle{position:absolute;top:0;bottom:0;width:3px;background:#fff;transform:translateX(-50%);display:flex;align-items:center;justify-content:center;pointer-events:none;}
.ba-handle span{width:38px;height:38px;border-radius:50%;background:#fff;color:var(--ink);display:grid;place-items:center;font-weight:700;box-shadow:0 4px 12px rgba(0,0,0,.25);letter-spacing:-2px;font-size:15px;}

.trust{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin:28px 0;}
.trust-item{display:flex;align-items:center;gap:9px;font-size:13.5px;font-weight:500;background:var(--card);border:1px solid var(--line);border-radius:12px;padding:13px 15px;}
.trust-item .ico{width:18px;height:18px;color:var(--brand);flex:0 0 auto;stroke-width:2.6;}
.ln-section{padding:46px 0;}
.sec-title{font-size:32px;text-align:center;letter-spacing:-.02em;margin-bottom:26px;}
.sec-title.left{text-align:left;}
.steps-row{display:grid;grid-template-columns:repeat(3,1fr);gap:14px;}
.how-card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:20px;display:flex;flex-direction:column;gap:5px;}
.how-num{font-family:var(--mono);font-size:13px;font-weight:600;color:var(--brand);}
.how-card strong{font-family:var(--disp);font-size:17px;margin-top:4px;}
.how-card span{color:var(--muted);font-size:13.5px;}

.example{display:grid;grid-template-columns:1fr 1fr;gap:44px;align-items:center;}
.example-copy p{color:var(--muted);font-size:15.5px;margin:0 0 18px;}
.tick-list{list-style:none;padding:0;margin:0 0 22px;display:flex;flex-direction:column;gap:11px;}
.tick-list li{display:flex;align-items:center;gap:10px;font-size:14.5px;font-weight:500;}
.tick-list .ico{color:var(--brand);width:18px;height:18px;stroke-width:2.6;}
.example-doc{perspective:1200px;}
.mini-report{background:#fff;border-radius:16px;border:1px solid var(--line);padding:18px;box-shadow:0 30px 60px -30px rgba(16,38,46,.4);transform:rotateY(-6deg) rotateX(3deg);}
.mini-head{display:flex;align-items:center;justify-content:space-between;padding-bottom:12px;border-bottom:2px solid var(--brand);margin-bottom:12px;}
.mini-head strong{font-family:var(--disp);font-size:15px;display:block;}
.mini-head span{font-size:12px;color:var(--muted);}
.mini-seal{color:var(--brand);}.mini-seal .ico{width:26px;height:26px;}
.mini-ba{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:12px;}
.mini-ba img{width:100%;height:80px;object-fit:cover;border-radius:9px;}
.mini-rows{display:flex;flex-direction:column;gap:7px;}
.mini-rows i{height:9px;border-radius:5px;background:var(--soft);}

.price-row{grid-template-columns:1fr 1fr;}
.faq{max-width:720px;margin:0 auto;}
.faq-item{background:var(--card);border:1px solid var(--line);border-radius:13px;padding:16px 18px;margin-bottom:10px;cursor:pointer;}
.faq-item.open{border-color:var(--brand);}
.faq-q{display:flex;align-items:center;justify-content:space-between;font-weight:600;font-size:15px;font-family:var(--disp);}
.faq-q .ico{color:var(--muted);transition:.2s;flex:0 0 auto;}
.faq-item.open .faq-q .ico{transform:rotate(180deg);color:var(--brand);}
.faq-a{color:var(--muted);font-size:14px;margin:11px 0 0;}
.ln-footer{display:flex;align-items:center;justify-content:space-between;padding:28px 0;border-top:1px solid var(--line);margin-top:20px;flex-wrap:wrap;gap:12px;}
.ln-footer p{color:var(--muted);font-size:13px;margin:0;}

/* ===================== RESPONSIVE ===================== */
@media(max-width:820px){
  .hero{grid-template-columns:1fr;gap:30px;}
  .hero h1{font-size:40px;}
  .example{grid-template-columns:1fr;gap:28px;}
  .mini-report{transform:none;}
  .steps-row{grid-template-columns:1fr;}
  .trust{grid-template-columns:1fr 1fr;}
  .ln-nav nav a{display:none;}
}
@media(max-width:560px){
  .hero h1{font-size:34px;}
  .lede{font-size:16px;}
  .price-row{grid-template-columns:1fr;}
  .two{grid-template-columns:1fr;}
  .rp-meta{grid-template-columns:repeat(2,1fr);}
  .rp-checks{grid-template-columns:1fr;}
  .rp-pair{grid-template-columns:1fr;}
  .cp-report{padding:24px 18px;}
  .rp-title{font-size:23px;}
  .rp-foot{grid-template-columns:1fr;}
  .sec-title{font-size:26px;}
}

/* ===================== PRINT ===================== */
@media print{
  @page{margin:12mm;}
  .cp-app{background:#fff;}
  body *{visibility:hidden;}
  .cp-print,.cp-print *{visibility:visible;}
  .cp-print{position:absolute;left:0;top:0;width:100%;}
  .cp-no-print{display:none !important;}
  .cp-report{box-shadow:none;border-radius:0;max-width:none;padding:0;-webkit-print-color-adjust:exact;print-color-adjust:exact;}
  .rp-pair img,.rp-issue-photo{-webkit-print-color-adjust:exact;print-color-adjust:exact;}
  .rp-section{break-inside:avoid;}
  .rp-pair{break-inside:avoid;}
}
`;
