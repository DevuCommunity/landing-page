// Carga y normaliza los trofeos .glb; genera miniaturas PNG con un solo contexto WebGL.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { trophyUrl, TROPHIES, SURPRISE_TROPHY } from "./config.js";

const loader = new GLTFLoader();
const cache = new Map();

// Devuelve una copia normalizada: centrada en X/Z, apoyada en y=0, dimensión mayor = 1.
export async function loadTrophy(id) {
  if (!cache.has(id)) {
    cache.set(id, loader.loadAsync(trophyUrl(id)).then((gltf) => {
      const root = new THREE.Group();
      root.add(gltf.scene);
      const box = new THREE.Box3().setFromObject(gltf.scene);
      const size = box.getSize(new THREE.Vector3());
      const s = 1 / Math.max(size.x, size.y, size.z, 1e-6);
      gltf.scene.scale.setScalar(s);
      const b2 = new THREE.Box3().setFromObject(gltf.scene);
      const c = b2.getCenter(new THREE.Vector3());
      gltf.scene.position.set(-c.x, -b2.min.y, -c.z);
      return root;
    }));
  }
  const base = await cache.get(id);
  const clone = base.clone(true);
  // clonar materiales para poder atenuarlos sin afectar a los demás
  clone.traverse((o) => { if (o.isMesh) o.material = o.material.clone(); });
  return clone;
}

export function makeEnvironment(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  return env;
}

let thumbsPromise = null;
// Promise<{[id]: dataURL}>
export function getThumbs() {
  if (!thumbsPromise) thumbsPromise = renderThumbs().catch((e) => { thumbsPromise = null; throw e; });
  return thumbsPromise;
}

async function renderThumbs() {
  const size = 320;
  const canvas = document.createElement("canvas");
  canvas.width = size; canvas.height = size;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setSize(size, size, false);
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  scene.environment = makeEnvironment(renderer);
  const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(2, 3, 3); scene.add(key);
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 20);
  const out = {};
  for (const t of [...TROPHIES, SURPRISE_TROPHY]) {
    try {
      const m = await loadTrophy(t.id);
      m.rotation.y = t.id === "devuberto" ? 0 : -0.5;
      scene.add(m);
      const box = new THREE.Box3().setFromObject(m);
      const center = box.getCenter(new THREE.Vector3());
      const dim = box.getSize(new THREE.Vector3());
      const r = Math.max(dim.x, dim.y, dim.z) * 0.5;
      const dist = r / Math.tan(THREE.MathUtils.degToRad(16)) * 1.18;
      camera.position.set(center.x + dist * 0.35, center.y + dist * 0.28, center.z + dist);
      camera.lookAt(center);
      renderer.render(scene, camera);
      out[t.id] = canvas.toDataURL("image/png");
      scene.remove(m);
    } catch (e) { console.warn("thumb", t.id, e); }
  }
  renderer.dispose();
  renderer.forceContextLoss();
  return out;
}

// ---- animación procedural por nombre de nodo (alas del colibrí, flama del cohete) ----
const animCache = new WeakMap();
function findAnim(root) {
  const a = { wingL: null, wingR: null, flame: null };
  root.traverse((o) => { if (o.name === "wingL" || o.name === "wingR" || o.name === "flame") a[o.name] = o; });
  if (a.flame) a.flameBase = a.flame.scale.clone();
  return a;
}
/** t en segundos. Seguro de llamar con cualquier trofeo: si no tiene alas/flama no hace nada. */
export function animateTrophy(root, t) {
  let a = animCache.get(root);
  if (!a) { a = findAnim(root); animCache.set(root, a); }
  if (a.wingR || a.wingL) {
    const flap = Math.sin(t * 28) * 0.55;
    if (a.wingR) a.wingR.rotation.z = flap;
    if (a.wingL) a.wingL.rotation.z = -flap;
  }
  if (a.flame) {
    const k = 1 + 0.16 * Math.sin(t * 26) + 0.09 * Math.sin(t * 43 + 1.3);
    const w = 1 + 0.07 * Math.sin(t * 35);
    a.flame.scale.set(a.flameBase.x * w, a.flameBase.y * k, a.flameBase.z * w);
  }
}
