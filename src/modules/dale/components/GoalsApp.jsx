import React, { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../lib/api.js";
import { compressPhoto, dataUrlKB } from "../lib/image.js";
import { MAX_GOALS, TROPHIES, trophyById } from "../lib/config.js";
import { signOut } from "../lib/auth.js";
import { Confetti, Field, Trophy3D, TrophyImg } from "./shared.jsx";

const newId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`).slice(0, 36);
const EMPTY = { title: "", motivation: "", quote: "", plan: "", reward: "", trophy: "pinata" };

export default function GoalsApp({ me, setMe, thumbs, onOpenAR, onLoggedOut, onWallChanged, onClose }) {
  const [view, setView] = useState("home"); // home | edit | complete | win
  const [current, setCurrent] = useState(null);
  const [win, setWin] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const goals = me.goals;
  const done = goals.filter((g) => g.completed).length;
  const allDone = goals.length > 0 && done === goals.length;

  const guard = useCallback(async (fn) => {
    setBusy(true); setError("");
    try { return await fn(); }
    catch (e) { if (e.status === 401) { signOut(); onLoggedOut(); } else setError(e.message); }
    finally { setBusy(false); }
  }, [onLoggedOut]);

  const back = () => { setView("home"); setCurrent(null); setError(""); };

  if (view === "edit") return <GoalForm key={current?.id || "new"} goal={current} thumbs={thumbs} busy={busy} error={error} onCancel={back}
    onSave={(form) => guard(async () => {
      const id = current?.id || newId();
      await api.saveGoal(id, form);
      setMe(await api.me()); onWallChanged?.(); back();
    })} />;

  if (view === "complete") return <CompleteForm goal={current} busy={busy} error={error} onCancel={back}
    onSubmit={(payload) => guard(async () => {
      const next = await api.completeGoal(current.id, payload);
      setMe(next); onWallChanged?.();
      const nowAll = next.goals.every((g) => g.completed);
      setWin({ trophy: current.trophy, title: current.title, surprise: nowAll });
      setView("win");
    })} />;

  if (view === "win") return <Win win={win} onDone={back} thumbs={thumbs} />;

  return (
    <div className="dale-home">
      <header className="dale-home-head">
        <div>
          <h2 className="Fredoka">Hola, {me.profile.name} 👋</h2>
          <p className="dale-muted">Máximo {MAX_GOALS} propósitos tech para 2027. ¡Elige los que de verdad quieres!</p>
        </div>
        <NameEditor name={me.profile.name} onSave={(n) => guard(async () => setMe(await api.setName(n)))} />
      </header>

      <div className="dale-progress" role="progressbar" aria-valuemin={0} aria-valuemax={Math.max(goals.length, 1)} aria-valuenow={done}>
        <div style={{ width: goals.length ? `${(done / goals.length) * 100}%` : "0%" }} />
        <span>{goals.length ? `${done} de ${goals.length} cumplidos` : "Aún no tienes propósitos"}</span>
      </div>

      {error && <p className="dale-error" role="alert">{error}</p>}

      <ul className="dale-goals">
        {goals.map((g) => (
          <li key={g.id} className={`dale-goal ${g.completed ? "is-done" : ""}`}>
            <TrophyImg id={g.trophy} thumbs={thumbs} size={84} locked={!g.completed} />
            <div className="dale-goal-body">
              <h3>{g.title}</h3>
              {g.quote && <p className="dale-quote">“{g.quote}”</p>}
              {g.reward && <p className="dale-meta">🎁 {g.reward}</p>}
              {g.completed && <p className="dale-meta dale-win-note">✅ {g.note}</p>}
              <div className="dale-actions">
                {!g.completed && <button className="dale-btn dale-btn-green dale-sm" onClick={() => { setCurrent(g); setView("complete"); }}>Completar</button>}
                <button className="dale-btn dale-btn-ghost dale-sm" onClick={() => { setCurrent(g); setView("edit"); }}>{g.completed ? "Ver" : "Editar"}</button>
                {g.completed && (
                  <label className="dale-switch" title="Aparecerás en el muro de propósitos">
                    <input type="checkbox" checked={!!g.published} disabled={busy}
                      onChange={(e) => guard(async () => { setMe(await api.setPublished(g.id, e.target.checked)); onWallChanged?.(); })} />
                    <span /> Publicado en el muro
                  </label>
                )}
                <button className="dale-link dale-danger" disabled={busy}
                  onClick={() => confirm(`¿Eliminar “${g.title}”?`) && guard(async () => { setMe(await api.deleteGoal(g.id)); onWallChanged?.(); })}>Eliminar</button>
              </div>
            </div>
          </li>
        ))}
      </ul>

      <button className="dale-btn dale-btn-pink dale-add" disabled={goals.length >= MAX_GOALS}
        onClick={() => { setCurrent(null); setView("edit"); }}>
        {goals.length >= MAX_GOALS ? "Llegaste al máximo de 5 propósitos" : "＋ Nuevo propósito"}
      </button>

      <section className={`dale-surprise ${allDone ? "is-unlocked" : ""}`}>
        <TrophyImg id="devuberto" thumbs={thumbs} size={96} locked={!allDone} />
        <div>
          <h3 className="Fredoka">Trofeo sorpresa: Devuberto</h3>
          <p className="dale-muted">{allDone ? "¡Lo lograste! Cumpliste todos tus propósitos." : "Cumple todos tus propósitos para desbloquearlo."}</p>
          {allDone && <button className="dale-btn dale-btn-green dale-sm" onClick={() => { setWin({ trophy: "devuberto", title: "Cumpliste todos tus propósitos", surprise: true }); setView("win"); }}>Ver mi trofeo</button>}
        </div>
      </section>

      <footer className="dale-home-foot">
        <button className="dale-btn dale-btn-purple" onClick={onOpenAR}>📷 Activar realidad aumentada</button>
        <button className="dale-link" onClick={() => { signOut(); onLoggedOut(); }}>Cerrar sesión</button>
      </footer>
    </div>
  );
}

function NameEditor({ name, onSave }) {
  const [edit, setEdit] = useState(false);
  const [v, setV] = useState(name);
  if (!edit) return <button className="dale-link" onClick={() => { setV(name); setEdit(true); }}>✏️ Cambiar nombre</button>;
  return (
    <form className="dale-name-edit" onSubmit={(e) => { e.preventDefault(); if (v.trim()) { onSave(v.trim()); setEdit(false); } }}>
      <input className="dale-input" value={v} maxLength={40} onChange={(e) => setV(e.target.value)} aria-label="Nombre público" autoFocus />
      <button className="dale-btn dale-btn-green dale-sm">Guardar</button>
    </form>
  );
}

function GoalForm({ goal, thumbs, busy, error, onSave, onCancel }) {
  const [f, setF] = useState(() => goal ? {
    title: goal.title, motivation: goal.motivation || "", quote: goal.quote || "",
    plan: goal.plan || "", reward: goal.reward || "", trophy: goal.trophy,
  } : { ...EMPTY });
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));
  return (
    <form className="dale-form dale-goal-form" onSubmit={(e) => { e.preventDefault(); onSave(f); }}>
      <h2 className="Fredoka">{goal ? "Tu propósito" : "Nuevo propósito tech 2027"}</h2>
      <Field label="¿Cuál es tu propósito?" hint="Corto y concreto">
        <input className="dale-input" value={f.title} onChange={set("title")} maxLength={80} placeholder="Ej. Publicar mi primera app en una tienda" required autoFocus />
      </Field>
      <Field label="¿Por qué lo quieres lograr?" hint="Tu motivación">
        <textarea className="dale-input" rows={2} value={f.motivation} onChange={set("motivation")} maxLength={400} />
      </Field>
      <Field label="Tu frase de ánimo" hint="Para los días difíciles">
        <input className="dale-input" value={f.quote} onChange={set("quote")} maxLength={200} placeholder="Ej. Un commit al día" />
      </Field>
      <Field label="Tu plan" hint="Pasos, fechas, hábitos">
        <textarea className="dale-input" rows={3} value={f.plan} onChange={set("plan")} maxLength={800} />
      </Field>
      <Field label="Tu recompensa" hint="El premio que te darás">
        <input className="dale-input" value={f.reward} onChange={set("reward")} maxLength={200} placeholder="Ej. Un viaje a un evento tech" />
      </Field>

      <div className="dale-field">
        <span className="dale-label">Elige tu trofeo 3D <small>lo ganas al completarlo</small></span>
        <Trophy3D id={f.trophy} height={230} className="dale-preview" />
        <div className="dale-picker" role="radiogroup" aria-label="Trofeo">
          {TROPHIES.map((t) => (
            <button type="button" key={t.id} role="radio" aria-checked={f.trophy === t.id} aria-label={t.label}
              className={f.trophy === t.id ? "is-on" : ""} onClick={() => setF((s) => ({ ...s, trophy: t.id }))}>
              <TrophyImg id={t.id} thumbs={thumbs} size={58} />
              <span>{t.label}</span>
            </button>
          ))}
        </div>
      </div>

      {error && <p className="dale-error" role="alert">{error}</p>}
      <div className="dale-row">
        <button type="button" className="dale-btn dale-btn-ghost" onClick={onCancel}>Cancelar</button>
        <button className="dale-btn dale-btn-green" disabled={busy}>{busy ? "Guardando…" : "Guardar propósito"}</button>
      </div>
    </form>
  );
}

function CompleteForm({ goal, busy, error, onSubmit, onCancel }) {
  const [note, setNote] = useState("");
  const [photo, setPhoto] = useState(null);
  const [publish, setPublish] = useState(true);
  const [photoErr, setPhotoErr] = useState("");
  const [working, setWorking] = useState(false);

  const pick = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoErr(""); setWorking(true);
    try { setPhoto(await compressPhoto(file)); } catch (err) { setPhotoErr(err.message); setPhoto(null); }
    finally { setWorking(false); }
  };

  return (
    <form className="dale-form" onSubmit={(e) => { e.preventDefault(); onSubmit({ note, photo: photo || undefined, publish }); }}>
      <h2 className="Fredoka">¡Lo lograste! 🎉</h2>
      <p className="dale-muted">Cuéntanos cómo cumpliste <strong>“{goal.title}”</strong>.</p>
      <Field label="¿Qué lograste o cómo lo lograste?">
        <textarea className="dale-input" rows={4} value={note} onChange={(e) => setNote(e.target.value)} maxLength={800} required autoFocus />
      </Field>
      <Field label="Una foto de tu logro" hint="Opcional · la comprimimos para que pese poquito">
        <input type="file" accept="image/*" onChange={pick} className="dale-input dale-file" />
      </Field>
      {working && <p className="dale-muted">Comprimiendo foto…</p>}
      {photoErr && <p className="dale-error">{photoErr}</p>}
      {photo && (
        <div className="dale-photo">
          <img src={photo} alt="Vista previa de tu foto" />
          <span>{dataUrlKB(photo)} KB</span>
          <button type="button" className="dale-link" onClick={() => setPhoto(null)}>Quitar</button>
        </div>
      )}
      <label className="dale-check">
        <input type="checkbox" checked={publish} onChange={(e) => setPublish(e.target.checked)} />
        Publicar mi logro en el muro de propósitos tech (se verá tu nombre público, tu nota{photo ? " y tu foto" : ""})
      </label>
      {error && <p className="dale-error" role="alert">{error}</p>}
      <div className="dale-row">
        <button type="button" className="dale-btn dale-btn-ghost" onClick={onCancel}>Cancelar</button>
        <button className="dale-btn dale-btn-green" disabled={busy || working}>{busy ? "Guardando…" : "Completar propósito"}</button>
      </div>
    </form>
  );
}

function Win({ win, onDone, thumbs }) {
  const t = trophyById(win.trophy);
  return (
    <div className="dale-win">
      <Confetti />
      <p className="dale-kicker">{win.surprise && win.trophy !== "devuberto" ? "¡Y además!" : "Ganaste un trofeo"}</p>
      <h2 className="Fredoka">{t.label}</h2>
      <p className="dale-muted">{win.title}</p>
      <Trophy3D id={win.trophy} height={300} />
      {win.surprise && win.trophy !== "devuberto" && (
        <div className="dale-surprise is-unlocked">
          <TrophyImg id="devuberto" thumbs={thumbs} size={72} />
          <p>🎁 <strong>¡Cumpliste todos tus propósitos!</strong> Desbloqueaste el trofeo sorpresa: el Devuberto. Míralo en tu panel.</p>
        </div>
      )}
      <button className="dale-btn dale-btn-green" onClick={onDone}>Seguir</button>
    </div>
  );
}
