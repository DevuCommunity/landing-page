import React, { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../lib/api.js";
import { Modal } from "./shared.jsx";

const SEED = [
  { id: "s1", text: "Divide tu objetivo en pasos de 10 minutos. Lo difícil es empezar, no continuar.", name: "Devu" },
  { id: "s2", text: "Cuéntale tu meta a alguien de la comunidad: la gente que te acompaña te empuja más lejos.", name: "Devu" },
  { id: "s3", text: "Celebra los avances pequeños. Un commit, una página leída o una pregunta bien hecha también cuentan.", name: "Devu" },
  { id: "s4", text: "Si te atoras, pide ayuda en voz alta. Todos hemos sido principiantes en algo.", name: "Devu" },
];
const COLORS = ["#99F2BF", "#FFA5BE", "#ffe27a", "#9fd3ff", "#d8b4f5", "#ffd0a6"];

export default function TipsSky({ refreshKey, onAddTip }) {
  const wrap = useRef(null);
  const canvas = useRef(null);
  const state = useRef({ papers: [], w: 0, h: 0, mouse: null, hover: -1 });
  const [tips, setTips] = useState(SEED);
  const [open, setOpen] = useState(null);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    api.tips().then((d) => { setTips([...d.tips, ...SEED]); setError(""); }).catch(() => setError("No pudimos cargar los tips más recientes."));
  }, []);
  useEffect(() => { load(); }, [load, refreshKey]);

  // construir hojitas cuando cambian los tips
  useEffect(() => {
    const s = state.current;
    const old = new Map(s.papers.map((p) => [p.tip.id, p]));
    s.papers = tips.map((tip, i) => old.get(tip.id) || ({
      tip, x: Math.random() * (s.w || 800), y: Math.random() * (s.h || 480),
      vx: (Math.random() - 0.5) * 0.18, vy: -(0.1 + Math.random() * 0.24),
      size: 74 + Math.random() * 30, rot: Math.random() * 6.28, phase: Math.random() * 6.28,
      sway: 0.25 + Math.random() * 0.35, color: COLORS[i % COLORS.length], z: Math.random(),
    }));
  }, [tips]);

  useEffect(() => {
    const cv = canvas.current, box = wrap.current;
    const ctx = cv.getContext("2d");
    const s = state.current;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      s.w = box.clientWidth; s.h = box.clientHeight;
      cv.width = s.w * dpr; cv.height = s.h * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize); ro.observe(box);

    const pose = (p, t) => ({
      x: p.x, y: p.y,
      a: Math.sin(t * 0.0009 * p.sway * 4 + p.phase) * 0.45 + (p.rot - 3.14) * 0.08,
    });
    const draw = (p, t, hovered) => {
      const { x, y, a } = pose(p, t);
      const sc = (0.8 + p.z * 0.4) * (hovered ? 1.12 : 1);
      const w = p.size * sc, h = w * 1.2, r = 8, fold = w * 0.26;
      ctx.save(); ctx.translate(x, y); ctx.rotate(a);
      ctx.shadowColor = "rgba(0,0,0,.35)"; ctx.shadowBlur = 14; ctx.shadowOffsetY = 6;
      ctx.fillStyle = p.color; ctx.beginPath();
      ctx.moveTo(-w / 2 + r, -h / 2); ctx.lineTo(w / 2 - fold, -h / 2); ctx.lineTo(w / 2, -h / 2 + fold);
      ctx.lineTo(w / 2, h / 2 - r); ctx.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
      ctx.lineTo(-w / 2 + r, h / 2); ctx.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
      ctx.lineTo(-w / 2, -h / 2 + r); ctx.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2); ctx.fill();
      ctx.shadowColor = "transparent";
      ctx.fillStyle = "rgba(0,0,0,.14)"; ctx.beginPath();
      ctx.moveTo(w / 2 - fold, -h / 2); ctx.lineTo(w / 2 - fold, -h / 2 + fold); ctx.lineTo(w / 2, -h / 2 + fold); ctx.fill();
      ctx.fillStyle = "rgba(1,17,38,.38)";
      for (let i = 0; i < 4; i++) ctx.fillRect(-w / 2 + 10, -h / 2 + fold + 8 + i * 11, (w - 20) * (i === 3 ? 0.55 : 1 - (i % 2) * 0.18), 4);
      ctx.restore();
    };

    let raf, last = performance.now();
    const loop = (t) => {
      const dt = Math.min(48, t - last) / 16.7; last = t;
      ctx.clearRect(0, 0, s.w, s.h);
      const order = [...s.papers].sort((a, b) => a.z - b.z);
      for (const p of s.papers) {
        if (!reduce) { p.x += (p.vx + Math.sin(t * 0.0004 + p.phase) * 0.12) * dt; p.y += p.vy * dt; }
        // flotan hacia arriba y reaparecen por abajo
        if (p.y < -90) { p.y = s.h + 80; p.x = Math.random() * s.w; }
        if (p.x < -90) p.x = s.w + 80;
        if (p.x > s.w + 90) p.x = -80;
      }
      order.forEach((p) => draw(p, t, s.papers[s.hover] === p));
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    const hit = (ev) => {
      const r = cv.getBoundingClientRect();
      const mx = ev.clientX - r.left, my = ev.clientY - r.top;
      const t = performance.now();
      let best = -1, bz = -1;
      s.papers.forEach((p, i) => {
        const { x, y, a } = pose(p, t);
        const sc = 0.8 + p.z * 0.4, w = p.size * sc, h = w * 1.2;
        const dx = mx - x, dy = my - y, c = Math.cos(-a), sn = Math.sin(-a);
        const lx = dx * c - dy * sn, ly = dx * sn + dy * c;
        if (Math.abs(lx) <= w / 2 + 6 && Math.abs(ly) <= h / 2 + 6 && p.z >= bz) { best = i; bz = p.z; }
      });
      return best;
    };
    const onMove = (e) => { s.hover = hit(e); cv.style.cursor = s.hover >= 0 ? "pointer" : "default"; };
    const onClick = (e) => { const i = hit(e); if (i >= 0) setOpen(s.papers[i].tip); };
    cv.addEventListener("pointermove", onMove); cv.addEventListener("click", onClick);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); cv.removeEventListener("pointermove", onMove); cv.removeEventListener("click", onClick); };
  }, []);

  return (
    <div>
      <div ref={wrap} className="dale-sky">
        <canvas ref={canvas} aria-label="Tips flotando como hojitas de papel. Toca una para leerla." />
        <p className="dale-sky-hint">Toca una hojita para leer su tip ✨</p>
      </div>
      <ul className="dale-sr-only">{tips.map((t) => <li key={t.id}>{t.text} — {t.name}</li>)}</ul>
      {error && <p className="dale-muted">{error}</p>}
      <div className="dale-center">
        <button className="dale-btn dale-btn-pink" onClick={onAddTip}>✍️ Agregar un tip</button>
      </div>
      {open && (
        <Modal onClose={() => setOpen(null)} label="Tip">
          <div className="dale-tip-open">
            <p className="dale-kicker">Un tip de {open.name}</p>
            <p className="dale-tip-text">“{open.text}”</p>
          </div>
        </Modal>
      )}
    </div>
  );
}
