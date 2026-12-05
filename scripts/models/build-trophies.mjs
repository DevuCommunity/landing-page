// Genera los 8 modelos GLB low-poly (estilo juguete/piñata) de los "trofeos".
// Uso: node scripts/models/build-trophies.mjs [id ...]
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

// ---------------------------------------------------------------- polyfills
globalThis.FileReader = class {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then((b) => { this.result = b; this.onloadend?.({ target: this }); });
  }
  readAsDataURL(blob) {
    blob.arrayBuffer().then((b) => {
      this.result = `data:${blob.type};base64,${Buffer.from(b).toString('base64')}`;
      this.onloadend?.({ target: this });
    });
  }
};

const OUT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../../public/assets/trophies');

// ------------------------------------------------------------------ paleta
const PAL = {
  purple: '#AB7ABF', mint: '#99F2BF', pink: '#FF759B', yellow: '#ffc400',
  blue: '#1C58A3', lpink: '#FFA5BE',
};

const matCache = new Map();
function mat(name, color, { rough = 0.5, metal = 0, emissive = null, ei = 1 } = {}) {
  if (matCache.has(name)) return matCache.get(name);
  const m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
  if (emissive) { m.emissive = new THREE.Color(emissive); m.emissiveIntensity = ei; }
  m.name = name;
  matCache.set(name, m);
  return m;
}
const M = {
  purple: mat('purple', PAL.purple), mint: mat('mint', PAL.mint), pink: mat('pink', PAL.pink),
  yellow: mat('yellow', PAL.yellow), blue: mat('blue', PAL.blue), lpink: mat('lpink', PAL.lpink),
  gold: mat('gold', '#ffc400', { rough: 0.32, metal: 0.75, emissive: '#6b4a00' }),
  white: mat('white', '#FFF6FA'), cream: mat('cream', '#FFE9F0'), dark: mat('dark', '#2B1B3D', { rough: 0.4 }),
  green: mat('green', '#3FC98A'), dgreen: mat('dgreen', '#23A877'), teal: mat('teal', '#1FC3B4'),
  dteal: mat('dteal', '#139C93'), coral: mat('coral', '#FF6B5E'), lcoral: mat('lcoral', '#FF9A8A'),
  red: mat('red', '#E8334A'), brown: mat('brown', '#8A5A3C'), soil: mat('soil', '#5B3A29'),
  rope: mat('rope', '#D9A066'), navy: mat('navy', '#14305E'), lav: mat('lav', '#D9C4E6'),
  glass: mat('glass', '#7FD6FF', { rough: 0.25 }),
};

// ---------------------------------------------------------------- helpers
const sph = (seg = 16) => new THREE.SphereGeometry(1, seg, Math.max(6, Math.round(seg * 0.75)));
const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);

function add(parent, geo, m, { p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1] } = {}) {
  const mesh = new THREE.Mesh(geo, m);
  mesh.position.set(...p); mesh.rotation.set(...r); mesh.scale.set(...s);
  parent.add(mesh);
  return mesh;
}
const ell = (parent, m, p, s, seg = 16, r = [0, 0, 0]) => add(parent, sph(seg), m, { p, s, r });
function grp(parent, { p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1] } = {}) {
  const g = new THREE.Group();
  g.position.set(...p); g.rotation.set(...r); g.scale.set(...s);
  parent.add(g);
  return g;
}
// cilindro entre dos puntos
function limb(parent, a, b, rad, m, seg = 8) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  const dir = B.clone().sub(A), len = dir.length();
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, len, seg), m);
  mesh.position.copy(A.clone().add(B).multiplyScalar(0.5));
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  parent.add(mesh);
  return mesh;
}
// forma de hoja/pluma a lo largo de +X (base en origen)
function leafShape(len, w, tipSharp = 1) {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.quadraticCurveTo(len * 0.35, w, len * (1 - 0.1 * tipSharp), w * 0.45);
  s.lineTo(len, 0);
  s.lineTo(len * (1 - 0.1 * tipSharp), -w * 0.45);
  s.quadraticCurveTo(len * 0.35, -w, 0, 0);
  return s;
}
function leafGeo(len, w, depth = 0.025) {
  const g = new THREE.ExtrudeGeometry(leafShape(len, w), { depth, bevelEnabled: false, curveSegments: 6 });
  g.translate(0, 0, -depth / 2);
  return g;
}

// ------------------------------------------------------- fusionar y normalizar
function bake(id, root) {
  root.updateMatrixWorld(true);
  const buckets = new Map();
  root.traverse((o) => {
    if (!o.isMesh) return;
    let g = o.geometry.clone();
    g.applyMatrix4(o.matrixWorld);
    g.deleteAttribute('uv');
    if (g.index) g = g.toNonIndexed();
    if (!buckets.has(o.material)) buckets.set(o.material, []);
    buckets.get(o.material).push(g);
  });
  const merged = [];
  const bb = new THREE.Box3();
  for (const [m, list] of buckets) {
    const g = mergeGeometries(list, false);
    bb.union(new THREE.Box3().setFromBufferAttribute(g.attributes.position));
    merged.push([m, g]);
  }
  const size = bb.getSize(new THREE.Vector3());
  const k = 1 / Math.max(size.x, size.y, size.z);
  const cx = (bb.min.x + bb.max.x) / 2, cz = (bb.min.z + bb.max.z) / 2;
  const out = new THREE.Group();
  out.name = id;
  for (const [m, g0] of merged) {
    g0.translate(-cx, -bb.min.y, -cz);
    g0.scale(k, k, k);
    const g = mergeVertices(g0, 1e-4);
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, m);
    mesh.name = `${id}_${m.name}`;
    out.add(mesh);
  }
  return out;
}

// =================================================================== MODELOS
const models = {};

// ---------------------------------------------------------------- PIÑATA
models.pinata = (g) => {
  const R = 0.5;
  const bandCols = [M.pink, M.yellow, M.mint, M.purple, M.blue, M.lpink];
  const nb = bandCols.length;
  for (let i = 0; i < nb; i++) {
    add(g, new THREE.SphereGeometry(R, 24, 4, 0, Math.PI * 2, (i * Math.PI) / nb, Math.PI / nb), bandCols[i], { p: [0, R, 0] });
  }
  // flecos de papel (tiras puntiagudas) cubriendo la esfera
  const tas = new THREE.ConeGeometry(0.08, 0.17, 4);
  tas.rotateX(Math.PI); tas.rotateY(Math.PI / 4); tas.translate(0, -0.085, 0); tas.scale(1, 1, 0.22);
  const fringeCols = [M.pink, M.yellow, M.mint, M.purple, M.blue, M.lpink];
  const rings = 10;
  for (let i = 0; i < rings; i++) {
    const theta = ((i + 0.6) * Math.PI) / (rings + 0.1);
    const n = Math.max(5, Math.ceil((2 * Math.PI * R * Math.sin(theta)) / 0.075));
    const ring = grp(g, { p: [0, R, 0] });
    for (let j = 0; j < n; j++) {
      const phi = (j / n) * Math.PI * 2 + (i % 2) * (Math.PI / n);
      const holder = grp(ring, { r: [0, phi, 0] });
      add(holder, tas, fringeCols[(i * 2 + (j % 2) * 3 + (i % 3)) % fringeCols.length], {
        p: [(R + 0.004) * Math.sin(theta), (R + 0.004) * Math.cos(theta), 0],
        r: [0, 0, Math.PI / 2 - theta + 0.3],
      });
    }
  }
  // puntas doradas (3 arriba, 3 abajo)
  const dirs = [];
  for (let k = 0; k < 3; k++) {
    dirs.push([Math.cos((k * 2 * Math.PI) / 3), 0.62, Math.sin((k * 2 * Math.PI) / 3)]);
    dirs.push([Math.cos((k * 2 * Math.PI) / 3 + Math.PI / 3), -0.62, Math.sin((k * 2 * Math.PI) / 3 + Math.PI / 3)]);
  }
  const coneGeo = new THREE.ConeGeometry(0.17, 0.4, 10);
  for (const d of dirs) {
    const v = new THREE.Vector3(...d).normalize();
    const mesh = add(g, coneGeo, M.gold, { p: [0, R, 0] });
    mesh.position.add(v.clone().multiplyScalar(R + 0.12));
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v);
  }
  // carita simple
  // argolla de cuerda
  add(g, new THREE.TorusGeometry(0.1, 0.024, 6, 16), M.rope, { p: [0, 2 * R + 0.1, 0] });
  add(g, new THREE.CylinderGeometry(0.035, 0.05, 0.06, 8), M.rope, { p: [0, 2 * R + 0.01, 0] });
};

// ------------------------------------------------------------------ FLOR
models.flor = (g) => {
  // maceta
  add(g, new THREE.CylinderGeometry(0.24, 0.17, 0.3, 14), M.blue, { p: [0, 0.15, 0] });
  add(g, new THREE.CylinderGeometry(0.27, 0.27, 0.07, 14), M.purple, { p: [0, 0.325, 0] });
  add(g, new THREE.CylinderGeometry(0.23, 0.23, 0.02, 14), M.soil, { p: [0, 0.36, 0] });
  // tallo
  limb(g, [0, 0.35, 0], [0.02, 0.95, 0.08], 0.03, M.green, 8);
  // hojas
  const leaf = (sign, y, tilt) => {
    const l = grp(g, { p: [0.0, y, 0.0], r: [0, 0, sign * tilt] });
    ell(l, M.green, [sign * 0.14, 0.02, 0], [0.16, 0.05, 0.08], 12);
  };
  leaf(1, 0.5, -0.5);
  leaf(-1, 0.65, 0.5);
  // cabeza de la flor, mirando a +z (inclinada hacia el frente)
  const head = grp(g, { p: [0.02, 1.0, 0.1], r: [0.5, 0, 0] });
  const petalCols = [M.pink, M.lpink];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const arm = grp(head, { r: [0, 0, a] });
    ell(arm, petalCols[i % 2], [0.24, 0, 0], [0.17, 0.11, 0.05], 14);
  }
  ell(head, M.yellow, [0, 0, 0.03], [0.14, 0.14, 0.07], 14);
  // puntitos del centro
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    ell(head, M.gold, [Math.cos(a) * 0.075, Math.sin(a) * 0.075, 0.075], [0.022, 0.022, 0.015], 6);
  }
};

// -------------------------------------------------------------- ESTRELLA
models.estrella = (g) => {
  const s = new THREE.Shape();
  const Ro = 0.5, Ri = 0.25;
  for (let i = 0; i < 10; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 === 0 ? Ro : Ri;
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    if (i === 0) s.moveTo(x, y); else s.lineTo(x, y);
  }
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.14, bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.06, bevelSegments: 3, curveSegments: 1,
  });
  geo.center();
  add(g, geo, M.gold);
  const zf = 0.07 + 0.07 + 0.004;
  // carita
  for (const sx of [-1, 1]) {
    ell(g, M.dark, [sx * 0.1, 0.04, zf], [0.035, 0.05, 0.025], 10);
    ell(g, M.white, [sx * 0.1 + 0.01, 0.065, zf + 0.012], [0.012, 0.014, 0.01], 6);
    ell(g, M.pink, [sx * 0.17, -0.05, zf - 0.01], [0.05, 0.032, 0.02], 10);
  }
  add(g, new THREE.TorusGeometry(0.06, 0.013, 6, 14, Math.PI), M.dark, { p: [0, -0.01, zf], r: [0, 0, Math.PI] });
};

// ---------------------------------------------------------------- COLIBRÍ
models.colibri = (g) => {
  const bird = grp(g, { r: [0, -0.45, 0] });
  const B = grp(bird, { p: [0, 0.55, 0], r: [0, 0, 0.5] });
  // cuerpo
  ell(B, M.teal, [0, 0, 0], [0.32, 0.18, 0.18], 18);
  ell(B, M.mint, [0.04, -0.07, 0], [0.26, 0.13, 0.17], 16);
  // cabeza
  ell(B, M.green, [0.32, 0.07, 0], [0.16, 0.16, 0.16], 16);
  ell(B, M.pink, [0.4, -0.02, 0], [0.1, 0.09, 0.12], 12);
  // pico largo
  const bd = new THREE.Vector3(Math.cos(-0.18), Math.sin(-0.18), 0);
  const beak = add(B, new THREE.ConeGeometry(0.026, 0.42, 8), M.dark, { p: [0.45, 0.06, 0] });
  beak.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), bd);
  beak.position.add(bd.clone().multiplyScalar(0.19));
  // ojos
  for (const sz of [-1, 1]) {
    ell(B, M.dark, [0.37, 0.13, sz * 0.115], [0.04, 0.04, 0.03], 10);
    ell(B, M.white, [0.385, 0.145, sz * 0.14], [0.013, 0.013, 0.01], 6);
  }
  // cola (3 plumas)
  const tailCols = [M.dteal, M.purple, M.green];
  [-0.3, 0, 0.3].forEach((a, i) => {
    add(B, leafGeo(0.36, 0.1, 0.02), tailCols[i], { p: [-0.26, -0.02, (i - 1) * 0.02], r: [0, 0, Math.PI + a] });
  });
  // alas
  for (const sz of [-1, 1]) {
    const w = grp(B, { p: [-0.02, 0.1, sz * 0.15], r: [sz * 0.45, 0, Math.PI / 2 + 0.75] });
    add(w, leafGeo(0.52, 0.15, 0.03), M.dteal, { p: [0, 0, 0] });
    add(w, leafGeo(0.4, 0.09, 0.03), M.green, { p: [0.02, 0, sz * 0.02] });
  }
  // rama de apoyo (paralela al cuerpo)
  add(bird, new THREE.CylinderGeometry(0.045, 0.05, 1.0, 8), M.brown, { p: [0.08, 0.06, 0], r: [0, 0, Math.PI / 2] });
  add(bird, new THREE.CylinderGeometry(0.03, 0.04, 0.2, 8), M.brown, { p: [0.62, 0.12, 0], r: [0, 0, -0.9] });
  // patitas
  for (const sz of [-1, 1]) {
    limb(bird, [0.07, 0.38, sz * 0.07], [0.07, 0.1, sz * 0.07], 0.024, M.dark, 6);
    ell(bird, M.dark, [0.09, 0.105, sz * 0.07], [0.05, 0.025, 0.03], 8);
  }
  // hojitas
  add(bird, leafGeo(0.24, 0.1, 0.02), M.green, { p: [-0.38, 0.08, 0], r: [Math.PI / 2 - 0.4, 0, Math.PI - 0.5] });
  add(bird, leafGeo(0.24, 0.1, 0.02), M.dgreen, { p: [0.62, 0.2, 0.0], r: [Math.PI / 2 + 0.3, 0.5, 0.5] });
};

// --------------------------------------------------------------- CANGREJO
models.cangrejo = (g) => {
  const by = 0.3;
  // caparazón
  ell(g, M.coral, [0, by, 0], [0.5, 0.33, 0.38], 20);
  ell(g, M.lcoral, [0, by - 0.1, 0], [0.46, 0.2, 0.36], 16);
  // manchitas
  [[-0.2, 0.2], [0.18, 0.12], [0.02, -0.1], [-0.12, -0.2], [0.26, -0.12]].forEach(([x, z]) => {
    const y = by + 0.33 * Math.sqrt(Math.max(0.02, 1 - (x / 0.5) ** 2 - (z / 0.38) ** 2));
    ell(g, M.lpink, [x, y - 0.005, z], [0.045, 0.014, 0.045], 8);
  });
  // ojos sobre tallos
  for (const sx of [-1, 1]) {
    limb(g, [sx * 0.14, by + 0.24, 0.2], [sx * 0.14, by + 0.44, 0.22], 0.025, M.lcoral, 8);
    ell(g, M.white, [sx * 0.14, by + 0.48, 0.22], [0.09, 0.09, 0.09], 14);
    ell(g, M.dark, [sx * 0.14, by + 0.485, 0.298], [0.048, 0.054, 0.03], 10);
    ell(g, M.white, [sx * 0.14 + 0.014, by + 0.505, 0.322], [0.013, 0.013, 0.01], 6);
  }
  // carita
  add(g, new THREE.TorusGeometry(0.06, 0.012, 6, 14, Math.PI), M.dark, { p: [0, by - 0.04, 0.372], r: [0, 0, Math.PI] });
  for (const sx of [-1, 1]) ell(g, M.pink, [sx * 0.22, by - 0.04, 0.32], [0.05, 0.03, 0.02], 10, [0, sx * 0.5, 0]);
  // patas (3 por lado)
  for (const sx of [-1, 1]) {
    [0.17, 0.0, -0.17].forEach((z) => {
      const a = [sx * 0.4, by - 0.02, z * 0.9];
      const k = [sx * 0.6, by + 0.08, z * 1.15];
      const f = [sx * 0.72, 0.02, z * 1.3];
      limb(g, a, k, 0.036, M.coral, 7);
      limb(g, k, f, 0.03, M.coral, 7);
      ell(g, M.coral, k, [0.042, 0.042, 0.042], 8);
      ell(g, M.red, f, [0.04, 0.025, 0.04], 8);
    });
  }
  // pinzas
  for (const sx of [-1, 1]) {
    const sh = [sx * 0.42, by + 0.02, 0.27];
    const el = [sx * 0.66, by + 0.16, 0.4];
    limb(g, sh, el, 0.045, M.coral, 8);
    ell(g, M.coral, el, [0.055, 0.055, 0.055], 8);
    const palm = [sx * 0.68, by + 0.3, 0.46];
    limb(g, el, palm, 0.045, M.coral, 8);
    ell(g, M.coral, palm, [0.18, 0.14, 0.13], 14);
    // dedos
    const f1 = add(g, new THREE.ConeGeometry(0.095, 0.36, 8), M.red, { p: [palm[0] - sx * 0.05, palm[1] + 0.2, palm[2]] });
    f1.rotation.z = sx * 0.28; f1.scale.set(1, 1, 0.8);
    const f2 = add(g, new THREE.ConeGeometry(0.085, 0.3, 8), M.red, { p: [palm[0] + sx * 0.08, palm[1] + 0.16, palm[2]] });
    f2.rotation.z = -sx * 0.3; f2.scale.set(1, 1, 0.8);
  }
};

// ---------------------------------------------------------------- LAPTOP
models.laptop = (g) => {
  const W = 1.0, D = 0.7, T = 0.05;
  // base
  add(g, box(W, T, D), M.purple, { p: [0, T / 2, 0] });
  add(g, box(W - 0.06, 0.006, D - 0.1), M.lav, { p: [0, T + 0.002, -0.02] });
  // teclas
  const rows = 4, cols = 11, kx = 0.077, kz = 0.074;
  const keyGeo = box(0.063, 0.022, 0.058);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const accent = (r === 0 && c === 0) || (r === 1 && c === 10) || (r === 3 && c === 0);
      add(g, keyGeo, accent ? M.pink : M.white, { p: [(c - (cols - 1) / 2) * kx, T + 0.012, -0.26 + r * kz + 0.0] });
    }
  }
  add(g, box(0.45, 0.022, 0.058), M.mint, { p: [0, T + 0.012, -0.26 + 4 * kz] });
  add(g, box(0.3, 0.006, 0.14), M.lpink, { p: [0, T + 0.006, 0.26] });
  // bisagra
  add(g, new THREE.CylinderGeometry(0.03, 0.03, W - 0.2, 10), M.dark, { p: [0, T + 0.01, -D / 2 + 0.01], r: [0, 0, Math.PI / 2] });
  // tapa
  const lid = grp(g, { p: [0, T + 0.02, -D / 2 + 0.02], r: [-0.33, 0, 0] });
  const LH = 0.68, LT = 0.045;
  add(lid, box(W, LH, LT), M.purple, { p: [0, LH / 2 + 0.01, 0] });
  add(lid, box(W - 0.1, LH - 0.1, 0.01), M.navy, { p: [0, LH / 2 + 0.01, LT / 2 + 0.003] });
  const zg = LT / 2 + 0.012, cy = LH / 2 + 0.01;
  // '</>' con cajas
  const bar = (x, y, rz, m, len = 0.17, th = 0.05) => add(lid, box(len, th, 0.016), m, { p: [x, y, zg], r: [0, 0, rz] });
  bar(-0.3, cy + 0.065, 0.75, M.mint); bar(-0.3, cy - 0.065, -0.75, M.mint);
  bar(0.3, cy + 0.065, -0.75, M.mint); bar(0.3, cy - 0.065, 0.75, M.mint);
  bar(0, cy, Math.PI / 2 - 0.3, M.pink, 0.34, 0.052);
  // cámara y logo trasero
  ell(lid, M.dark, [0, LH - 0.025, LT / 2 + 0.004], [0.008, 0.008, 0.004], 6);
  add(lid, new THREE.CylinderGeometry(0.09, 0.09, 0.01, 6), M.yellow, { p: [0, cy, -LT / 2 - 0.004], r: [Math.PI / 2, 0, 0] });
};

// ---------------------------------------------------------------- COHETE
models.cohete = (g) => {
  const body = [[0.001, 0.1], [0.11, 0.105], [0.19, 0.15], [0.22, 0.24], [0.225, 0.4], [0.225, 0.7], [0.2, 0.8]];
  add(g, new THREE.LatheGeometry(body.map(([x, y]) => new THREE.Vector2(x, y)), 20), M.white);
  const nose = [[0.2, 0.8], [0.185, 0.9], [0.14, 1.0], [0.07, 1.09], [0.001, 1.15]];
  add(g, new THREE.LatheGeometry(nose.map(([x, y]) => new THREE.Vector2(x, y)), 20), M.red);
  // franja morada y detalles
  add(g, new THREE.CylinderGeometry(0.232, 0.232, 0.06, 20), M.purple, { p: [0, 0.69, 0] });
  add(g, new THREE.CylinderGeometry(0.232, 0.232, 0.04, 20), M.yellow, { p: [0, 0.2, 0] });
  // tobera
  add(g, new THREE.CylinderGeometry(0.1, 0.14, 0.1, 14), M.dark, { p: [0, 0.075, 0] });
  // ventana
  add(g, new THREE.TorusGeometry(0.1, 0.03, 8, 20), M.yellow, { p: [0, 0.5, 0.215] });
  ell(g, M.glass, [0, 0.5, 0.2], [0.1, 0.1, 0.035], 16);
  ell(g, M.white, [-0.035, 0.535, 0.236], [0.022, 0.022, 0.01], 8);
  // aletas
  const fs = new THREE.Shape();
  fs.moveTo(0.15, 0.6); fs.lineTo(0.48, 0.2); fs.lineTo(0.48, 0.0); fs.lineTo(0.17, 0.0); fs.closePath();
  const fg = new THREE.ExtrudeGeometry(fs, { depth: 0.05, bevelEnabled: false });
  fg.translate(0, 0, -0.025);
  for (let i = 0; i < 4; i++) add(g, fg, M.pink, { r: [0, Math.PI / 4 + (i * Math.PI) / 2, 0] });
};

// ----------------------------------------------------------------- DULCE
function stripedEllipsoid(nu, nv, stripes, twist) {
  const base = new THREE.SphereGeometry(1, nu, nv);
  const pos = base.attributes.position, nor = base.attributes.normal, uv = base.attributes.uv, idx = base.index;
  const lists = [[], []];
  for (let t = 0; t < idx.count; t += 3) {
    const tri = [idx.getX(t), idx.getX(t + 1), idx.getX(t + 2)];
    // evitar costura: u medio con wrap
    let u = 0, v = 0;
    const us = tri.map((i) => uv.getX(i));
    const maxu = Math.max(...us), minu = Math.min(...us);
    const wrap = maxu - minu > 0.5;
    for (const i of tri) { let uu = uv.getX(i); if (wrap && uu < 0.5) uu += 1; u += uu / 3; v += uv.getY(i) / 3; }
    const phase = u * stripes + v * twist;
    lists[Math.floor(phase * 2 + 1e-6) & 1 ? 1 : 0].push(...tri);
  }
  return lists.map((tris) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', pos); geo.setAttribute('normal', nor);
    geo.setIndex(tris);
    return geo;
  });
}
models.dulce = (g) => {
  const c = grp(g, { p: [0, 0.4, 0], r: [0, 0.25, 0.15] });
  const [a, b] = stripedEllipsoid(48, 24, 4, 2.2);
  const rx = 0.42, ry = 0.3, rz = 0.3;
  // eje largo en X: rotar la esfera (eje Y) a X
  const holder = grp(c, { r: [0, 0, Math.PI / 2] });
  // tras rotar z 90º: escala local (x->Y mundial, y->X mundial)
  const sc = [rz, rx, ry];
  add(holder, a, M.pink, { s: sc });
  add(holder, b, M.cream, { s: sc });
  // envoltorio en ambos extremos
  for (const sx of [-1, 1]) {
    add(c, new THREE.CylinderGeometry(0.045, 0.06, 0.16, 8), M.mint, { p: [sx * 0.44, 0, 0], r: [0, 0, Math.PI / 2] });
    const fan = grp(c, { p: [sx * 0.5, 0, 0], r: [sx * 0.35, 0, 0] });
    add(fan, new THREE.ConeGeometry(0.25, 0.32, 14), M.mint, { p: [sx * 0.15, 0, 0], r: [0, 0, sx * Math.PI / 2], s: [1, 1, 0.32] });
    add(fan, new THREE.ConeGeometry(0.17, 0.26, 12), M.yellow, { p: [sx * 0.15, 0, 0.01], r: [0, 0, sx * Math.PI / 2], s: [1, 1, 0.45] });
  }
};

// =================================================================== EXPORT
async function exportGLB(root) {
  const exporter = new GLTFExporter();
  return new Promise((res, rej) => exporter.parse(root, res, rej, { binary: true }));
}

const only = process.argv.slice(2);
mkdirSync(OUT_DIR, { recursive: true });
for (const [id, fn] of Object.entries(models)) {
  if (only.length && !only.includes(id)) continue;
  const raw = new THREE.Group();
  fn(raw);
  const root = bake(id, raw);
  const buf = await exportGLB(root);
  const file = resolve(OUT_DIR, `${id}.glb`);
  writeFileSync(file, Buffer.from(buf));
  console.log(`${id}.glb  ${(buf.byteLength / 1024).toFixed(1)} KB`);
}
