import React, { useState } from "react";
import { start, verify, resend } from "../lib/auth.js";
import { Field } from "./shared.jsx";

export default function AuthPanel({ onDone, reason }) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [pending, setPending] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");

  const run = async (fn) => {
    setBusy(true); setError(""); setNote("");
    try { await fn(); } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  const sendCode = (e) => {
    e.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError("Escribe un correo válido");
    run(async () => { setPending(await start(email)); setCode(""); });
  };
  const confirm = (e) => {
    e.preventDefault();
    if (code.replace(/\s/g, "").length < 6) return setError("El código tiene 6 dígitos");
    run(async () => onDone(await verify(pending, code)));
  };

  return (
    <div className="dale-auth">
      <img src="/assets/dale/pinata.png" alt="" className="dale-auth-pinata" width="120" height="120" />
      <h2 className="Fredoka">{pending ? "Revisa tu correo" : "Entra a tus propósitos"}</h2>
      <p className="dale-muted">
        {pending
          ? <>Te enviamos un código de 6 dígitos a <strong>{pending.email}</strong>. Escríbelo para continuar.</>
          : reason || "Sin contraseñas: pon tu correo y te mandamos un código de confirmación. Si es tu primera vez, creamos tu cuenta automáticamente."}
      </p>
      {!pending ? (
        <form onSubmit={sendCode} className="dale-form">
          <Field label="Tu correo">
            <input type="email" autoComplete="email" inputMode="email" placeholder="tu@correo.com" value={email}
              onChange={(e) => setEmail(e.target.value)} className="dale-input" autoFocus required />
          </Field>
          {error && <p className="dale-error" role="alert">{error}</p>}
          <button className="dale-btn dale-btn-green" disabled={busy}>{busy ? "Enviando…" : "Enviarme el código"}</button>
        </form>
      ) : (
        <form onSubmit={confirm} className="dale-form">
          <Field label="Código de confirmación">
            <input inputMode="numeric" autoComplete="one-time-code" placeholder="123456" maxLength={8} value={code}
              onChange={(e) => setCode(e.target.value)} className="dale-input dale-code" autoFocus required />
          </Field>
          {error && <p className="dale-error" role="alert">{error}</p>}
          {note && <p className="dale-ok">{note}</p>}
          <button className="dale-btn dale-btn-green" disabled={busy}>{busy ? "Verificando…" : "Entrar"}</button>
          <div className="dale-row">
            <button type="button" className="dale-link" disabled={busy}
              onClick={() => run(async () => { setPending(await resend(pending)); setNote("Te enviamos un código nuevo."); })}>Reenviar código</button>
            <button type="button" className="dale-link" onClick={() => { setPending(null); setError(""); }}>Cambiar correo</button>
          </div>
        </form>
      )}
    </div>
  );
}
