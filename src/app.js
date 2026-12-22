const path = require("path");
const express = require("express");
const cors = require("cors");
const { securityHeaders, noStore, jsonApi } = require("./middleware/security");
const rateLimit = require("express-rate-limit");

const ordersRouter = require("./routes/orders");
const webpayRouter = require("./routes/webpay");
const errorHandler = require("./middleware/errorHandler");

const app = express();

// Por defecto solo se confía en el proxy local de la tienda.
app.set("trust proxy", process.env.TRUST_PROXY === undefined ? "loopback" : Number(process.env.TRUST_PROXY));
app.set("json escape", true);
app.use(securityHeaders());
app.use(["/api", "/webpay", "/asesor/api", "/confirmacion.html"], noStore);

// Solo se admite lectura pública desde el origen configurado explícitamente.
const allowedOrigin = process.env.ALLOWED_ORIGIN;
if (allowedOrigin && allowedOrigin !== "*") {
  app.use(["/api/catalog", "/api/shipping"], cors({
    origin: new URL(allowedOrigin).origin, methods: ["GET"]
  }));
}

app.use(express.json({ limit: "100kb" }));
app.use(["/api", "/asesor/api"], jsonApi);
app.use("/webpay/retorno", express.urlencoded({ extended: false, limit: "8kb", parameterLimit: 12 }));

// Transbank llama a /webpay/retorno hasta un par de veces en algunos casos
// de reintento; igual conviene no dejar el endpoint de crear pedidos abierto
// a abuso.
const ordersLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false
});

app.use("/api/account", require("./routes/account"));
app.use("/api/orders", ordersLimiter);
app.use("/api", ordersRouter);
app.use("/webpay", webpayRouter);
app.use('/api/advisor', rateLimit({windowMs:60000, limit:120, standardHeaders:true, legacyHeaders:false}), require('./routes/advisor'));

app.get("/asesor/", (req, res) => res.redirect(308, "/asesor.html"));
require("../integration/python-features.cjs")(app);

app.use(express.static(path.join(__dirname, "..", "public")));

app.get("/health", (req, res) => res.json({ ok: true }));

app.use(errorHandler);

module.exports = app;
