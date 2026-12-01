const express = require("express");
const rateLimit = require("express-rate-limit");
const { randomBytes, createHash, scrypt, timingSafeEqual } = require("node:crypto");
const { promisify } = require("node:util");
const usersDb = require("../db/users");

const router = express.Router();
const derive = promisify(scrypt);
const cookieName = "up_session";
const lifetime = 7 * 24 * 60 * 60 * 1000;
const dummySalt = randomBytes(16);
const digest = token => createHash("sha256").update(token).digest("hex");

function cookieOptions(req) {
  return {
    httpOnly: true, sameSite: "strict", path: "/api/account",
    secure: req.secure || req.get("origin")?.startsWith("https://") || false
  };
}
function currentToken(req) {
  return (req.headers.cookie || "").match(/(?:^|;\s*)up_session=([a-f0-9]{64})(?:;|$)/)?.[1];
}
function startSession(db, req, userId) {
  const token = randomBytes(32).toString("hex");
  const previous = currentToken(req);
  if (previous) db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(digest(previous));
  db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(Date.now());
  db.prepare("INSERT INTO sessions VALUES (?, ?, ?)").run(digest(token), userId, Date.now() + lifetime);
  return token;
}
router.use((req, res, next) => {
  res.set("Cache-Control", "no-store");
  if (req.method === "POST") {
    const origin = req.get("origin");
    const allowed = [req.protocol + "://" + req.get("host")];
    if (process.env.PUBLIC_BASE_URL) allowed.push(new URL(process.env.PUBLIC_BASE_URL).origin);
    if (!req.is("application/json") || (origin && !allowed.includes(origin)) || req.get("sec-fetch-site") === "cross-site")
      return res.status(403).json({ error: "request" });
  }
  next();
});
router.get("/session", (req, res) => {
  const token = currentToken(req);
  const user = token && usersDb().prepare(`SELECT email FROM sessions JOIN users ON users.id = sessions.user_id
    WHERE token_hash = ? AND expires_at > ?`).get(digest(token), Date.now());
  res.json({ user: user || null });
});

const attempts = rateLimit({
  windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false,
  message: { error: "limited" }
});
function authenticate(register) {
  return async (req, res, next) => {
    try {
      const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
      const password = req.body?.password;
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(email) || email.length > 254 ||
          typeof password !== "string" || password.length < 8 || password.length > 128)
        return res.status(400).json({ error: "invalid" });

      const db = usersDb();
      const user = register ? null : db.prepare("SELECT * FROM users WHERE email = ?").get(email);
      const salt = register ? randomBytes(16) : user?.salt || dummySalt;
      const hash = await derive(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 });
      if (!register && (!user || !timingSafeEqual(user.password_hash, hash)))
        return res.status(401).json({ error: "credentials" });

      const token = db.transaction(() => {
        let id = user?.id;
        if (register) {
          const record = db.prepare("INSERT INTO users(email, salt, password_hash) VALUES (?, ?, ?) ON CONFLICT(email) DO NOTHING")
            .run(email, salt, hash);
          if (!record.changes) return null;
          id = record.lastInsertRowid;
        }
        return startSession(db, req, id);
      })();
      if (!token) return res.status(409).json({ error: "unavailable" });
      res.cookie(cookieName, token, { ...cookieOptions(req), maxAge: lifetime })
        .status(register ? 201 : 200).json({ user: { email } });
    } catch (err) { next(err); }
  };
}
router.post("/register", attempts, authenticate(true));
router.post("/login", attempts, authenticate(false));
router.post("/logout", (req, res) => {
  const token = currentToken(req);
  if (token) usersDb().prepare("DELETE FROM sessions WHERE token_hash = ?").run(digest(token));
  res.clearCookie(cookieName, cookieOptions(req)).sendStatus(204);
});
module.exports = router;
