// Valores públicos (no son secretos): identifican el user pool y la API del evento.
// Se pueden sobreescribir con variables PUBLIC_* en Vercel.
const env = import.meta.env;

export const CONFIG = {
  region: env.PUBLIC_DALE_REGION || "us-east-1",
  userPoolClientId: env.PUBLIC_DALE_CLIENT_ID || "7pd5f6cbl1c3pvveooa74gt6cm",
  apiUrl: (env.PUBLIC_DALE_API_URL || "https://6r6en19i10.execute-api.us-east-1.amazonaws.com").replace(/\/$/, ""),
};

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
