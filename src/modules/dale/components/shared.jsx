import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { animateTrophy, getThumbs, loadTrophy, makeEnvironment } from "../lib/models.js";

// ---------- miniaturas de trofeos (un solo contexto WebGL) ----------
export function useThumbs() {
  const [thumbs, setThumbs] = useState({});
  useEffect(() => {
    let alive = true;
    getThumbs().then((t) => alive && setThumbs(t)).catch(() => {});
    return () => { alive = false; };
  }, []);
  return thumbs;
}

export function TrophyImg({ id, thumbs, size = 72, locked = false, className = "" }) {
  const src = thumbs[id];
  return (
    <div className={`dale-thumb ${className}`} style={{ width: size, height: size }}>
      {src
        ? <img src={src} alt="" width={size} height={size} draggable={false}
            style={locked ? { filter: "grayscale(1) brightness(.55) contrast(.9)", opacity: 0.75 } : undefined} />
        : <span className="dale-thumb-skeleton" />}
    </div>
  );
}

// ---------- visor 3D interactivo ----------
export function Trophy3D({ id, height = 280, autoRotate = true, className = "" }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let disposed = false;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    el.appendChild(renderer.domElement);
    renderer.domElement.style.cssText = "width:100%;height:100%;display:block;touch-action:pan-y";
    const scene = new THREE.Scene();
    scene.environment = makeEnvironment(renderer);
    const key = new THREE.DirectionalLight(0xffffff, 1.5); key.position.set(2, 3, 3); scene.add(key);
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
    camera.position.set(0.95, 0.75, 2.1);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableZoom = false; controls.enablePan = false;
    controls.autoRotate = autoRotate; controls.autoRotateSpeed = 2.2;
    controls.target.set(0, 0.45, 0);
    let model;
    loadTrophy(id).then((m) => { if (disposed) return; model = m; scene.add(m); });
    const resize = () => {
      const w = el.clientWidth, h = el.clientHeight;
      renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize); ro.observe(el);
    renderer.setAnimationLoop((t) => {
      if (model) { model.position.y = Math.sin(t / 700) * 0.025; animateTrophy(model, t / 1000); }
      controls.update(); renderer.render(scene, camera);
    });
    return () => {
      disposed = true; ro.disconnect(); renderer.setAnimationLoop(null); controls.dispose();
      renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove();
    };
  }, [id, autoRotate]);
  return <div ref={ref} className={`dale-3d ${className}`} style={{ height }} aria-label="Trofeo 3D" />;
}

// ---------- modal ----------
export function Modal({ children, onClose, wide = false, label }) {
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e) => e.key === "Escape" && onClose?.();
    window.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = prev; window.removeEventListener("keydown", onKey); };
  }, [onClose]);
  return (
    <div className="dale-modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()} role="dialog" aria-modal="true" aria-label={label}>
      <div className={`dale-modal ${wide ? "dale-modal-wide" : ""}`}>
        <button className="dale-close" onClick={onClose} aria-label="Cerrar">✕</button>
        {children}
      </div>
    </div>
  );
}

// ---------- confeti ----------
const CANDY = ["amarillo", "azul", "morado", "rojo", "verde"];
export function Confetti({ count = 26 }) {
  const [items] = useState(() => Array.from({ length: count }, (_, i) => ({
    c: CANDY[i % CANDY.length], left: Math.random() * 100, delay: Math.random() * 1.6,
    dur: 2.6 + Math.random() * 2.4, size: 22 + Math.random() * 26, rot: Math.random() * 360,
  })));
  return (
    <div className="dale-confetti" aria-hidden="true">
      {items.map((it, i) => (
        <img key={i} src={`/assets/dale/dulce-${it.c}.png`} alt=""
          style={{ left: `${it.left}%`, width: it.size, animationDelay: `${it.delay}s`, animationDuration: `${it.dur}s`, "--r": `${it.rot}deg` }} />
      ))}
    </div>
  );
}

export const Field = ({ label, hint, children }) => (
  <label className="dale-field">
    <span className="dale-label">{label}{hint && <small>{hint}</small>}</span>
    {children}
  </label>
);
