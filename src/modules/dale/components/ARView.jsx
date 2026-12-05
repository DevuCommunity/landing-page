import React, { useEffect, useRef, useState } from "react";
import { startAR } from "../lib/ar-engine.js";

export default function ARView({ goals, allDone, onClose }) {
  const box = useRef(null);
  const [state, setState] = useState("loading");
  const [error, setError] = useState("");
  const [info, setInfo] = useState(null);
  const [dbg, setDbg] = useState(null);
  const done = goals.filter((g) => g.completed).length;
  const pending = goals.length - done;
  const hint = !goals.length ? "Estos son los trofeos que puedes ganar ✨"
    : !done ? "Cumple un propósito y tu trofeo aparecerá aquí ✨"
    : allDone ? "¡Lo lograste todo! Toca un trofeo 🎉"
    : `Toca un trofeo · te faltan ${pending} propósito${pending === 1 ? "" : "s"} para el Devuberto`;
  const debug = typeof location !== "undefined" && /debug/.test(location.hash + location.search);

  useEffect(() => {
    let session; let timer; let cancelled = false;
    startAR({ container: box.current, goals, allDone, onSelect: setInfo, onState: (s) => !cancelled && setState(s) })
      .then((s) => { if (cancelled) s.stop(); else { session = s; if (debug) timer = setInterval(() => setDbg({ ...s.stats }), 500); } })
      .catch((e) => { if (!cancelled) setError(e.message || "No pudimos iniciar la realidad aumentada"); });
    return () => { cancelled = true; clearInterval(timer); session?.stop(); };
  }, []);

  return (
    <div className="dale-ar" role="dialog" aria-label="Realidad aumentada">
      <div ref={box} className="dale-ar-stage" />
      <button className="dale-ar-close" onClick={onClose} aria-label="Cerrar realidad aumentada">✕</button>

      {!error && state === "loading" && (
        <div className="dale-ar-center"><div className="dale-spinner" /><p>Preparando la cámara y el calendario…</p></div>
      )}
      {!error && (state === "scanning" || state === "lost") && (
        <div className="dale-ar-guide">
          <div className="dale-ar-frame"><i /><i /><i /><i /></div>
          <p>Apunta la cámara al <strong>calendario Devu 2027</strong></p>
          <a href="/assets/ar/calendario-2027.jpg" target="_blank" rel="noopener">¿No lo tienes aquí? Ábrelo en otra pantalla</a>
        </div>
      )}
      {error && (
        <div className="dale-ar-center dale-ar-error">
          <p>📷 {error}</p>
          <button className="dale-btn dale-btn-pink" onClick={onClose}>Volver</button>
        </div>
      )}
      {info && (
        <button className="dale-ar-info" onClick={() => setInfo(null)}>
          <strong>{info.title}</strong><span>{info.subtitle}</span>
        </button>
      )}
      {debug && (
        <pre className="dale-ar-debug">{`estado: ${state}${error ? ` · ${error}` : ""}
video: ${dbg?.video ?? "-"}
ciclos: ${dbg?.frames ?? 0} · ms/ciclo: ${dbg?.lastMs ?? 0}
puntos detectados (último): ${dbg?.points ?? 0}
emparejados: ${dbg?.matched ?? 0}
err: ${dbg?.error || "-"}`}</pre>
      )}
      {state === "found" && !info && <div className="dale-ar-hint">{hint}</div>}
    </div>
  );
}
