// Comprime una foto en el navegador: máx. 960px de lado mayor, JPEG/WebP que pese poquito (~60-90 KB).
const MAX_CHARS = 120_000; // límite del servidor es 130k caracteres de data URL

export async function compressPhoto(file) {
  if (!file || !file.type.startsWith("image/")) throw new Error("Elige un archivo de imagen");
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) throw new Error("No pudimos leer esa imagen");
  let side = 960;
  let quality = 0.78;
  for (let i = 0; i < 8; i++) {
    const ratio = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(1, Math.round(bitmap.width * ratio));
    const h = Math.max(1, Math.round(bitmap.height * ratio));
    const canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bitmap, 0, 0, w, h);
    let url = canvas.toDataURL("image/webp", quality);
    if (!url.startsWith("data:image/webp")) url = canvas.toDataURL("image/jpeg", quality);
    if (url.length <= MAX_CHARS) { bitmap.close?.(); return url; }
    if (quality > 0.5) quality -= 0.1; else side = Math.round(side * 0.8);
  }
  bitmap.close?.();
  throw new Error("La foto es demasiado pesada, prueba con otra");
}

export const dataUrlKB = (url) => Math.round((url.length * 3) / 4 / 1024);
