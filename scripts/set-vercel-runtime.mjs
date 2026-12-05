// @astrojs/vercel 7.x solo conoce Node 18/20 (ya descontinuados en Vercel) y cae a "nodejs18.x".
// Tras el build, alineamos el runtime de las funciones con la versión de Node que hizo el build
// (la que fija el Project Setting / "engines" de Vercel, p. ej. 26.x).
import fs from "node:fs";
import path from "node:path";

const major = Number(process.versions.node.split(".")[0]);
const functionsDir = path.resolve(".vercel/output/functions");

if (major < 22) {
  console.log(`[set-vercel-runtime] Node ${major}: se deja el runtime del adaptador.`);
  process.exit(0);
}
if (!fs.existsSync(functionsDir)) {
  console.log("[set-vercel-runtime] No hay funciones que ajustar.");
  process.exit(0);
}

const runtime = `nodejs${major}.x`;
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? walk(path.join(dir, e.name)) : e.name === ".vc-config.json" ? [path.join(dir, e.name)] : []);

for (const file of walk(functionsDir)) {
  const cfg = JSON.parse(fs.readFileSync(file, "utf8"));
  if (typeof cfg.runtime === "string" && cfg.runtime.startsWith("nodejs") && cfg.runtime !== runtime) {
    console.log(`[set-vercel-runtime] ${path.relative(process.cwd(), file)}: ${cfg.runtime} -> ${runtime}`);
    cfg.runtime = runtime;
    fs.writeFileSync(file, JSON.stringify(cfg, null, 2));
  }
}
