import React, { useEffect, useRef, useState } from "react";
import { startAR } from "../lib/ar-engine.js";

export default function ARView({ goals, allDone, loggedIn, onClose, onAction }) {
  const box = useRef(null);
  const [state, setState] = useState("loading");
  const [error, setError] = useState("");
  const [info, setInfo] = useState(null);
  const [dbg, setDbg] = useState(null);

  const done = goals.filter((g) => g.completed).length;
  const pending = goals.length - done;
  const showcase = done === 0; // pasarela de trofeos: aún no hay propósitos cumplidos
  const debug = typeof location !== "undefined" && /debug/.test(location.hash + location.search);

  // mensaje cuando se ve la pasarela
  const promo = !loggedIn
    ? { text: "Aún no tienes propósitos. Inicia sesión y empieza tu camino.", cta: "Iniciar sesión" }
    : !goals.length
      ? { text: "Aún no tienes propósitos. Da de alta los tuyos y empieza tu camino.", cta: "Crear mis propósitos" }
      : { text: "Cumple tu primer propósito y tu trofeo aparecerá aquí, en su mes.", cta: "Ver mis propósitos" };

  const hint = allDone
    ? "¡Lo lograste todo! Toca un trofeo 🎉"
    : `Toca un trofeo · te faltan ${pending} propósito${pending === 1 ? "" : "s"} para el Devuberto de la suerte`;

  useEffect(() => {
    let session; let timer; let cancelled = false;
    startAR({ container: box.current, goals, allDone, onSelect: setInfo, onState: (s) => !cancelled && setState(s) })
      .then((s) => { if (cancelled) s.stop(); else { session = s; if (debug) timer = setInterval(() => setDbg({ ...s.stats }), 500); } })
      .catch((e) => { if (!cancelled) setError(e.message || "No pudimos abrir el calendario interactivo"); });
    return () => { cancelled = true; clearInterval(timer); session?.stop(); };
  }, []);

  const searching = !error && (state === "scanning" || state === "lost");

  return (
    <div className="dale-ar" role="dialog" aria-label="Calendario interactivo">
      <div ref={box} className="dale-ar-stage" />
      <div className="dale-ar-title">Calendario interactivo</div>
      <button className="dale-ar-close" onClick={onClose} aria-label="Cerrar calendario interactivo">✕</button>

      {!error && state === "loading" && (
        <div className="dale-ar-center"><div className="dale-spinner" /><p>Preparando la cámara y el calendario…</p></div>
      )}
      {searching && (
        <div className="dale-ar-guide">
          <div className="dale-ar-frame"><i /><i /><i /><i /></div>
          <p>Apunta la cámara al <strong>calendario que te regalamos en el evento</strong></p>
          <a href="/assets/ar/calendario-2027.jpg" target="_blank" rel="noopener">¿Aún no lo tienes? Pruébalo con la imagen en otra pantalla</a>
        </div>
      )}
      {error && (
        <div className="dale-ar-center dale-ar-error">
          <p>📷 {error}</p>
          <button className="dale-btn dale-btn-pink" onClick={onClose}>Volver</button>
        </div>
      )}
      {debug && (
        <pre className="dale-ar-debug">{`estado: ${state}${error ? ` · ${error}` : ""}
video: ${dbg?.video ?? "-"}
ciclos: ${dbg?.frames ?? 0} · ms/ciclo: ${dbg?.lastMs ?? 0}
puntos detectados (último): ${dbg?.points ?? 0}
emparejados: ${dbg?.matched ?? 0}
err: ${dbg?.error || "-"}`}</pre>
      )}

      {state === "found" && showcase && !info && (
        <div className="dale-ar-promo">
          <p>{promo.text}</p>
          <button className="dale-btn dale-btn-green dale-sm" onClick={onAction}>{promo.cta}</button>
        </div>
      )}
      {state === "found" && !showcase && !info && <div className="dale-ar-hint">{hint}</div>}
      {info && (
        <button className="dale-ar-info" onClick={() => setInfo(null)}>
          <strong>{info.title}</strong><span>{info.subtitle}</span>
        </button>
      )}
    </div>
  );
}
