const express = require("express");
const rateLimit = require("express-rate-limit");
const { randomBytes, scrypt, timingSafeEqual } = require("node:crypto");
const { promisify } = require("node:util");
const usersDb = require("../db/users");

const router = express.Router();
const derive = promisify(scrypt);
const { readSession, setCookie, startSession, checkCsrf, exposeCsrf } = require("../services/session");
const { personalData, deliveryData, profile } = require("../services/profile");
const { listForAccount } = require("../services/orders");
const dummySalt = randomBytes(16);
const hashPassword = (password, salt) => derive(password, salt, 64, {
  N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024
});
const validPassword = value => typeof value === "string" && value.length >= 8 && value.length <= 128;
const validNewPassword = value => validPassword(value) && Array.from(value).length >= 15;

router.get("/session", (req, res) => {
  const session = readSession(req);
  if (session) exposeCsrf(req, res);
  res.json({ user: session ? profile(usersDb(), session.id) : null });
});

router.get("/checkout", (req, res) => {
  const session = readSession(req);
  if (!session) return res.json({ accountKey: null });
  exposeCsrf(req, res);
  const details = usersDb().prepare(`
    SELECT email, full_name AS fullName, address, commune, region
    FROM profiles JOIN users ON users.id = profiles.user_id
    WHERE user_id = ? AND autofill = 1
  `).get(session.id);
  res.json({ accountKey: session.accountKey, details });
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
      if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(email) || (!register && !validPassword(password)))
        return res.status(400).json({ error: "invalid" });

      if (register && !validNewPassword(password)) return res.status(400).json({ error: "passwordHint" });
      const personal = register ? personalData(req.body) : {};
      const delivery = register ? deliveryData(req.body) : {};
      if (personal.error || delivery.error)
        return res.status(400).json({ error: personal.error || delivery.error });

      const db = usersDb();
      const user = register ? null : db.prepare("SELECT id, salt, password_hash FROM users WHERE email = ?").get(email);
      const salt = register ? randomBytes(16) : user?.salt || dummySalt;
      const hash = await hashPassword(password, salt);
      if (!register && (!user || !timingSafeEqual(user.password_hash, hash)))
        return res.status(401).json({ error: "credentials" });

      const session = db.transaction(() => {
        let id = user?.id;
        if (register) {
          const record = db.prepare("INSERT INTO users(email, salt, password_hash) VALUES (?, ?, ?) ON CONFLICT(email) DO NOTHING")
            .run(email, salt, hash);
          if (!record.changes) return null;
          id = record.lastInsertRowid;
          db.prepare(`INSERT INTO profiles(user_id, full_name, rut, phone, address, commune, region, autofill)
            VALUES (@id, @fullName, @rut, @phone, @address, @commune, @region, @autofill)`)
            .run({ id, ...personal, ...delivery, autofill: Number(req.body.autofill === true) });
        } else if (!db.prepare("SELECT 1 FROM users WHERE id = ? AND password_hash = ?").get(id, hash)) {
          return null;
        }
        return { id, token: startSession(db, req, id) };
      }).immediate();
      if (!session) return res.status(register ? 409 : 401).json({ error: register ? "unavailable" : "credentials" });
      setCookie(req, res, session.token);
      res.status(register ? 201 : 200).json({ user: profile(db, session.id) });
    } catch (err) { next(err); }
  };
}
router.post("/register", attempts, authenticate(true));
router.post("/login", attempts, authenticate(false));
router.use(checkCsrf);
router.post("/logout", (req, res) => {
  const session = readSession(req);
  if (session) usersDb().prepare("DELETE FROM sessions WHERE token_hash = ?").run(session.tokenHash);
  setCookie(req, res, null);
  res.sendStatus(204);
});

router.use((req, res, next) => {
  const session = readSession(req);
  // Evita guardar datos en otra cuenta si se cambió de sesión en otra pestaña.
  const expected = req.get("X-Account-Key");
  if (!session || (expected && expected !== session.accountKey))
    return res.status(401).json({ error: "expired" });
  req.session = session;
  next();
});

router.get("/orders", (req, res) => {
  res.json({ orders: listForAccount(req.session.accountKey) });
});

function updateProfile(validate, sql) {
  return (req, res) => {
    const values = validate(req.body);
    if (values.error) return res.status(400).json(values);
    const db = usersDb();
    const id = req.session.id;
    db.prepare(sql).run({ ...values, id });
    res.json({ user: profile(db, id) });
  };
}

router.post("/profile", updateProfile(personalData,
  "UPDATE profiles SET full_name = @fullName, rut = @rut, phone = @phone WHERE user_id = @id"));
router.post("/address", updateProfile(deliveryData,
  "UPDATE profiles SET address = @address, commune = @commune, region = @region WHERE user_id = @id"));
router.post("/privacy", updateProfile(
  ({ autofill }) => typeof autofill === "boolean" ? { autofill: Number(autofill) } : { error: "invalid" },
  "UPDATE profiles SET autofill = @autofill WHERE user_id = @id"));
router.post("/photo", updateProfile(({ photo }) => {
  if (photo === "") return { photo };
  if (typeof photo !== "string" || photo.length > 85000 || !/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(photo))
    return { error: "badPhoto" };
  const bytes = Buffer.from(photo.split(",")[1], "base64");
  if (bytes.at(-2) !== 255 || bytes.at(-1) !== 217) return { error: "badPhoto" };
  return { photo };
}, "UPDATE profiles SET photo = @photo WHERE user_id = @id"));

router.post("/sessions/close-others", (req, res) => {
  usersDb().prepare("DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?")
    .run(req.session.id, req.session.tokenHash);
  res.sendStatus(204);
});

router.post("/password", attempts, async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!validPassword(currentPassword) || !validNewPassword(newPassword) || currentPassword === newPassword)
      return res.status(400).json({ error: "badPassword" });
    const db = usersDb();
    const id = req.session.id;
    const user = db.prepare("SELECT salt, password_hash FROM users WHERE id = ?").get(id);
    if (!timingSafeEqual(user.password_hash, await hashPassword(currentPassword, user.salt)))
      return res.status(403).json({ error: "wrongPassword" });
    const salt = randomBytes(16);
    const hash = await hashPassword(newPassword, salt);
    const token = db.transaction(() => {
      if (!readSession(req)) return null;
      db.prepare("UPDATE users SET salt = ?, password_hash = ? WHERE id = ?").run(salt, hash, id);
      db.prepare("DELETE FROM sessions WHERE user_id = ?").run(id);
      return startSession(db, req, id);
    }).immediate();
    if (!token) return res.status(401).json({ error: "expired" });
    setCookie(req, res, token);
    res.sendStatus(204);
  } catch (err) { next(err); }
});

module.exports = router;
