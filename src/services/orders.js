const { createHash } = require("node:crypto");
const inventory = require("./inventory");
const db = require("../db");

const insertOrderStmt = db.prepare(`
  INSERT INTO orders (
    buy_order, session_id, amount, account_key, receipt_hash,
    customer_name, customer_email, delivery_address, notes,
    payment_method, status, shipping_amount, shipping_region
  ) VALUES (
    @buyOrder, @sessionId, @amount, @accountKey, @receiptHash,
    @customerName, @customerEmail, @deliveryAddress, @notes,
    @paymentMethod, @status, @shippingAmount, @shippingRegion
  )
`);

const insertItemStmt = db.prepare(`
  INSERT INTO order_items (order_id, perfume_id, house, name, badge, ml, qty, unit_price)
  VALUES (@orderId, @perfumeId, @house, @name, @badge, @ml, @qty, @unitPrice)
`);

const getByBuyOrderStmt = db.prepare(`SELECT * FROM orders WHERE buy_order = ?`);
const getByTokenStmt = db.prepare(`SELECT * FROM orders WHERE webpay_token = ?`);
// La consulta solo puede devolver un recibo con autorización del comprador.
const receiptStmt = db.prepare(`
  SELECT id, buy_order, amount, shipping_amount, payment_method, status, created_at,
         webpay_authorization_code, webpay_card_last4, webpay_transaction_date
  FROM orders WHERE buy_order = @buyOrder AND (
    account_key = @accountKey OR
    (account_key IS NULL AND receipt_hash = @receiptHash AND created_at > datetime('now', '-1 day'))
  )
`);
const getItemsStmt = db.prepare(`SELECT * FROM order_items WHERE order_id = ? ORDER BY id`);

const setWebpayTokenStmt = db.prepare(`
  UPDATE orders SET webpay_token = ?, updated_at = datetime('now') WHERE buy_order = ?
`);

const setWebpayResultStmt = db.prepare(`
  UPDATE orders SET
    status = ?,
    webpay_authorization_code = ?,
    webpay_response_code = ?,
    webpay_card_last4 = ?,
    webpay_transaction_date = ?,
    updated_at = datetime('now')
  WHERE buy_order = ?
`);

const setStatusStmt = db.prepare(`
  UPDATE orders SET status = ?, updated_at = datetime('now') WHERE buy_order = ?
`);

/** El pedido y todos sus ítems se guardan juntos o no se guarda nada. */
const createOrderTx = db.transaction((order, items, amounts) => {
  const info = insertOrderStmt.run({shippingAmount:0, shippingRegion:'', accountKey:null, receiptHash:null, ...order});
  inventory.reserve(order.buyOrder, amounts);
  const orderId = Number(info.lastInsertRowid);
  for (const item of items) {
    insertItemStmt.run({ orderId, ...item });
  }
});

function withItems(row) {
  if (!row) return null;
  row.items = getItemsStmt.all(row.id);
  return row;
}

function createOrder(order, items, amounts) {
  createOrderTx.immediate(order, items, amounts);
  return getByBuyOrder(order.buyOrder);
}

function getByBuyOrder(buyOrder) {
  return withItems(getByBuyOrderStmt.get(buyOrder));
}

function getReceipt(buyOrder, accountKey, receiptHash) {
  return toPublicJSON(withItems(receiptStmt.get({ buyOrder, accountKey, receiptHash })));
}

const tokenHash = token => "sha256:" + createHash("sha256").update(token).digest("hex");

function getByWebpayToken(token) {
  if (!validWebpayToken(token)) return null;
  // Compatibilidad con pagos iniciados antes de la actualización.
  return getByTokenStmt.get(tokenHash(token)) || getByTokenStmt.get(token);
}

function validWebpayToken(token) {
  return typeof token === "string" && /^[a-zA-Z0-9_-]{1,256}$/.test(token);
}

function setWebpayToken(buyOrder, token) {
  setWebpayTokenStmt.run(tokenHash(token), buyOrder);
}

const setWebpayResult = db.transaction((buyOrder, result) => {
  if (getByBuyOrderStmt.get(buyOrder)?.status !== "pending_webpay") return;
  if (result.status === "rejected") inventory.release(buyOrder);
  setWebpayResultStmt.run(
    result.status,
    result.authorizationCode || null,
    typeof result.responseCode === "number" ? result.responseCode : null,
    result.cardLast4 || null,
    result.transactionDate || null,
    buyOrder
  );
}).immediate;

const setStatus = db.transaction((buyOrder, status) => {
  if (getByBuyOrderStmt.get(buyOrder)?.status !== "pending_webpay") return;
  if (["failed", "cancelled", "amount_mismatch"].includes(status)) inventory.release(buyOrder);
  setStatusStmt.run(status, buyOrder);
}).immediate;

/** Subconjunto seguro para devolver por la API (sin datos internos de Webpay). */
function toPublicJSON(order) {
  if (!order) return null;
  return {
    buyOrder: order.buy_order,
    amount: order.amount,
    subtotal: order.amount - order.shipping_amount,
    shippingAmount: order.shipping_amount,
    items: (order.items || []).map((item) => ({
      perfumeId: item.perfume_id,
      house: item.house,
      name: item.name,
      badge: item.badge,
      ml: item.ml,
      qty: item.qty,
      unitPrice: item.unit_price,
      lineTotal: item.unit_price * item.qty
    })),
    paymentMethod: order.payment_method,
    status: order.status,
    authorizationCode: order.webpay_authorization_code,
    cardLast4: order.webpay_card_last4?.slice(-4),
    transactionDate: order.webpay_transaction_date,
    createdAt: order.created_at
  };
}

function listForAccount(accountKey) {
  const rows = db.prepare(`
    SELECT id, buy_order, amount, shipping_amount, shipping_region, delivery_address,
           payment_method, status, created_at
    FROM orders WHERE account_key = ? ORDER BY id DESC
  `).all(accountKey);
  return rows.map(row => ({
    ...toPublicJSON(withItems(row)),
    shippingRegion: row.shipping_region,
    deliveryAddress: row.delivery_address
  }));
}

module.exports = {
  listForAccount,
  getReceipt,
  validWebpayToken,
  createOrder,
  getByBuyOrder,
  getByWebpayToken,
  setWebpayToken,
  setWebpayResult,
  setStatus,
  toPublicJSON
};
