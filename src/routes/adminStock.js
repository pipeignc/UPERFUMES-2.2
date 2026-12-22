const express = require('express');
const path = require('node:path');
const { CATALOG } = require('../data/catalog');
const inventory = require('../services/inventory');

const router = express.Router();
const threshold = Number(process.env.LOW_STOCK_THRESHOLD_ML || '20');
if (!Number.isSafeInteger(threshold) || threshold < 1) {
  throw new Error('LOW_STOCK_THRESHOLD_ML debe ser un entero positivo.');
}

const { securityHeaders, noStore } = require('../middleware/security');
const rateLimit = require('express-rate-limit');
router.use(securityHeaders({ admin: true }), noStore);
router.use(rateLimit({
  windowMs: 15 * 60 * 1000, limit: 20, skipSuccessfulRequests: true,
  standardHeaders: true, legacyHeaders: false,
  requestWasSuccessful: (req, res) => res.statusCode !== 401
}));
router.use(require('../middleware/adminAuth'));
for (const asset of ['admin-stock.js', 'admin-stock.css']) {
  router.get('/' + asset, (req, res) => res.sendFile(path.join(__dirname, '../views', asset)));
}
router.get('/admin-stock', (req, res) => {
  res.sendFile(path.join(__dirname, '../views/admin-stock.html'));
});
router.get('/api/admin-stock', (req, res) => {
  const products = Object.entries(CATALOG).map(([id, product]) => {
    const stockMl = inventory.availableMl(id);
    return { id, house: product.house, name: product.name, badge: product.badge, stockMl,
      status: stockMl < Math.min(...Object.keys(product.prices).map(Number)) ? 'agotado' : stockMl <= threshold ? 'bajo' : 'disponible' };
  }).sort((a, b) => a.stockMl - b.stockMl || a.name.localeCompare(b.name));
  res.json({ thresholdMl: threshold, products });
});

router.post('/api/admin-stock', express.json({ limit: '2kb' }), (req, res) => {
  // El navegador del panel es el único origen autorizado para reponer.
  if (req.get('origin') !== `http://${req.get('host')}`) return res.sendStatus(403);
  if (!req.is('application/json')) return res.sendStatus(415);
  const { id, ml } = req.body || {};
  if (typeof id !== 'string' || !Object.hasOwn(CATALOG, id) || !Number.isSafeInteger(ml) || ml <= 0) {
    return res.status(400).json({ error: 'Selecciona un perfume e indica una cantidad entera positiva en ml.' });
  }
  if (!inventory.addStock(id, ml)) return res.status(400).json({ error: 'El saldo supera el máximo permitido.' });
  res.json({ stockMl: inventory.availableMl(id) });
});

router.use(require('../middleware/errorHandler'));
module.exports = router;
