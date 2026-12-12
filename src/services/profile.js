const { settings } = require("./shop");

function clean(value) {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
}

function normalizeRut(input) {
  const value = clean(input).replace(/[.\s-]/g, "").toUpperCase();
  if (!/^[1-9]\d{5,7}[\dK]$/.test(value)) return null;
  const digits = value.slice(0, -1);
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    sum += Number(digits[digits.length - 1 - i]) * (2 + i % 6);
  }
  const check = "0123456789K"[(11 - sum % 11) % 11];
  return check === value.at(-1) ? digits + "-" + check : null;
}

function personalData(body) {
  const fullName = clean(body.fullName);
  const phone = clean(body.phone);
  const rut = normalizeRut(body.rut);
  if (!rut) return { error: "badRut" };
  if (fullName.length > 120 || !/\p{L}.*\s+.*\p{L}/u.test(fullName)) return { error: "badName" };
  if (phone && (!/^\+?[\d ()-]{8,24}$/.test(phone) || !/^\d{8,15}$/.test(phone.replace(/\D/g, ""))))
    return { error: "badPhone" };
  return { fullName, phone, rut };
}

function deliveryData(body) {
  const address = clean(body.address);
  const commune = clean(body.commune);
  const region = clean(body.region);
  if (address.length < 5 || address.length > 240 || commune.length < 2 || commune.length > 80 ||
      !Object.hasOwn(settings().shippingRegions, region)) return { error: "badDelivery" };
  return { address, commune, region };
}

function profile(db, id) {
  const user = db.prepare(`
    SELECT email, account_key AS accountKey, full_name AS fullName, rut, phone,
           address, commune, region, photo, autofill
    FROM users JOIN profiles ON users.id = profiles.user_id WHERE users.id = ?
  `).get(id);
  return { ...user, autofill: Boolean(user.autofill) };
}

module.exports = { personalData, deliveryData, profile };
