// Cliente mínimo de Cognito (sin SDK): inicio de sesión sin contraseña con código por correo (EMAIL_OTP).
import { CONFIG, CONFIG_ERROR } from "./config.js";

const ENDPOINT = `https://cognito-idp.${CONFIG.region}.amazonaws.com/`;
const STORE = "dale26:session";

export class AuthError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

const FRIENDLY = {
  CodeMismatchException: "Ese código no es correcto, revísalo e inténtalo otra vez.",
  ExpiredCodeException: "Ese código ya expiró. Pide uno nuevo.",
  NotAuthorizedException: "El código expiró o ya se usó. Pide uno nuevo.",
  LimitExceededException: "Demasiados intentos. Espera unos minutos y vuelve a intentar.",
  TooManyRequestsException: "Demasiados intentos. Espera un momento.",
  TooManyFailedAttemptsException: "Demasiados intentos fallidos. Pide un código nuevo.",
  InvalidParameterException: "Revisa que tu correo esté bien escrito.",
  UserLambdaValidationException: "No pudimos validar tu correo.",
};

async function call(target, body) {
  if (!CONFIG.ready) throw new AuthError("Config", CONFIG_ERROR);
  let res;
  try {
    res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/x-amz-json-1.1", "x-amz-target": `AWSCognitoIdentityProviderService.${target}` },
      body: JSON.stringify(body),
    });
  } catch {
    throw new AuthError("Network", "Sin conexión. Revisa tu internet e inténtalo de nuevo.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const code = (data.__type || "").split("#").pop() || "Error";
    throw new AuthError(code, FRIENDLY[code] || data.message || "No pudimos completar la acción.");
  }
  return data;
}

const clientId = CONFIG.userPoolClientId;

// ---- sesión en localStorage ----
const decode = (jwt) => {
  try {
    const b = jwt.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(decodeURIComponent(escape(atob(b))));
  } catch { return {}; }
};

function save(result, prev) {
  const idToken = result.IdToken;
  const claims = decode(idToken);
  const session = {
    idToken,
    refreshToken: result.RefreshToken || prev?.refreshToken,
    exp: (claims.exp || 0) * 1000,
    email: claims.email,
    sub: claims.sub,
  };
  try { localStorage.setItem(STORE, JSON.stringify(session)); } catch {}
  return session;
}

export function loadSession() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE) || "null");
    return s && s.refreshToken ? s : null;
  } catch { return null; }
}

export function signOut() {
  try { localStorage.removeItem(STORE); } catch {}
}

export async function getIdToken() {
  const s = loadSession();
  if (!s) return null;
  if (s.exp - Date.now() > 60_000) return s.idToken;
  try {
    const r = await call("InitiateAuth", {
      AuthFlow: "REFRESH_TOKEN_AUTH", ClientId: clientId,
      AuthParameters: { REFRESH_TOKEN: s.refreshToken },
    });
    return save(r.AuthenticationResult, s).idToken;
  } catch (e) {
    if (e.code === "NotAuthorizedException") signOut();
    return null;
  }
}

// ---- flujo sin contraseña ----
// start(email) → { step: "code", kind: "signin" | "signup", session? }
export async function start(rawEmail) {
  const email = rawEmail.trim().toLowerCase();
  try {
    const r = await call("InitiateAuth", {
      AuthFlow: "USER_AUTH", ClientId: clientId,
      AuthParameters: { USERNAME: email, PREFERRED_CHALLENGE: "EMAIL_OTP" },
    });
    if (r.ChallengeName === "EMAIL_OTP") return { email, kind: "signin", session: r.Session };
    if (r.AvailableChallenges?.includes("EMAIL_OTP")) {
      const r2 = await call("RespondToAuthChallenge", {
        ClientId: clientId, ChallengeName: "SELECT_CHALLENGE", Session: r.Session,
        ChallengeResponses: { USERNAME: email, ANSWER: "EMAIL_OTP" },
      });
      return { email, kind: "signin", session: r2.Session };
    }
    throw new AuthError("Unexpected", "No pudimos iniciar el acceso por correo.");
  } catch (e) {
    if (e.code === "UserNotFoundException") {
      await call("SignUp", { ClientId: clientId, Username: email, UserAttributes: [{ Name: "email", Value: email }] });
      return { email, kind: "signup" };
    }
    if (e.code === "UserNotConfirmedException") {
      await call("ResendConfirmationCode", { ClientId: clientId, Username: email });
      return { email, kind: "signup" };
    }
    throw e;
  }
}

export async function verify(pending, rawCode) {
  const code = rawCode.replace(/\s/g, "");
  if (pending.kind === "signup") {
    const c = await call("ConfirmSignUp", { ClientId: clientId, Username: pending.email, ConfirmationCode: code });
    const r = await call("InitiateAuth", {
      AuthFlow: "USER_AUTH", ClientId: clientId, Session: c.Session,
      AuthParameters: { USERNAME: pending.email },
    });
    if (!r.AuthenticationResult) throw new AuthError("Unexpected", "Tu cuenta se creó. Vuelve a entrar con tu correo.");
    return save(r.AuthenticationResult);
  }
  const r = await call("RespondToAuthChallenge", {
    ClientId: clientId, ChallengeName: "EMAIL_OTP", Session: pending.session,
    ChallengeResponses: { USERNAME: pending.email, EMAIL_OTP_CODE: code },
  });
  if (!r.AuthenticationResult) throw new AuthError("Unexpected", "No pudimos completar el acceso.");
  return save(r.AuthenticationResult);
}

export async function resend(pending) {
  if (pending.kind === "signup") {
    await call("ResendConfirmationCode", { ClientId: clientId, Username: pending.email });
    return pending;
  }
  return start(pending.email);
}
