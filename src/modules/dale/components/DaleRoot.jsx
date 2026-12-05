import React, { Suspense, lazy, useCallback, useEffect, useState } from "react";
import { api } from "../lib/api.js";
import { loadSession, signOut } from "../lib/auth.js";
import AuthPanel from "./AuthPanel.jsx";
import GoalsApp from "./GoalsApp.jsx";
import TipsSky from "./TipsSky.jsx";
import Wall from "./Wall.jsx";
import { Field, Modal, useThumbs } from "./shared.jsx";

// El AR (three + MindAR + TensorFlow) pesa bastante: solo se descarga al activarlo.
const ARView = lazy(() => import("./ARView.jsx"));

export default function DaleRoot() {
  const thumbs = useThumbs();
  const [session, setSession] = useState(null);
  const [me, setMe] = useState(null);
  const [panel, setPanel] = useState(null); // "app" | "tip" | "ar"
  const [wallKey, setWallKey] = useState(0);
  const [tipsKey, setTipsKey] = useState(0);
  const [toast, setToast] = useState("");

  const loadMe = useCallback(async () => {
    try { setMe(await api.me()); return true; }
    catch (e) { if (e.status === 401) { signOut(); setSession(null); setMe(null); } return false; }
  }, []);

  useEffect(() => {
    const s = loadSession();
    if (s) { setSession(s); loadMe(); }
  }, [loadMe]);

  useEffect(() => {
    const onOpen = (e) => setPanel(e.detail?.view || "app");
    window.addEventListener("dale:open", onOpen);
    // permite abrir con #mis-objetivos / #ar desde enlaces o QR
    const fromHash = () => {
      const h = location.hash;
      if (h === "#mis-objetivos" || h === "#mis-propositos") setPanel("app");
      if (h.startsWith("#ar")) setPanel("ar");
    };
    fromHash();
    window.addEventListener("hashchange", fromHash);
    return () => { window.removeEventListener("dale:open", onOpen); window.removeEventListener("hashchange", fromHash); };
  }, []);

  const flash = (m) => { setToast(m); setTimeout(() => setToast(""), 3500); };
  const closePanel = () => { setPanel(null); if (location.hash === "#mis-objetivos" || location.hash === "#mis-propositos" || location.hash.startsWith("#ar")) history.replaceState(null, "", location.pathname); };
  const loggedOut = useCallback(() => { setSession(null); setMe(null); setPanel(null); }, []);
  const onAuth = (s) => { setSession(s); loadMe(); };
  const goals = me?.goals || [];
  const allDone = goals.length > 0 && goals.every((g) => g.completed);
  const needsAuth = (panel === "app" || panel === "tip") && !session;
  // al registrarse pedimos el nombre público (aparece junto a tips y logros publicados)
  const needsName = (panel === "app" || panel === "tip") && !!session && !!me && !me.profile.nameSet;

  return (
    <>
      <section id="muro" className="dale-section">
        <h2 className="dale-h2 Fredoka">Muro de los propósitos tech</h2>
        <p className="dale-lead">Personas de la comunidad que ya cumplieron al menos un propósito y quisieron compartirlo. Cada insignia es el trofeo que eligieron para representarlo.</p>
        <Wall refreshKey={wallKey} onJoin={() => setPanel("app")} />
      </section>

      <section id="tips" className="dale-section">
        <h2 className="dale-h2 Fredoka">Tips para alcanzar tu objetivo</h2>
        <p className="dale-lead">Consejos de la comunidad flotando como hojitas de papel. Atrapa una, léela… y deja la tuya.</p>
        <TipsSky refreshKey={tipsKey} onAddTip={() => setPanel("tip")} />
      </section>

      {needsAuth && (
        <Modal onClose={closePanel} label="Iniciar sesión">
          <AuthPanel onDone={onAuth}
            reason={panel === "tip" ? "Para agregar un tip necesitas iniciar sesión. Pon tu correo y te enviamos un código." : undefined} />
        </Modal>
      )}

      {needsName && (
        <Modal onClose={closePanel} label="Tu nombre">
          <NameStep initial={me.profile.name} onDone={(next) => setMe(next)} />
        </Modal>
      )}

      {panel === "app" && session && !needsName && (
        <Modal onClose={closePanel} wide label="Mis propósitos">
          {me
            ? <GoalsApp me={me} setMe={setMe} thumbs={thumbs} onLoggedOut={loggedOut}
                onOpenAR={() => setPanel("ar")} onWallChanged={() => setWallKey((k) => k + 1)} onClose={closePanel} />
            : <p className="dale-muted dale-center">Cargando tus propósitos…</p>}
        </Modal>
      )}

      {panel === "tip" && session && me && !needsName && (
        <Modal onClose={closePanel} label="Agregar un tip">
          <TipForm onDone={() => { closePanel(); setTipsKey((k) => k + 1); flash("¡Tu tip ya está flotando! 🎉"); }} />
        </Modal>
      )}

      {panel === "ar" && (
        <Suspense fallback={<div className="dale-ar"><div className="dale-ar-center"><div className="dale-spinner" /><p>Abriendo el calendario interactivo…</p></div></div>}>
          <ARView goals={goals} allDone={allDone} loggedIn={!!session} onClose={closePanel} onAction={() => setPanel("app")} />
        </Suspense>
      )}

      {toast && <div className="dale-toast" role="status">{toast}</div>}
    </>
  );
}

function TipForm({ onDone }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError("");
    try { await api.addTip(text); onDone(); } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  return (
    <form className="dale-form" onSubmit={submit}>
      <h2 className="Fredoka">Agrega un tip</h2>
      <p className="dale-muted">Comparte algo que te ayude a alcanzar tus propósitos. Aparecerá como una hojita flotando para toda la comunidad (máx. 3 por persona).</p>
      <Field label="Tu tip">
        <textarea className="dale-input" rows={4} maxLength={240} value={text} onChange={(e) => setText(e.target.value)} required autoFocus />
        <small className="dale-count">{text.length}/240</small>
      </Field>
      {error && <p className="dale-error" role="alert">{error}</p>}
      <button className="dale-btn dale-btn-green" disabled={busy}>{busy ? "Enviando…" : "Soltar mi hojita"}</button>
    </form>
  );
}

function NameStep({ initial, onDone }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async (e) => {
    e.preventDefault();
    const n = name.trim();
    if (n.length < 2) return setError("Escribe tu nombre (mínimo 2 letras)");
    setBusy(true); setError("");
    try { onDone(await api.setName(n)); } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  return (
    <form className="dale-form" onSubmit={submit}>
      <img src="/assets/dale/pinata.png" alt="" width="96" height="96" className="dale-auth-pinata" style={{ justifySelf: "center" }} />
      <h2 className="Fredoka" style={{ textAlign: "center" }}>¿Cómo te llamamos?</h2>
      <p className="dale-muted" style={{ textAlign: "center" }}>
        Este nombre aparecerá junto a tus tips y logros cuando los publiques. Nunca mostramos tu correo.
      </p>
      <Field label="Tu nombre público" hint="Puede ser tu nombre o un apodo">
        <input className="dale-input" value={name} onChange={(e) => setName(e.target.value)} maxLength={40}
          placeholder={initial ? `Ej. ${initial}` : "Ej. Chema"} autoComplete="given-name" autoFocus required />
      </Field>
      {error && <p className="dale-error" role="alert">{error}</p>}
      <button className="dale-btn dale-btn-green" disabled={busy}>{busy ? "Guardando…" : "Continuar"}</button>
    </form>
  );
}
