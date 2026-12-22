const express = require("express");
const ordersService = require("../services/orders");
const webpayService = require("../services/webpay");

const router = express.Router();

/**
 * URL de retorno que se le entrega a Transbank al crear la transacción.
 * Transbank llama acá de dos maneras distintas (hay que soportar ambas):
 *
 *   - GET  con  ?token_ws=...         → la persona SÍ terminó de pagar
 *     (aprobado o rechazado, eso lo dice el commit, no el método HTTP).
 *   - POST con  TBK_TOKEN / TBK_ID_SESION / TBK_ORDEN_COMPRA (sin token_ws)
 *     → la persona volvió sin terminar de ingresar la tarjeta (se arrepintió
 *     o se le acabó el tiempo). NO hay que hacer commit en este caso: la
 *     transacción no quedó en un estado que se pueda confirmar, y Transbank
 *     devuelve error si se intenta.
 *
 * Si token_ws llega junto con los TBK_*, token_ws manda.
 */
async function handleReturn(req, res) {
  const tokenWs = req.query.token_ws || req.body?.token_ws;

  if (tokenWs) {
    return handleCommit(tokenWs, res);
  }

  const abortedBuyOrder = req.query.TBK_ORDEN_COMPRA || req.body?.TBK_ORDEN_COMPRA;
  if (typeof abortedBuyOrder === "string") {
    const order = ordersService.getByBuyOrder(abortedBuyOrder);
    const abortToken = req.query.TBK_TOKEN || req.body?.TBK_TOKEN;
    const sessionId = req.query.TBK_ID_SESION || req.body?.TBK_ID_SESION;
    const samePayment = abortToken
      ? ordersService.getByWebpayToken(abortToken)?.buy_order === abortedBuyOrder
      : sessionId === order?.session_id;
    if (!order || order.payment_method !== "webpay" || !samePayment) {
      return res.redirect("/confirmacion.html?error=1");
    }
    if (order.status === "pending_webpay") {
      ordersService.setStatus(abortedBuyOrder, "cancelled");
    }
    const cancelled = ["pending_webpay", "cancelled"].includes(order.status);
    return res.redirect(`/confirmacion.html?order=${encodeURIComponent(abortedBuyOrder)}${cancelled ? "&cancelado=1" : ""}`);
  }

  // Ni token_ws ni TBK_ORDEN_COMPRA: no debería pasar en un flujo normal.
  return res.redirect("/confirmacion.html?error=1");
}

async function handleCommit(token, res) {
  // Si la persona recarga esta página (o Transbank reintenta la llamada), el
  // pedido ya quedó resuelto: confirmar de nuevo daría error. Se muestra el
  // resultado que ya está guardado.
  const order = ordersService.getByWebpayToken(token);
  if (!order || order.payment_method !== "webpay") return res.redirect("/confirmacion.html?error=1");
  const buyOrder = order.buy_order;
  if (order.status !== "pending_webpay") {
    return res.redirect(`/confirmacion.html?order=${encodeURIComponent(buyOrder)}`);
  }

  let commitResponse;
  try {
    commitResponse = await webpayService.commitTransaction(token);
  } catch {
    console.error("No se pudo confirmar el pago con Webpay.");
    return res.redirect("/confirmacion.html?error=1");
  }

  if (commitResponse?.buy_order !== buyOrder ||
      (commitResponse.session_id != null && commitResponse.session_id !== order.session_id)) {
    console.error("La confirmación de Webpay no corresponde a la transacción.");
    return res.redirect("/confirmacion.html?error=1");
  }
  const approved = webpayService.isApproved(commitResponse);
  if (approved && commitResponse.amount !== order.amount) {
    console.error("Webpay devolvió un monto diferente al pedido.");
    ordersService.setStatus(buyOrder, "amount_mismatch");
    return res.redirect("/confirmacion.html?error=1");
  }

  const last4 = String(commitResponse.card_detail?.card_number || "").slice(-4);

  ordersService.setWebpayResult(buyOrder, {
    status: approved ? "approved" : "rejected",
    authorizationCode: commitResponse.authorization_code,
    responseCode: commitResponse.response_code,
    cardLast4: /^\d{4}$/.test(last4) ? last4 : null,
    transactionDate: commitResponse.transaction_date
  });

  return res.redirect(`/confirmacion.html?order=${encodeURIComponent(buyOrder)}`);
}

router.route("/retorno").get(onReturn).post(onReturn);

function onReturn(req, res, next) {
  handleReturn(req, res).catch(next);
}

module.exports = router;
