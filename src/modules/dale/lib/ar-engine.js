// Motor de realidad aumentada en el navegador: sin instalar nada.
// Usa el Controller de MindAR (tracking de imagen) + three.js. El target es el calendario 2027 de Devu.
import * as THREE from "three";
import { animateTrophy, loadTrophy, makeEnvironment } from "./models.js";
import { TROPHIES } from "./config.js";

export const TARGET_MIND = "/assets/ar/calendario-2027.mind";
const MINDAR_URL = "/assets/ar/vendor/mindar-image.prod.js"; // MindAR 1.2.5 (MIT), vendorizado para no depender del paquete nativo `canvas`
const IMG_W = 854, IMG_H = 1280; // px del calendario → unidades: ancho del calendario = 1

// centro de cada mes (px sobre la imagen del calendario)
const monthCenter = (m) => {
  const col = m % 3, row = Math.floor(m / 3);
  const px = 156 + col * 270.5, py = 283 + row * 267.5;
  return new THREE.Vector3(px / IMG_W - 0.5, (0.5 - py / IMG_H) * (IMG_H / IMG_W), 0.07);
};

// import() nativo del navegador: el archivo vive en /public y no debe pasar por el bundler
const nativeImport = new Function("u", "return import(u)");

// ---- dónde va cada trofeo: sobre el mes en que se cumplió (máx. 3 por mes; el resto pasa al mes siguiente) ----
const CAL_YEAR = 2027, PER_MONTH = 3;
const SIZE_BY_COUNT = { 1: 0.17, 2: 0.125, 3: 0.1, 4: 0.08, 5: 0.07 };
const monthOf = (ms) => {
  const d = new Date(ms || Date.now());
  const y = d.getFullYear();
  return y < CAL_YEAR ? 0 : y > CAL_YEAR ? 11 : d.getMonth(); // antes de 2027 → enero; después → diciembre
};
/** completed: [{... completedAt}] → [{ goal, month, size, pos }] */
export function layoutByMonth(completed) {
  const counts = Array(12).fill(0);
  const placed = [...completed].sort((a, b) => (a.completedAt || 0) - (b.completedAt || 0)).map((goal) => {
    let m = monthOf(goal.completedAt);
    while (counts[m] >= PER_MONTH && m < 11) m++; // se desborda al mes siguiente
    counts[m]++;
    return { goal, month: m };
  });
  const seen = Array(12).fill(0);
  return placed.map((p) => {
    const n = Math.min(counts[p.month], 5), i = seen[p.month]++;
    const size = SIZE_BY_COUNT[n], spacing = size * 1.1;
    const c = monthCenter(p.month);
    return { ...p, size, pos: new THREE.Vector3(c.x + (i - (counts[p.month] - 1) / 2) * spacing, c.y - 0.03, c.z) };
  });
}
// estos no giran: solo flotan suavemente arriba y abajo, de frente al espectador
const NO_SPIN = new Set(["cangrejo", "colibri", "flor", "devuberto"]);
const fmtDate = (ms) => new Date(ms).toLocaleDateString("es-MX", { day: "numeric", month: "long", year: "numeric" });

/**
 * @param {object} o
 * @param {HTMLElement} o.container
 * @param {Array<{id,title,trophy,completed}>} o.goals  propósitos del usuario (sin ninguno cumplido = pasarela de trofeos)
 * @param {boolean} o.allDone   ¿completó todos? → desbloquea al Devuberto de la suerte
 * @param {(info:object|null)=>void} o.onSelect  al tocar un trofeo
 * @param {(state:'loading'|'scanning'|'found'|'lost')=>void} o.onState
 */
export async function startAR({ container, goals, allDone, onSelect, onState }) {
  onState?.("loading");
  const nav = navigator.mediaDevices;
  if (!nav?.getUserMedia) throw new Error("Tu navegador no permite usar la cámara. Prueba con Chrome o Safari actualizados.");

  // --- cámara ---
  const video = document.createElement("video");
  video.setAttribute("playsinline", ""); video.setAttribute("muted", ""); video.setAttribute("autoplay", "");
  video.muted = true;
  // max-width/height:none → el reset de Tailwind (video{max-width:100%;height:auto}) recortaría el video
  Object.assign(video.style, { position: "absolute", top: "0", left: "0", zIndex: "0", maxWidth: "none", maxHeight: "none" });
  container.appendChild(video);
  let stream;
  try {
    stream = await nav.getUserMedia({ audio: false, video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } } });
  } catch (e) {
    video.remove();
    throw new Error(e?.name === "NotAllowedError"
      ? "Necesitamos permiso para usar la cámara. Actívalo en los ajustes del navegador."
      : "No pudimos abrir la cámara de tu dispositivo.");
  }
  video.srcObject = stream;
  await new Promise((res) => video.addEventListener("loadedmetadata", res, { once: true }));
  await video.play().catch(() => {});
  // iOS Safari a veces reporta 0x0 hasta que el video realmente corre: esperamos a tener dimensiones
  for (let i = 0; i < 40 && !(video.videoWidth > 0 && video.videoHeight > 0); i++) await new Promise((r) => setTimeout(r, 100));
  if (!(video.videoWidth > 0)) { stream.getTracks().forEach((t) => t.stop()); video.remove(); throw new Error("La cámara no entregó imagen. Cierra otras apps que la usen e inténtalo otra vez."); }

  // MindAR lee `video.width/height` (atributos) para dibujar el cuadro: sin ellos es 0x0 y el tracker ve negro
  video.setAttribute("width", String(video.videoWidth));
  video.setAttribute("height", String(video.videoHeight));

  // --- three ---
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  Object.assign(renderer.domElement.style, { position: "absolute", top: "0", left: "0", zIndex: "1", touchAction: "none", maxWidth: "none" });
  container.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  scene.environment = makeEnvironment(renderer);
  const sun = new THREE.DirectionalLight(0xffffff, 1.4); sun.position.set(0.5, 1, 1.5); scene.add(sun);
  const camera = new THREE.PerspectiveCamera();

  const anchor = new THREE.Group();
  anchor.visible = false; anchor.matrixAutoUpdate = false;
  scene.add(anchor);

  // --- contenido ---
  const floaters = []; // { obj, base:Vector3, phase, spin, pop }
  const pickables = [];
  const add = async ({ id, pos, size, info, ghost, spin = 0.6 }) => {
    const m = await loadTrophy(id);
    if (ghost) {
      m.traverse((o) => { if (o.isMesh) { o.material.color.set(0x8fa3c7); o.material.transparent = true; o.material.opacity = 0.28; o.material.metalness = 0; o.material.emissive?.set(0x000000); } });
    }
    const holder = new THREE.Group();
    holder.add(m);
    m.scale.setScalar(size);
    holder.position.copy(pos);
    holder.scale.setScalar(0.001);
    anchor.add(holder);
    const still = NO_SPIN.has(id);
    const f = { obj: holder, base: pos.clone(), phase: Math.random() * 6, spin: still ? 0 : spin, still, born: -1, inner: m };
    floaters.push(f);
    m.traverse((o) => { if (o.isMesh) { o.userData.info = info; o.userData.root = holder; } });
    if (info) pickables.push(m);
  };

  // Sin propósitos cumplidos (o sin sesión) → "pasarela": un trofeo a la vez al centro del calendario.
  const showcase = !goals.some((g) => g.completed);
  const jobs = [];
  if (!showcase) {
    layoutByMonth(goals.filter((g) => g.completed)).forEach(({ goal: g, pos, size }) => jobs.push(add({
      id: g.trophy, pos, size,
      info: { title: g.title, subtitle: `¡Cumplido! 🎉 ${g.completedAt ? fmtDate(g.completedAt) : ""}`.trim(), trophy: g.trophy, completed: true },
    })));
    jobs.push(add({
      id: "devuberto", pos: new THREE.Vector3(0.18, 0.76, 0.05), size: 0.42, ghost: !allDone,
      info: { title: "Devuberto de la suerte", subtitle: allDone ? "¡Cumpliste todos tus propósitos!" : "Cumple todos tus propósitos para desbloquearlo", trophy: "devuberto", completed: allDone },
    }));
  }
  await Promise.all(jobs);

  // --- brillitos ---
  const sparkTex = (() => {
    const c = document.createElement("canvas"); c.width = c.height = 64;
    const g = c.getContext("2d");
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, "rgba(255,255,255,1)"); grd.addColorStop(0.3, "rgba(255,255,255,.55)"); grd.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
    g.fillStyle = "rgba(255,255,255,.95)"; g.beginPath(); // estrella de 4 puntas
    g.moveTo(32, 2); g.lineTo(37, 27); g.lineTo(62, 32); g.lineTo(37, 37); g.lineTo(32, 62); g.lineTo(27, 37); g.lineTo(2, 32); g.lineTo(27, 27); g.closePath(); g.fill();
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; return tex;
  })();
  const SPARK_COLORS = [0xffffff, 0xfff3b0, 0xffc0e8, 0xb8f0ff, 0xc6ffd9];
  const sparks = [];
  const burst = (center, n = 28) => {
    for (let i = 0; i < n; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: sparkTex, color: SPARK_COLORS[i % SPARK_COLORS.length], transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      const a = Math.random() * Math.PI * 2, r = Math.random() * 0.06, speed = 0.12 + Math.random() * 0.42;
      sp.position.set(center.x + Math.cos(a) * r, center.y + Math.sin(a) * r, center.z + (Math.random() - 0.3) * 0.08);
      anchor.add(sp);
      sparks.push({ sp, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed + 0.06, vz: (Math.random() - 0.2) * 0.12, life: 0.8 + Math.random() * 0.6, age: 0, size: 0.035 + Math.random() * 0.06, rot: (Math.random() - 0.5) * 6 });
    }
  };

  // --- pasarela de trofeos ---
  const CENTER = new THREE.Vector3(0, 0.02, 0.18);
  const slides = [];
  if (showcase) {
    const order = [...TROPHIES.map((t) => ({ id: t.id, label: t.label })), { id: "devuberto", label: "Devuberto de la suerte" }];
    const models = await Promise.all(order.map((o) => loadTrophy(o.id)));
    order.forEach((o, i) => {
      const m = models[i];
      const holder = new THREE.Group();
      holder.add(m); m.scale.setScalar(0.38);
      holder.position.copy(CENTER); holder.scale.setScalar(0.001); holder.visible = false;
      anchor.add(holder);
      const info = { title: o.label, subtitle: "Este podría ser tu trofeo", trophy: o.id };
      m.traverse((x) => { if (x.isMesh) { x.userData.info = info; x.userData.root = holder; } });
      pickables.push(m);
      slides.push({ holder, m, still: NO_SPIN.has(o.id) });
    });
  }
  const car = { i: 0, t0: -1, phase: "in" };
  const SHOW_IN = 0.7, SHOW_HOLD = 2.4, SHOW_OUT = 0.4;

  // --- tracking ---
  const { Controller } = await nativeImport(MINDAR_URL);
  let found = false;
  const post = new THREE.Matrix4();
  const hidden = new THREE.Matrix4().set(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1);
  const controller = new Controller({
    inputWidth: video.videoWidth, inputHeight: video.videoHeight, maxTrack: 1,
    onUpdate: (d) => {
      if (d.type !== "updateMatrix" || d.targetIndex !== 0) return;
      if (d.worldMatrix) {
        const m = new THREE.Matrix4(); m.elements = [...d.worldMatrix]; m.multiply(post);
        anchor.matrix = m; anchor.visible = true;
        if (!found) {
          found = true; onState?.("found");
          const now = performance.now() / 1000;
          floaters.forEach((f, i) => { f.born = now + i * 0.08; });
        }
      } else {
        anchor.matrix = hidden; anchor.visible = false;
        if (found) { found = false; onState?.("lost"); }
      }
    },
  });

  // --- diagnóstico (se muestra con #ar-debug) ---
  const stats = { video: `${video.videoWidth}x${video.videoHeight}`, frames: 0, points: 0, matched: 0, lastMs: 0, error: "" };
  const detectMoving = controller.cropDetector.detectMoving.bind(controller.cropDetector);
  controller.cropDetector.detectMoving = (t) => { const r = detectMoving(t); stats.frames++; stats.points = r.featurePoints.length; return r; };
  const detectAndMatch = controller._detectAndMatch.bind(controller);
  controller._detectAndMatch = async (...a) => {
    const t0 = performance.now(); const r = await detectAndMatch(...a);
    stats.lastMs = Math.round(performance.now() - t0); if (r.targetIndex !== -1) stats.matched++; return r;
  };
  const onRej = (e) => { stats.error = String(e.reason?.message || e.reason || "error").slice(0, 120); };
  window.addEventListener("unhandledrejection", onRej);

  const resize = () => {
    const w = container.clientWidth, h = container.clientHeight;
    const vr = video.videoWidth / video.videoHeight, cr = w / h;
    let vw, vh;
    if (vr > cr) { vh = h; vw = vh * vr; } else { vw = w; vh = vw / vr; }
    video.setAttribute("width", String(video.videoWidth)); video.setAttribute("height", String(video.videoHeight));
    video.style.width = vw + "px"; video.style.height = vh + "px";
    video.style.top = -(vh - h) / 2 + "px"; video.style.left = -(vw - w) / 2 + "px";
    const proj = controller.getProjectionMatrix();
    const inputRatio = controller.inputWidth / controller.inputHeight;
    const videoDisplayH = inputRatio > cr ? h : (w / controller.inputWidth) * controller.inputHeight;
    const fov = (2 * Math.atan((1 / proj[5]) * (h / videoDisplayH)) * 180) / Math.PI;
    camera.fov = fov;
    camera.near = proj[14] / (proj[10] - 1.0);
    camera.far = proj[14] / (proj[10] + 1.0);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  };
  resize();
  const ro = new ResizeObserver(resize); ro.observe(container);

  const { dimensions } = await controller.addImageTargets(TARGET_MIND);
  const [mw, mh] = dimensions[0];
  post.compose(new THREE.Vector3(mw / 2, mw / 2 + (mh - mw) / 2, 0), new THREE.Quaternion(), new THREE.Vector3(mw, mw, mw));
  await controller.dummyRun(video);
  controller.processVideo(video);
  onState?.("scanning");

  // --- animación ---
  const ease = (t) => 1 + 2.7 * Math.pow(t - 1, 3) + 1.7 * Math.pow(t - 1, 2); // easeOutBack
  let lastT = performance.now() / 1000;
  renderer.setAnimationLoop(() => {
    const t = performance.now() / 1000;
    const dt = Math.min(0.05, t - lastT); lastT = t;
    for (const f of floaters) {
      const k = f.born < 0 ? 0 : Math.min(1, Math.max(0, (t - f.born) / 0.7));
      f.obj.scale.setScalar(Math.max(0.001, ease(k)));
      const bob = Math.sin(t * 1.6 + f.phase);
      // los que no giran flotan en vertical (arriba y abajo); los demás, suave hacia la cámara
      f.obj.position.set(f.base.x, f.base.y + (f.still ? bob * 0.016 : 0), f.base.z + (f.still ? 0 : bob * 0.012) + 0.015);
      f.inner.rotation.y = f.still ? 0 : t * f.spin + f.phase;
      animateTrophy(f.inner, t);
    }

    // pasarela: entra con brillitos, se queda, sale con brillitos y aparece el siguiente
    if (slides.length) {
      if (!anchor.visible) {
        if (car.t0 >= 0) { car.t0 = -1; slides.forEach((s) => { s.holder.visible = false; s.holder.scale.setScalar(0.001); }); }
      } else {
        const s = slides[car.i];
        if (car.t0 < 0) { car.t0 = t; car.phase = "in"; s.holder.visible = true; burst(CENTER, 30); }
        const el = t - car.t0;
        if (car.phase === "in") {
          s.holder.scale.setScalar(Math.max(0.001, ease(Math.min(1, el / SHOW_IN))));
          if (el >= SHOW_IN) { car.phase = "hold"; car.t0 = t; }
        } else if (car.phase === "hold") {
          s.holder.scale.setScalar(1);
          if (el >= SHOW_HOLD) { car.phase = "out"; car.t0 = t; burst(CENTER, 22); }
        } else {
          const k = Math.min(1, el / SHOW_OUT);
          s.holder.scale.setScalar(Math.max(0.001, 1 - k * k));
          if (el >= SHOW_OUT) {
            s.holder.visible = false; s.holder.scale.setScalar(0.001);
            car.i = (car.i + 1) % slides.length; car.phase = "in"; car.t0 = t;
            slides[car.i].holder.visible = true; burst(CENTER, 30);
          }
        }
        const cur = slides[car.i];
        const bob = Math.sin(t * 1.6);
        cur.holder.position.set(CENTER.x, CENTER.y + (cur.still ? bob * 0.02 : 0), CENTER.z + (cur.still ? 0 : bob * 0.012));
        cur.m.rotation.y = cur.still ? 0 : t * 0.9;
        animateTrophy(cur.m, t);
      }
    }

    for (let i = sparks.length - 1; i >= 0; i--) {
      const p = sparks[i]; p.age += dt;
      const k = p.age / p.life;
      if (k >= 1) { anchor.remove(p.sp); p.sp.material.dispose(); sparks.splice(i, 1); continue; }
      p.sp.position.x += p.vx * dt; p.sp.position.y += p.vy * dt; p.sp.position.z += p.vz * dt;
      p.vy -= 0.12 * dt;
      p.sp.material.opacity = 1 - k * k;
      p.sp.material.rotation += p.rot * dt;
      p.sp.scale.setScalar(p.size * (0.6 + 0.8 * Math.sin(Math.min(1, k * 1.2) * Math.PI)));
    }
    renderer.render(scene, camera);
  });

  // --- tocar un trofeo ---
  const ray = new THREE.Raycaster();
  const onTap = (ev) => {
    const r = renderer.domElement.getBoundingClientRect();
    const p = new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(p, camera);
    const hit = ray.intersectObjects(pickables, true).find((h) => h.object.userData.root?.visible && h.object.userData.root.scale.x > 0.3);
    onSelect?.(hit ? hit.object.userData.info : null);
  };
  renderer.domElement.addEventListener("pointerup", onTap);

  return {
    stats,
    stop() {
      window.removeEventListener("unhandledrejection", onRej);
      renderer.setAnimationLoop(null);
      renderer.domElement.removeEventListener("pointerup", onTap);
      ro.disconnect();
      try { controller.stopProcessVideo(); } catch {}
      stream.getTracks().forEach((t) => t.stop());
      scene.traverse((o) => { if (o.isMesh) { o.geometry?.dispose(); o.material?.dispose?.(); } });
      renderer.dispose();
      renderer.domElement.remove();
      video.remove();
    },
  };
}
