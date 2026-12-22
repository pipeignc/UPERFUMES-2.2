const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { once } = require("node:events");
const { scryptSync, randomBytes } = require("node:crypto");
const Database = require("better-sqlite3");

const temp = fs.mkdtempSync(path.join(os.tmpdir(), "uperfumes-account-"));
process.env.DATABASE_PATH = path.join(temp, "orders.sqlite");
process.env.PUBLIC_BASE_URL = "http://localhost";
const credentials = { email: "prueba@example.com", password: "prueba-privada" };
const registration = {
  ...credentials, password: "frase privada de prueba", fullName: "Andrea Pérez", rut: "12.345.678-5",
  address: "Los Aromos 123", commune: "Renca", region: "Metropolitana"
};
let server, base;

before(async () => {
  // Reproduce una cuenta que ya existía antes de la tabla de perfiles.
  const legacy = new Database(process.env.DATABASE_PATH + ".users.sqlite");
  legacy.exec("CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE, salt BLOB NOT NULL, password_hash BLOB NOT NULL)");
  const salt = randomBytes(16);
  const hash = scryptSync(credentials.password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 });
  legacy.prepare("INSERT INTO users VALUES (1, ?, ?, ?)").run("anterior@example.com", salt, hash);
  legacy.close();
  server = require("../src/app").listen(0, "127.0.0.1");
  await once(server, "listening");
  base = "http://127.0.0.1:" + server.address().port + "/api/";
});

after(async () => {
  await new Promise(resolve => server.close(resolve));
  require("../src/db/users")().close();
  require("../src/db").close();
  fs.rmSync(temp, { recursive: true, force: true });
});

const proofs = new Map();
async function api(route, cookie = "", body, status = 200, headers = {}) {
  if (body && proofs.has(cookie)) headers = { "X-CSRF-Token": proofs.get(cookie), ...headers };
  const response = await fetch(base + route, {
    method: body ? "POST" : "GET",
    headers: { cookie, "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body)
  });
  const data = response.status === 204 ? {} : await response.json();
  assert.equal(response.status, status, route + " " + (data.error || ""));
  const session = response.headers.getSetCookie().find(value => value.startsWith("up_session_v2="));
  const nextCookie = session?.split(";")[0];
  if (response.headers.has("X-CSRF-Token")) proofs.set(nextCookie || cookie, response.headers.get("X-CSRF-Token"));
  return { ...data, cookie: nextCookie };
}

test("las cuentas anteriores conservan sus credenciales y pueden completar el perfil", async () => {
  const { cookie, user } = await api("account/login", "", { ...credentials, email: "anterior@example.com" });
  assert.equal(user.rut, "");
  assert.equal(user.autofill, false);
  const updated = await api("account/profile", cookie, registration);
  assert.equal(updated.user.rut, "12345678-5");
  assert.equal(updated.user.email, "anterior@example.com");
  assert.equal(updated.user.address, "");
  await api("account/address", cookie, registration);
  assert.equal((await api("account/session", cookie)).user.address, registration.address);
});

test("registro, datos necesarios para comprar y aislamiento de los pedidos", async () => {
  for (const invalid of [{password: "frase corta"}, {rut:"12.345.678-6"}, {fullName:"Andrea"}, {region:"No existe"}, {address:""}]) {
    await api("account/register", "", { ...registration, ...invalid }, 400);
  }
  const { cookie, user } = await api("account/register", "", registration, 201);
  assert.ok(cookie);
  assert.equal(user.password_hash, undefined);
  assert.equal((await api("account/checkout", cookie)).details, undefined);
  await api("account/privacy", cookie, { autofill: true }, 403, { "X-CSRF-Token": "" });
  await api("account/privacy", cookie, { autofill: true });
  const { details } = await api("account/checkout", cookie);
  assert.equal(details.rut, undefined);
  assert.equal(details.address, registration.address);
  await api("account/photo", cookie, { photo: "https://example.com/avatar.png" }, 400);
  await api("account/profile", cookie, registration, 401, { "X-Account-Key": "sesion-anterior" });
  await api("account/address", cookie, registration, 403, { Origin: "https://otro.example" });

  const items = [{ perfumeId: "mykonos-inferno", ml: 3, qty: 1 }];
  const { total } = await api("quote", "", { items, region: user.region });
  const order = {
    items, region: user.region, quotedTotal: total, paymentMethod: "transferencia",
    customerEmail: user.email, customerName: user.fullName, deliveryAddress: user.address
  };
  const other = await api("account/register", "", { ...registration, email: "otra@example.com" }, 201);
  await api("orders", cookie, order, 403, { "X-CSRF-Token": "" });
  await api("orders", other.cookie, { ...order, checkoutAccount: user.accountKey }, 409);
  await api("orders", "", { ...order, accountKey: user.accountKey }, 201);
  const { buyOrder } = await api("orders", cookie, { ...order, checkoutAccount: user.accountKey }, 201);
  await api("orders/" + buyOrder, other.cookie, undefined, 404);
  await api("orders/" + buyOrder, "", undefined, 404);
  await api("orders/" + buyOrder, cookie);
  await api("account/orders", "", undefined, 401);
  assert.deepEqual((await api("account/orders", other.cookie)).orders, []);
  await api("account/address", cookie, { ...registration, address: "Otra calle 100" });
  const { orders } = await api("account/orders", cookie);
  assert.deepEqual(orders.map(o => o.buyOrder), [buyOrder]);
  assert.equal(orders[0].items[0].perfumeId, items[0].perfumeId);
  assert.equal(orders[0].deliveryAddress, registration.address);
  assert.equal(orders[0].amount, total);
});

test("cerrar otras sesiones y cambiar la contraseña revoca las cookies correspondientes", async () => {
  const customer = { ...registration, email: "seguridad@example.com" };
  const { cookie } = await api("account/register", "", customer, 201);
  const other = await api("account/login", "", customer);
  await api("account/sessions/close-others", cookie, {}, 204);
  assert.equal((await api("account/session", other.cookie)).user, null);
  const third = await api("account/login", "", customer);
  const newPassword = "otra-contraseña";
  await api("account/password", cookie, { currentPassword: customer.password, newPassword: "frase corta" }, 400);
  await api("account/password", cookie, { currentPassword: "incorrecta", newPassword }, 403);
  const rotated = await api("account/password", cookie, { currentPassword: customer.password, newPassword }, 204);
  assert.equal((await api("account/session", cookie)).user, null);
  assert.equal((await api("account/session", third.cookie)).user, null);
  assert.equal((await api("account/session", rotated.cookie)).user.email, customer.email);
  await api("account/login", "", customer, 401);
  assert.notEqual(proofs.get(rotated.cookie), proofs.get(cookie));
  await api("account/logout", rotated.cookie, {}, 204);
  assert.equal((await api("account/session", rotated.cookie)).user, null);
});
