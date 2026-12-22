const helmet = require("helmet");
const { Environment } = require("transbank-sdk");

const webpayOrigins = [Environment.Integration, Environment.Production];
const self = "'self'";

function securityHeaders({ admin = false } = {}) {
  return helmet({
    contentSecurityPolicy: {
      directives: {
        baseUri: ["'none'"],
        frameAncestors: ["'none'"],
        frameSrc: ["'none'"],
        connectSrc: [self],
        scriptSrc: [self],
        styleSrc: admin ? [self] : [self, "https://fonts.googleapis.com"],
        fontSrc: admin ? [self] : [self, "https://fonts.gstatic.com"],
        formAction: admin ? [self] : [self, ...webpayOrigins],
        // El panel privado y el servidor de desarrollo usan HTTP local.
        upgradeInsecureRequests: null
      }
    },
    xFrameOptions: { action: "deny" },
    referrerPolicy: { policy: "no-referrer" }
  });
}

function noStore(req, res, next) {
  res.set("Cache-Control", "private, no-store");
  next();
}

// Los formularios de retorno de Transbank se procesan por separado.
function jsonApi(req, res, next) {
  if (req.method !== "POST") return next();
  const origin = req.get("origin");
  const localOrigin = req.protocol + "://" + req.get("host");
  const publicOrigin = process.env.PUBLIC_BASE_URL && new URL(process.env.PUBLIC_BASE_URL).origin;
  if (req.get("sec-fetch-site") === "cross-site" ||
      (origin !== undefined && origin !== localOrigin && origin !== publicOrigin)) {
    return res.status(403).json({ error: "request" });
  }
  if (!req.is("application/json")) return res.status(415).json({ error: "request" });
  if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
    return res.status(400).json({ error: "request" });
  }
  next();
}

module.exports = { securityHeaders, noStore, jsonApi, webpayOrigins };
