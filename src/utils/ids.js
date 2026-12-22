const crypto = require("crypto");

// Referencia aleatoria de 26 caracteres alfanuméricos, compatible con Transbank.
function generateBuyOrder() {
  return "UP" + crypto.randomBytes(12).toString("hex").toUpperCase();
}

/** sessionId admite hasta 61 caracteres; un UUID (36) sobra de margen. */
function generateSessionId() {
  return crypto.randomUUID();
}

module.exports = { generateBuyOrder, generateSessionId };
