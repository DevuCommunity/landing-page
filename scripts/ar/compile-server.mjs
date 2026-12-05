// Sirve el repo en :4455 y guarda el .mind que compile `compile.html` (abrir en un navegador).
// Uso: node scripts/ar/compile-server.mjs  →  abrir http://localhost:4455/scripts/ar/compile.html
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
const root = path.resolve(import.meta.dirname, "../..");
const out = path.join(root, "public/assets/ar/calendario-2027.mind");
const types = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".jpg": "image/jpeg", ".json": "application/json", ".wasm": "application/wasm" };
http.createServer((req, res) => {
  if (req.method === "POST" && req.url === "/save") {
    const chunks = []; req.on("data", (c) => chunks.push(c));
    req.on("end", () => { fs.writeFileSync(out, Buffer.concat(chunks)); res.end("ok " + out); });
    return;
  }
  const file = path.join(root, decodeURIComponent(req.url.split("?")[0]));
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.statusCode = 404; return res.end("404"); }
  res.setHeader("content-type", types[path.extname(file)] || "application/octet-stream");
  fs.createReadStream(file).pipe(res);
}).listen(4455, () => console.log("http://localhost:4455/scripts/ar/compile.html"));
