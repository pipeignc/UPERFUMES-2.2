const inventory = require("./inventory");
const db = require("../db");

const insertOrderStmt = db.prepare(`
  INSERT INTO orders (
    buy_order, session_id, amount, account_key,
    customer_name, customer_email, delivery_address, notes,
    payment_method, status, shipping_amount, shipping_region
  ) VALUES (
    @buyOrder, @sessionId, @amount, @accountKey,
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
    webpay_raw_response = ?,
    updated_at = datetime('now')
  WHERE buy_order = ?
`);

const setStatusStmt = db.prepare(`
  UPDATE orders SET status = ?, updated_at = datetime('now') WHERE buy_order = ?
`);

/** El pedido y todos sus ítems se guardan juntos o no se guarda nada. */
const createOrderTx = db.transaction((order, items, amounts) => {
  const info = insertOrderStmt.run({shippingAmount:0, shippingRegion:'', accountKey:null, ...order});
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

function getByWebpayToken(token) {
  return withItems(getByTokenStmt.get(token));
}

function setWebpayToken(buyOrder, token) {
  setWebpayTokenStmt.run(token, buyOrder);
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
    result.rawResponse ? JSON.stringify(result.rawResponse) : null,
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
    shippingRegion: order.shipping_region,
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
    customerName: order.customer_name,
    customerEmail: order.customer_email,
    deliveryAddress: order.delivery_address,
    notes: order.notes,
    paymentMethod: order.payment_method,
    status: order.status,
    authorizationCode: order.webpay_authorization_code,
    cardLast4: order.webpay_card_last4,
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
  return rows.map(row => toPublicJSON(withItems(row)));
}

module.exports = {
  listForAccount,
  createOrder,
  getByBuyOrder,
  getByWebpayToken,
  setWebpayToken,
  setWebpayResult,
  setStatus,
  toPublicJSON
};
