const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const directory = fs.mkdtempSync(path.join(os.tmpdir(), "uperfumes-security-"));
process.env.DATABASE_PATH = path.join(directory, "test.sqlite");
process.env.PUBLIC_BASE_URL = "https://tienda.example";
process.env.ALLOWED_ORIGIN = "*";

let server, base;
before(async () => {
  server = require("../src/app").listen(0, "127.0.0.1");
  await once(server, "listening");
  base = "http://127.0.0.1:" + server.address().port;
});
after(async () => {
  await new Promise(resolve => server.close(resolve));
  require("../src/db").close();
  fs.rmSync(directory, { recursive: true, force: true });
});

const order = {
  customerName: "María D'Ávila", customerEmail: "prueba@example.org",
  deliveryAddress: "Pasaje Las Rosas 123", notes: "Timbre A & B",
  paymentMethod: "transferencia", region: "Metropolitana", quotedTotal: 11990,
  items: [{ perfumeId: "mancera-amore-caffe", ml: 3, qty: 1 }]
};

const submit = (data = order, headers = {}) => fetch(base + "/api/orders", {
  method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(data)
});

test("la política permite scripts propios, formularios de Webpay y respuestas privadas sin caché", async () => {
  const home = await fetch(base);
  const policy = home.headers.get("content-security-policy");
  assert.match(policy, /script-src 'self';/);
  assert.match(policy, /frame-ancestors 'none'/);
  assert.match(policy, /form-action 'self' https:\/\/webpay3gint\.transbank\.cl https:\/\/webpay3g\.transbank\.cl/);
  assert.doesNotMatch(policy, /unsafe-inline|unsafe-eval/);
  assert.equal(home.headers.get("referrer-policy"), "no-referrer");
  for (const route of ["/api/account/session", "/api/catalog", "/confirmacion.html"]) {
    const response = await fetch(base + route);
    assert.match(response.headers.get("cache-control"), /no-store/);
    assert.equal(response.headers.get("access-control-allow-origin"), null);
  }
});

test("los pedidos requieren un origen permitido, JSON y formatos de catálogo válidos", async () => {
  assert.equal((await submit(order, { Origin: "https://otro.example" })).status, 403);
  assert.equal((await submit(order, { "Content-Type": "text/plain" })).status, 415);
  for (const invalid of [{ qty: [1] }, { ml: "3" }, { perfumeId: null }]) {
    const items = [{ ...order.items[0], ...invalid }];
    assert.equal((await submit({ ...order, items })).status, 400);
  }
  assert.equal((await submit({ ...order, region: ["Metropolitana"] })).status, 400);
});

test("los invitados reciben un comprobante privado limitado al pedido y a un día", async () => {
  const created = await submit(order, { Origin: process.env.PUBLIC_BASE_URL });
  assert.equal(created.status, 201);
  const { buyOrder, order: result } = await created.json();
  const cookie = created.headers.get("set-cookie");
  assert.ok(cookie.includes("Path=/api/orders/" + buyOrder + ";"));
  for (const key of ["HttpOnly", "SameSite=Strict", "Secure", "Max-Age=86400"]) assert.ok(cookie.includes(key));
  const receipt = id => fetch(base + "/api/orders/" + id, { headers: { cookie: cookie.split(";")[0] } });
  const response = await receipt(buyOrder);
  assert.equal(response.status, 200);
  const { order: saved } = await response.json();
  for (const key of ["customerName", "customerEmail", "notes", "deliveryAddress", "receiptHash", "sessionId"]) {
    assert.equal(Object.hasOwn(result, key), false);
    assert.equal(Object.hasOwn(saved, key), false);
  }
  const db = require("../src/db");
  const row = db.prepare("SELECT customer_name, notes FROM orders WHERE buy_order = ?").get(buyOrder);
  assert.equal(row.customer_name, order.customerName);
  assert.equal(row.notes, order.notes);
  const other = await (await submit()).json();
  assert.equal((await receipt(other.buyOrder)).status, 404);
  db.prepare("UPDATE orders SET created_at = datetime('now', '-2 days') WHERE buy_order = ?").run(buyOrder);
  assert.equal((await receipt(buyOrder)).status, 404);
});

test("Webpay asocia cada confirmación a su pedido y conserva solo los datos necesarios", async t => {
  const provider = require("../src/services/webpay");
  const data = { ...order, paymentMethod: "webpay" };
  const token = "PAGO_DE_PRUEBA";
  let tx;
  t.mock.method(provider, "createTransaction", async params => {
    tx = params;
    return { token, url: "https://webpay3gint.transbank.cl/webpayserver/initTransaction" };
  });
  const created = await submit(data);
  assert.equal(created.status, 201);
  const callback = () => fetch(base + "/webpay/retorno?token_ws=" + token, {redirect: "manual"});
  const payment = { status: "AUTHORIZED", response_code: 0, amount: tx.amount,
    session_id: tx.sessionId, buy_order: tx.buyOrder, card_detail: { card_number: "XXXX1234" } };
  const commit = t.mock.method(provider, "commitTransaction", async () => ({ ...payment, buy_order: "OTRO" }));
  const db = require("../src/db");
  const get = () => db.prepare("SELECT * FROM orders WHERE buy_order = ?").get(tx.buyOrder);
  assert.equal((await callback()).headers.get("location"), "/confirmacion.html?error=1");
  assert.equal(get().status, "pending_webpay");
  commit.mock.mockImplementation(async () => payment);
  assert.equal((await callback()).status, 302);
  const saved = get();
  assert.equal(saved.status, "approved");
  assert.equal(saved.webpay_card_last4, "1234");
  assert.equal(saved.webpay_raw_response, null);
  assert.notEqual(saved.webpay_token, token);
});
