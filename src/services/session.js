const { randomBytes, createHash, createHmac, timingSafeEqual } = require("node:crypto");
const usersDb = require("../db/users");

const cookieName = "up_session_v2";
const lifetime = 7 * 24 * 60 * 60 * 1000;
const digest = token => createHash("sha256").update(token).digest("hex");

function cookieOptions(req) {
  return {
    httpOnly: true, sameSite: "strict", path: "/api",
    secure: req.secure || process.env.PUBLIC_BASE_URL?.startsWith("https://") || false
  };
}

function currentToken(req) {
  return (req.headers.cookie || "").match(/(?:^|;\s*)up_session_v2=([a-f0-9]{64})(?:;|$)/)?.[1];
}

// Valor ligado a la cookie aleatoria. Solo el frontend del mismo origen
// recibe el comprobante CSRF y nunca obtiene el secreto de sesión.
function csrfProof(token) {
  return createHmac("sha256", token).update("uperfumes:csrf:v1").digest("hex");
}

function exposeCsrf(req, res, token = currentToken(req)) {
  if (token) res.set("X-CSRF-Token", csrfProof(token));
}

function checkCsrf(req, res, next) {
  const token = currentToken(req);
  if (req.method !== "POST" || !token || !readSession(req)) return next();
  const supplied = req.get("X-CSRF-Token") || "";
  if (!/^[a-f0-9]{64}$/.test(supplied) ||
      !timingSafeEqual(Buffer.from(supplied), Buffer.from(csrfProof(token)))) {
    return res.status(403).json({ error: "expired", errors: ["Recarga la página para confirmar tu sesión."] });
  }
  next();
}

function newReceipt() {
  const token = randomBytes(32).toString("hex");
  return { token, hash: digest(token) };
}

function setReceipt(req, res, buyOrder, token) {
  res.cookie("up_receipt", token, {
    ...cookieOptions(req), path: "/api/orders/" + buyOrder, maxAge: 24 * 60 * 60 * 1000
  });
}

function receiptHash(req) {
  const token = (req.headers.cookie || "").match(/(?:^|;\s*)up_receipt=([a-f0-9]{64})(?:;|$)/)?.[1];
  return token ? digest(token) : null;
}

function readSession(req) {
  const token = currentToken(req);
  if (!token) return null;
  return usersDb().prepare(`
    SELECT s.user_id AS id, s.token_hash AS tokenHash,
           p.account_key AS accountKey
    FROM sessions s JOIN profiles p ON p.user_id = s.user_id
    WHERE s.token_hash = ? AND s.expires_at > ?
  `).get(digest(token), Date.now());
}

function startSession(db, req, userId) {
  const token = randomBytes(32).toString("hex");
  const previous = currentToken(req);
  if (previous) db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(digest(previous));
  db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(Date.now());
  db.prepare("INSERT INTO sessions VALUES (?, ?, ?)").run(digest(token), userId, Date.now() + lifetime);
  return token;
}

function setCookie(req, res, token) {
  const options = cookieOptions(req);
  if (token) exposeCsrf(req, res, token);
  // Las sesiones previas a Mis pedidos solo se enviaban a /api/account.
  res.clearCookie("up_session", { ...options, path: "/api/account" });
  if (token) res.cookie(cookieName, token, { ...options, maxAge: lifetime });
  else res.clearCookie(cookieName, options);
}

module.exports = { readSession, startSession, setCookie, checkCsrf, exposeCsrf, newReceipt, setReceipt, receiptHash };
