import { CONFIG, CONFIG_ERROR } from "./config.js";
import { getIdToken } from "./auth.js";

async function req(method, path, { body, auth = false } = {}) {
  if (!CONFIG.ready) throw new Error(CONFIG_ERROR);
  const headers = {};
  if (body) headers["content-type"] = "application/json";
  if (auth) {
    const t = await getIdToken();
    if (!t) { const e = new Error("Inicia sesión para continuar"); e.status = 401; throw e; }
    headers.authorization = t;
  }
  let res;
  try {
    res = await fetch(CONFIG.apiUrl + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  } catch {
    throw new Error("Sin conexión. Revisa tu internet e inténtalo de nuevo.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(data.error || data.message || "Algo salió mal"); e.status = res.status; throw e; }
  return data;
}

export const api = {
  me: () => req("GET", "/me", { auth: true }),
  setName: (name) => req("PUT", "/me", { auth: true, body: { name } }),
  saveGoal: (id, goal) => req("PUT", `/goals/${id}`, { auth: true, body: goal }),
  deleteGoal: (id) => req("DELETE", `/goals/${id}`, { auth: true }),
  completeGoal: (id, payload) => req("POST", `/goals/${id}/complete`, { auth: true, body: payload }),
  setPublished: (id, published) => req("POST", `/goals/${id}/publish`, { auth: true, body: { published } }),
  wall: () => req("GET", "/wall"),
  wallPhoto: (u, g) => req("GET", `/wall/photo?u=${encodeURIComponent(u)}&g=${encodeURIComponent(g)}`),
  tips: () => req("GET", "/tips"),
  addTip: (text) => req("POST", "/tips", { auth: true, body: { text } }),
};
