/**
 * Catálogo del lado del servidor.
 *
 * El precio que el navegador manda en el pedido NUNCA se usa para cobrar:
 * es solo referencial. El monto real que se le pasa a Webpay sale de ACÁ,
 * buscando por perfumeId + ml. Así, aunque alguien manipule la petición
 * desde el navegador, no puede pagar un precio distinto al real.
 *
 * Las fichas nuevas se renderizan desde /api/catalog y sus perfiles están
 * en profiles.json.
 */
const NICHE_PRICES = Object.freeze({ 3: 19490, 5: 25490, 10: 46490 });
const CEDRAT_BOISE_PRICES = Object.freeze({ 3: 6990, 5: 11490, 10: 19990 });

const CATALOG = {
  "dior-sauvage-edt": {
    house: "Dior", name: "Sauvage", badge: "EDT",
    prices: { 3: 6990, 5: 11490, 10: 19990 }
  },
  "invictus-victory-elixir": {
    house: "Paco Rabanne", name: "Invictus Victory Elixir", badge: "Elixir",
    prices: { 3: 6990, 5: 11490, 10: 19990 }
  },
  "dior-homme-intense": {
    house: "Dior", name: "Homme Intense", badge: "EDP",
    prices: { 3: 9990, 5: 14990, 10: 26990 }
  },
  "valentino-born-in-roma-extradose": {
    house: "Valentino", name: "Uomo Born in Roma Extradose", badge: "Extradose",
    prices: { 3: 6990, 5: 11490, 10: 19990 }
  },
  "jpg-le-male-elixir": {
    house: "Jean Paul Gaultier", name: "Le Male Elixir", badge: "Elixir",
    prices: { 3: 6990, 5: 11490, 10: 19990 }
  },
  "jpg-le-beau-le-parfum": {
    house: "Jean Paul Gaultier", name: "Le Beau Le Parfum", badge: "Le Parfum",
    prices: { 3: 6990, 5: 11490, 10: 19990 }
  },
  "jpg-le-male-le-parfum": {
    house: "Jean Paul Gaultier", name: "Le Male Le Parfum", badge: "Le Parfum",
    prices: { 3: 6990, 5: 11490, 10: 19990 }
  },
  "mancera-cedrat-boise": {
    house: "Mancera", name: "Cedrat Boise", badge: "EDP",
    prices: CEDRAT_BOISE_PRICES, initialStockMl: 100
  },
  "mykonos-inferno": {
    house: "Mykonos", name: "Inferno", badge: "",
    prices: { 3: 3990, 5: 5990, 10: 8990 }
  },
  "mykonos-inception": {
    house: "Mykonos", name: "Inception", badge: "EDP",
    prices: { 3: 3990, 5: 5990, 10: 8990 }
  },
  "azzaro-most-wanted-intense": {
    house: "Azzaro", name: "The Most Wanted Intense", badge: "EDP Intense",
    prices: { 3: 7490, 5: 11990, 10: 20990 }
  },
  "french-avenue-liquid-brun": {
    house: "French Avenue", name: "Liquid Brun", badge: "EDP",
    prices: { 3: 3990, 5: 5990, 10: 8990 }
  },
  "parfums-de-marly-althair": {
    house: "Parfums de Marly", name: "Althaïr", badge: "EDP",
    prices: NICHE_PRICES, initialStockMl: 0
  },
  "parfums-de-marly-layton": {
    house: "Parfums de Marly", name: "Layton", badge: "EDP",
    prices: NICHE_PRICES, initialStockMl: 0
  },
  "parfums-de-marly-percival": {
    house: "Parfums de Marly", name: "Percival", badge: "EDP",
    prices: NICHE_PRICES, initialStockMl: 0
  },
  "parfums-de-marly-sedley": {
    house: "Parfums de Marly", name: "Sedley", badge: "EDP",
    prices: NICHE_PRICES, initialStockMl: 0
  },
  "parfums-de-marly-greenley": {
    house: "Parfums de Marly", name: "Greenley", badge: "EDP",
    prices: NICHE_PRICES, initialStockMl: 0
  },
  "xerjoff-erba-pura": {
    house: "Xerjoff", name: "Erba Pura", badge: "EDP",
    prices: NICHE_PRICES, initialStockMl: 0
  },
  "xerjoff-torino-21": {
    house: "Xerjoff", name: "Torino 21", badge: "EDP",
    prices: NICHE_PRICES, initialStockMl: 0
  },
  "xerjoff-torino-24": {
    house: "Xerjoff", name: "Torino 24", badge: "EDP",
    prices: NICHE_PRICES, initialStockMl: 0
  },
  "xerjoff-naxos": {
    house: "Xerjoff", name: "Naxos", badge: "EDP",
    prices: NICHE_PRICES, initialStockMl: 0
  },
  "mancera-amore-caffe": {
    house: "Mancera", name: "Amore Caffè", badge: "EDP",
    prices: CEDRAT_BOISE_PRICES, initialStockMl: 120
  },
  "mancera-french-riviera": {
    house: "Mancera", name: "French Riviera", badge: "EDP",
    prices: CEDRAT_BOISE_PRICES, initialStockMl: 0
  },
  "mancera-instant-crush": {
    house: "Mancera", name: "Instant Crush", badge: "EDP",
    prices: CEDRAT_BOISE_PRICES, initialStockMl: 0
  },
  "mancera-red-tobacco": {
    house: "Mancera", name: "Red Tobacco", badge: "EDP",
    prices: CEDRAT_BOISE_PRICES, initialStockMl: 0
  },
  "armani-acqua-di-gio-profondo-parfum": {
    house: "Giorgio Armani", name: "Acqua di Giò Profondo Parfum", badge: "Parfum",
    prices: CEDRAT_BOISE_PRICES, initialStockMl: 0
  },
  "armani-stronger-with-you-intensely": {
    house: "Giorgio Armani", name: "Stronger With You Intensely", badge: "EDP Intense",
    prices: CEDRAT_BOISE_PRICES, initialStockMl: 0
  },
  "armani-stronger-with-you-powerfully": {
    house: "Giorgio Armani", name: "Stronger With You Powerfully", badge: "EDP",
    prices: CEDRAT_BOISE_PRICES, initialStockMl: 0
  }
};

function getProduct(perfumeId) {
  const shop = require('../services/shop');
  if (Object.hasOwn(CATALOG, perfumeId)) return shop.enrich(perfumeId, CATALOG[perfumeId]);
  return shop.packs(CATALOG).find(p => p.id === perfumeId) || null;
}

function getPrice(perfumeId, ml) {
  const product = getProduct(perfumeId);
  if (!product) return null;
  return Object.prototype.hasOwnProperty.call(product.prices, ml) ? product.prices[ml] : null;
}

/** Copia pública del catálogo (id → house, name, badge, prices) para el navegador. */
function listCatalog() {
  const out = {};
  for (const [id, product] of Object.entries(CATALOG)) {
    out[id] = require('../services/shop').enrich(id, product);
  }
  return out;
}

module.exports = { CATALOG, getProduct, getPrice, listCatalog };
