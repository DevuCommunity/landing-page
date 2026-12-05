// API del evento "Dale, dale, dale · Alcanza tu objetivo" (Devu Community)
// Un solo Lambda detrás de API Gateway HTTP API. Auth: JWT de Cognito (authorizer).
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient, GetCommand, PutCommand, QueryCommand,
  DeleteCommand, BatchWriteCommand,
} from "@aws-sdk/lib-dynamodb";
import { randomUUID } from "node:crypto";

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
  marshallOptions: { removeUndefinedValues: true },
});
const TABLE = process.env.TABLE;

const MAX_GOALS = 5;
const MAX_TIPS_PER_USER = 3;
const TROPHIES = ["pinata", "flor", "estrella", "colibri", "cangrejo", "laptop", "cohete", "dulce"];
const LIMITS = { title: 80, motivation: 400, quote: 200, plan: 800, reward: 200, note: 800, name: 40, tip: 240 };
const MAX_PHOTO_CHARS = 130_000; // ~95 KB de imagen ya comprimida en el cliente
const ID_RE = /^[a-zA-Z0-9-]{8,40}$/;
const PHOTO_RE = /^data:image\/(jpeg|webp);base64,[A-Za-z0-9+/=]+$/;

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const json = (status, body, extra = {}) => ({
  statusCode: status,
  headers: { "content-type": "application/json; charset=utf-8", ...extra },
  body: JSON.stringify(body),
});

const str = (v, max, { required = false, field = "campo" } = {}) => {
  const s = typeof v === "string" ? v.trim() : "";
  if (required && !s) throw new HttpError(400, `Falta ${field}`);
  if (s.length > max) throw new HttpError(400, `${field} es muy largo (máx. ${max})`);
  return s;
};

const parseBody = (event) => {
  if (!event.body) return {};
  try {
    const raw = event.isBase64Encoded ? Buffer.from(event.body, "base64").toString() : event.body;
    return JSON.parse(raw);
  } catch { throw new HttpError(400, "JSON inválido"); }
};

const defaultName = (email = "") => {
  const local = email.split("@")[0] || "dev";
  return local.replace(/[^a-zA-Z0-9._-]/g, "").slice(0, 20) || "dev";
};

// ---------- acceso a datos ----------
const userKey = (sub) => `USER#${sub}`;

async function queryAll(params) {
  const items = [];
  let ExclusiveStartKey;
  do {
    const r = await db.send(new QueryCommand({ TableName: TABLE, ExclusiveStartKey, ...params }));
    items.push(...(r.Items || []));
    ExclusiveStartKey = r.LastEvaluatedKey;
  } while (ExclusiveStartKey && items.length < 2000);
  return items;
}

async function getProfile(sub, email) {
  const r = await db.send(new GetCommand({ TableName: TABLE, Key: { pk: userKey(sub), sk: "PROFILE" } }));
  if (r.Item) return r.Item;
  const profile = { pk: userKey(sub), sk: "PROFILE", name: defaultName(email), nameSet: false, createdAt: Date.now() };
  await db.send(new PutCommand({ TableName: TABLE, Item: profile }));
  return profile;
}

const listGoals = async (sub) =>
  (await queryAll({
    KeyConditionExpression: "pk = :pk AND begins_with(sk, :g)",
    ExpressionAttributeValues: { ":pk": userKey(sub), ":g": "GOAL#" },
  })).sort((a, b) => a.createdAt - b.createdAt);

const publicGoal = ({ pk, sk, ...g }) => g;

// Recalcula lo que se muestra en el muro público para un usuario.
async function syncWall(sub, profile, goals) {
  const existing = await queryAll({
    KeyConditionExpression: "pk = :pk AND begins_with(sk, :s)",
    ExpressionAttributeValues: { ":pk": "WALL", ":s": `${sub}#` },
    ProjectionExpression: "pk, sk",
  });
  const published = goals.filter((g) => g.completed && g.published);
  const done = goals.filter((g) => g.completed).length;
  const writes = [];
  const keep = new Set();
  if (published.length) {
    keep.add(`${sub}#USER`);
    writes.push({ PutRequest: { Item: {
      pk: "WALL", sk: `${sub}#USER`, kind: "user", sub, name: profile.name,
      allDone: goals.length > 0 && done === goals.length, total: goals.length, done,
      updatedAt: Date.now(),
    } } });
    for (const g of published) {
      keep.add(`${sub}#G#${g.id}`);
      writes.push({ PutRequest: { Item: {
        pk: "WALL", sk: `${sub}#G#${g.id}`, kind: "goal", sub, name: profile.name, id: g.id,
        title: g.title, trophy: g.trophy, quote: g.quote, note: g.note,
        hasPhoto: !!g.photo, completedAt: g.completedAt,
      } } });
    }
  }
  for (const e of existing) {
    if (!keep.has(e.sk)) writes.push({ DeleteRequest: { Key: { pk: e.pk, sk: e.sk } } });
  }
  for (let i = 0; i < writes.length; i += 25) {
    await db.send(new BatchWriteCommand({ RequestItems: { [TABLE]: writes.slice(i, i + 25) } }));
  }
}

async function me(sub, email) {
  const profile = await getProfile(sub, email);
  const goals = await listGoals(sub);
  return { profile: { name: profile.name, nameSet: !!profile.nameSet }, goals: goals.map(publicGoal) };
}

// ---------- handlers ----------
async function putProfile(sub, email, body) {
  const name = str(body.name, LIMITS.name, { required: true, field: "el nombre" });
  if (name.length < 2) throw new HttpError(400, "Tu nombre es muy corto");
  const profile = await getProfile(sub, email);
  profile.name = name;
  profile.nameSet = true;
  await db.send(new PutCommand({ TableName: TABLE, Item: profile }));
  await syncWall(sub, profile, await listGoals(sub));
  return json(200, await me(sub, email));
}

async function putGoal(sub, email, id, body) {
  if (!ID_RE.test(id)) throw new HttpError(400, "id inválido");
  const key = { pk: userKey(sub), sk: `GOAL#${id}` };
  const prev = (await db.send(new GetCommand({ TableName: TABLE, Key: key }))).Item;
  if (!prev) {
    const count = (await listGoals(sub)).length;
    if (count >= MAX_GOALS) throw new HttpError(409, `Máximo ${MAX_GOALS} propósitos`);
  }
  const trophy = body.trophy;
  if (!TROPHIES.includes(trophy)) throw new HttpError(400, "trofeo inválido");
  const goal = {
    ...(prev || { createdAt: Date.now(), completed: false, published: false }),
    ...key, id,
    title: str(body.title, LIMITS.title, { required: true, field: "el propósito" }),
    motivation: str(body.motivation, LIMITS.motivation, { field: "la motivación" }),
    quote: str(body.quote, LIMITS.quote, { field: "la frase" }),
    plan: str(body.plan, LIMITS.plan, { field: "el plan" }),
    reward: str(body.reward, LIMITS.reward, { field: "la recompensa" }),
    trophy,
    updatedAt: Date.now(),
  };
  await db.send(new PutCommand({ TableName: TABLE, Item: goal }));
  const profile = await getProfile(sub, email);
  const goals = await listGoals(sub);
  await syncWall(sub, profile, goals);
  return json(200, { goal: publicGoal(goal) });
}

async function completeGoal(sub, email, id, body) {
  const key = { pk: userKey(sub), sk: `GOAL#${id}` };
  const goal = (await db.send(new GetCommand({ TableName: TABLE, Key: key }))).Item;
  if (!goal) throw new HttpError(404, "Propósito no encontrado");
  goal.note = str(body.note, LIMITS.note, { required: true, field: "la nota de tu logro" });
  if (body.photo) {
    if (typeof body.photo !== "string" || body.photo.length > MAX_PHOTO_CHARS || !PHOTO_RE.test(body.photo)) {
      throw new HttpError(400, "La foto no es válida o pesa demasiado");
    }
    goal.photo = body.photo;
  } else {
    delete goal.photo;
  }
  goal.completed = true;
  goal.completedAt = goal.completedAt || Date.now();
  goal.published = !!body.publish;
  await db.send(new PutCommand({ TableName: TABLE, Item: goal }));
  const profile = await getProfile(sub, email);
  await syncWall(sub, profile, await listGoals(sub));
  return json(200, await me(sub, email));
}

async function setPublished(sub, email, id, body) {
  const key = { pk: userKey(sub), sk: `GOAL#${id}` };
  const goal = (await db.send(new GetCommand({ TableName: TABLE, Key: key }))).Item;
  if (!goal) throw new HttpError(404, "Propósito no encontrado");
  if (!goal.completed) throw new HttpError(409, "Primero completa el propósito");
  goal.published = !!body.published;
  await db.send(new PutCommand({ TableName: TABLE, Item: goal }));
  const profile = await getProfile(sub, email);
  await syncWall(sub, profile, await listGoals(sub));
  return json(200, await me(sub, email));
}

async function deleteGoal(sub, email, id) {
  if (!ID_RE.test(id)) throw new HttpError(400, "id inválido");
  await db.send(new DeleteCommand({ TableName: TABLE, Key: { pk: userKey(sub), sk: `GOAL#${id}` } }));
  const profile = await getProfile(sub, email);
  await syncWall(sub, profile, await listGoals(sub));
  return json(200, await me(sub, email));
}

async function getWall() {
  const items = await queryAll({
    KeyConditionExpression: "pk = :pk",
    ExpressionAttributeValues: { ":pk": "WALL" },
  });
  const users = new Map();
  for (const it of items) {
    if (it.kind === "user") {
      users.set(it.sub, { sub: it.sub, name: it.name, allDone: it.allDone, total: it.total, done: it.done, goals: [] });
    }
  }
  for (const it of items) {
    if (it.kind === "goal" && users.has(it.sub)) {
      users.get(it.sub).goals.push({
        id: it.id, title: it.title, trophy: it.trophy, quote: it.quote, note: it.note,
        hasPhoto: it.hasPhoto, completedAt: it.completedAt,
      });
    }
  }
  const list = [...users.values()].sort((a, b) =>
    (b.allDone - a.allDone) || (b.goals.length - a.goals.length));
  return json(200, { users: list }, { "cache-control": "public, max-age=15" });
}

async function getWallPhoto(qs) {
  const { u, g } = qs || {};
  if (!u || !ID_RE.test(g || "")) throw new HttpError(400, "parámetros inválidos");
  const w = (await db.send(new GetCommand({ TableName: TABLE, Key: { pk: "WALL", sk: `${u}#G#${g}` } }))).Item;
  if (!w || !w.hasPhoto) throw new HttpError(404, "Sin foto");
  const goal = (await db.send(new GetCommand({ TableName: TABLE, Key: { pk: userKey(u), sk: `GOAL#${g}` } }))).Item;
  if (!goal || !goal.published || !goal.photo) throw new HttpError(404, "Sin foto");
  return json(200, { photo: goal.photo }, { "cache-control": "public, max-age=300" });
}

async function getTips() {
  const r = await db.send(new QueryCommand({
    TableName: TABLE, KeyConditionExpression: "pk = :pk",
    ExpressionAttributeValues: { ":pk": "TIPS" }, ScanIndexForward: false, Limit: 80,
  }));
  const tips = (r.Items || []).map((t) => ({ id: t.id, text: t.text, name: t.name, createdAt: t.createdAt }));
  return json(200, { tips }, { "cache-control": "public, max-age=10" });
}

async function postTip(sub, email, body) {
  const text = str(body.text, LIMITS.tip, { required: true, field: "el tip" });
  if (text.length < 8) throw new HttpError(400, "Cuéntanos un poquito más en tu tip");
  const mine = await queryAll({
    KeyConditionExpression: "pk = :pk AND begins_with(sk, :t)",
    ExpressionAttributeValues: { ":pk": userKey(sub), ":t": "TIP#" },
    ProjectionExpression: "sk",
  });
  if (mine.length >= MAX_TIPS_PER_USER) throw new HttpError(409, `Máximo ${MAX_TIPS_PER_USER} tips por persona`);
  const profile = await getProfile(sub, email);
  const id = randomUUID().slice(0, 12);
  const createdAt = Date.now();
  await db.send(new PutCommand({ TableName: TABLE, Item: {
    pk: "TIPS", sk: `${String(createdAt).padStart(15, "0")}#${id}`, id, text, name: profile.name, createdAt, sub,
  } }));
  await db.send(new PutCommand({ TableName: TABLE, Item: { pk: userKey(sub), sk: `TIP#${id}`, createdAt } }));
  return json(201, { tip: { id, text, name: profile.name, createdAt } });
}

// ---------- router ----------
export const handler = async (event) => {
  try {
    const route = event.routeKey; // "GET /wall"
    const claims = event.requestContext?.authorizer?.jwt?.claims || {};
    const sub = claims.sub;
    const email = claims.email;
    const id = event.pathParameters?.id;
    const needAuth = () => { if (!sub) throw new HttpError(401, "Inicia sesión"); };

    switch (route) {
      case "GET /wall": return await getWall();
      case "GET /wall/photo": return await getWallPhoto(event.queryStringParameters);
      case "GET /tips": return await getTips();
    }
    needAuth();
    const body = ["GET /me", "DELETE /goals/{id}"].includes(route) ? {} : parseBody(event);
    switch (route) {
      case "GET /me": return json(200, await me(sub, email));
      case "PUT /me": return await putProfile(sub, email, body);
      case "PUT /goals/{id}": return await putGoal(sub, email, id, body);
      case "POST /goals/{id}/complete": return await completeGoal(sub, email, id, body);
      case "POST /goals/{id}/publish": return await setPublished(sub, email, id, body);
      case "DELETE /goals/{id}": return await deleteGoal(sub, email, id);
      case "POST /tips": return await postTip(sub, email, body);
      default: throw new HttpError(404, "Ruta no encontrada");
    }
  } catch (err) {
    if (err instanceof HttpError) return json(err.status, { error: err.message });
    console.error(err);
    return json(500, { error: "Algo salió mal, intenta de nuevo" });
  }
};
