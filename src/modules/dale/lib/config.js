// Configuración del backend del evento. NO hay valores embebidos: todo viene de variables de entorno
// (Vercel → Project Settings → Environment Variables, o .env.local en desarrollo; ver .env.example).
//
// Las variables PUBLIC_* se incluyen en el bundle del navegador, así que aquí solo van identificadores
// públicos (URL de la API, ID de cliente de Cognito sin secreto, región). Un secreto real (API key,
// credenciales de AWS...) NUNCA debe llevar el prefijo PUBLIC_ ni usarse en código de cliente.
const env = import.meta.env;

export const CONFIG = {
  region: env.PUBLIC_DALE_REGION || "",
  userPoolClientId: env.PUBLIC_DALE_CLIENT_ID || "",
  apiUrl: (env.PUBLIC_DALE_API_URL || "").replace(/\/$/, ""),
};
CONFIG.ready = !!(CONFIG.region && CONFIG.userPoolClientId && CONFIG.apiUrl);
if (!CONFIG.ready && typeof console !== "undefined") {
  console.error("[dale] Falta configuración: define PUBLIC_DALE_REGION, PUBLIC_DALE_CLIENT_ID y PUBLIC_DALE_API_URL.");
}
export const CONFIG_ERROR = "El servicio del evento no está configurado todavía. Avísale al equipo de Devu.";

export const MAX_GOALS = 5;

// Trofeos disponibles (ids = nombre del .glb en /assets/trophies)
export const TROPHIES = [
  { id: "pinata", label: "Piñata", color: "#ffc400" },
  { id: "flor", label: "Flor", color: "#FF759B" },
  { id: "estrella", label: "Estrella", color: "#ffc400" },
  { id: "colibri", label: "Colibrí", color: "#99F2BF" },
  { id: "cangrejo", label: "Cangrejo", color: "#FF759B" },
  { id: "laptop", label: "Laptop", color: "#1C58A3" },
  { id: "cohete", label: "Cohete", color: "#AB7ABF" },
  { id: "dulce", label: "Dulce", color: "#99F2BF" },
];
export const SURPRISE_TROPHY = { id: "devuberto", label: "Devuberto de la suerte", color: "#AB7ABF" };
export const trophyById = (id) => [...TROPHIES, SURPRISE_TROPHY].find((t) => t.id === id) || TROPHIES[0];
export const trophyUrl = (id) =>
  id === "devuberto" ? "/assets/monster.glb" : `/assets/trophies/${id}.glb`;
