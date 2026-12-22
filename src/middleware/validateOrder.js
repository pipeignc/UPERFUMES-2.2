const { body, validationResult } = require("express-validator");

const { MAX_LINES, MAX_QTY, validItem } = require("../utils/orderItems");

const createOrderRules = [
  body("items")
    .isArray({ min: 1, max: MAX_LINES })
    .withMessage(`El pedido debe tener entre 1 y ${MAX_LINES} productos.`)
    .bail()
    .custom(items => items.every(validItem))
    .withMessage("Perfume, formato o cantidad no válidos."),
  body("region").isString().isLength({ min: 1, max: 80 }).withMessage("Región no válida."),
  body("customerName")
    .isString().withMessage("Se esperaba un texto.").bail().trim().isLength({ min: 2, max: 120 })
    .withMessage("El nombre debe tener entre 2 y 120 caracteres."),
  body("customerEmail")
    .isString().isLength({ max: 254 }).isEmail().withMessage("El correo no es válido.").bail()
    .normalizeEmail(),
  body("deliveryAddress")
    .isString().withMessage("Se esperaba un texto.").bail().trim().isLength({ min: 5, max: 400 })
    .withMessage("La dirección debe tener entre 5 y 400 caracteres."),
  body("notes")
    .optional()
    .isString().withMessage("Se esperaba un texto.").bail().trim().isLength({ max: 400 })
    .withMessage("Las notas no pueden superar los 400 caracteres."),
  body("paymentMethod")
    .custom(value => ["webpay", "transferencia"].includes(value))
    .withMessage("Método de pago no válido.")
];

function handleValidation(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    // Mensajes únicos: con varios ítems el mismo error podría repetirse.
    const messages = [...new Set(errors.array().map((e) => e.msg))];
    return res.status(400).json({ ok: false, errors: messages });
  }
  next();
}

module.exports = { createOrderRules, handleValidation, MAX_QTY };
