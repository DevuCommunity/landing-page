// Motor de realidad aumentada en el navegador: sin instalar nada.
// Usa el Controller de MindAR (tracking de imagen) + three.js. El target es el calendario 2027 de Devu.
import * as THREE from "three";
import { loadTrophy, makeEnvironment } from "./models.js";
import { TROPHIES, SURPRISE_TROPHY } from "./config.js";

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

const CANDIES = ["amarillo", "azul", "morado", "rojo", "verde"];

/**
 * @param {object} o
 * @param {HTMLElement} o.container
 * @param {Array<{id,title,trophy,completed}>} o.goals  propósitos del usuario (vacío = modo demo)
 * @param {boolean} o.allDone   ¿completó todos? → muestra el Devuberto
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
    const f = { obj: holder, base: pos.clone(), phase: Math.random() * 6, spin, born: -1, inner: m };
    floaters.push(f);
    m.traverse((o) => { if (o.isMesh) { o.userData.info = info; o.userData.root = holder; } });
    if (info) pickables.push(m);
  };

  const demo = !goals.length;
  const jobs = [];
  if (demo) {
    TROPHIES.forEach((t, i) => jobs.push(add({
      id: t.id, pos: monthCenter(i), size: 0.17,
      info: { title: t.label, subtitle: "Un trofeo que puedes ganar", trophy: t.id },
    })));
  } else {
    goals.forEach((g, i) => jobs.push(add({
      id: g.trophy, pos: monthCenter(i), size: 0.17, ghost: !g.completed,
      info: { title: g.title, subtitle: g.completed ? "¡Propósito cumplido! 🎉" : "En camino… ¡tú puedes!", trophy: g.trophy, completed: g.completed },
    })));
  }
  jobs.push(add({
    id: "devuberto", pos: new THREE.Vector3(0.18, 0.75 + 0.01, 0.05), size: 0.42, ghost: !allDone && !demo, spin: 0.45,
    info: { title: "Devuberto", subtitle: allDone ? "Trofeo sorpresa: ¡cumpliste todos tus propósitos!" : demo ? "El trofeo sorpresa: cumple todos tus propósitos" : "Completa todos tus propósitos para desbloquearlo", trophy: "devuberto", completed: allDone },
  }));
  await Promise.all(jobs);

  // dulces flotando alrededor del calendario
  const texLoader = new THREE.TextureLoader();
  const candyTex = await Promise.all(CANDIES.map((c) => texLoader.loadAsync(`/assets/dale/dulce-${c}.png`)));
  candyTex.forEach((t) => { t.colorSpace = THREE.SRGBColorSpace; });
  const candies = [];
  for (let i = 0; i < 14; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: candyTex[i % CANDIES.length], transparent: true, depthWrite: false }));
    const side = i % 2 ? 1 : -1;
    s.position.set(side * (0.52 + Math.random() * 0.25), (Math.random() - 0.5) * 1.5, 0.1 + Math.random() * 0.3);
    s.scale.setScalar(0.09 + Math.random() * 0.08);
    s.material.rotation = Math.random() * 6;
    anchor.add(s);
    candies.push({ s, phase: Math.random() * 6, speed: 0.4 + Math.random() * 0.6 });
  }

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
  renderer.setAnimationLoop(() => {
    const t = performance.now() / 1000;
    for (const f of floaters) {
      const k = f.born < 0 ? 0 : Math.min(1, Math.max(0, (t - f.born) / 0.7));
      f.obj.scale.setScalar(Math.max(0.001, ease(k)));
      f.obj.position.set(f.base.x, f.base.y, f.base.z + Math.sin(t * 1.6 + f.phase) * 0.012 + 0.015);
      f.inner.rotation.y = t * f.spin + f.phase;
    }
    for (const c of candies) {
      c.s.position.y += Math.sin(t * c.speed + c.phase) * 0.0006;
      c.s.material.rotation += 0.004 * c.speed;
    }
    renderer.render(scene, camera);
  });

  // --- tocar un trofeo ---
  const ray = new THREE.Raycaster();
  const onTap = (ev) => {
    const r = renderer.domElement.getBoundingClientRect();
    const p = new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(p, camera);
    const hit = ray.intersectObjects(pickables, true)[0];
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
