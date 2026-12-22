const db = require('../db');
const { CATALOG } = require('../data/catalog');

const seed = db.prepare('INSERT OR IGNORE INTO inventory.perfumes (id, ml) VALUES (?, ?)');
const recordAdjustment = db.prepare('INSERT OR IGNORE INTO inventory.stock_adjustments (id) VALUES (?)');
const setStock = db.prepare('UPDATE inventory.perfumes SET ml = ? WHERE id = ?');
db.transaction(() => {
  for (const [id, product] of Object.entries(CATALOG)) seed.run(id, product.initialStockMl ?? 100);

  // Registra el ajuste junto con sus cambios para respetar las ventas y reposiciones posteriores.
  if (recordAdjustment.run('stock-mancera-amore-caffe-120-cedrat-boise-100').changes) {
    setStock.run(120, 'mancera-amore-caffe');
    setStock.run(100, 'mancera-cedrat-boise');
  }
}).immediate();

const balance = db.prepare('SELECT ml FROM inventory.perfumes WHERE id = ?');
const debit = db.prepare('UPDATE inventory.perfumes SET ml = ml - ? WHERE id = ? AND ml >= ?');
const record = db.prepare('INSERT INTO inventory.allocations (buy_order, perfume_id, ml) VALUES (?, ?, ?)');
const allocations = db.prepare('SELECT perfume_id, ml FROM inventory.allocations WHERE buy_order = ?');
const credit = db.prepare('UPDATE inventory.perfumes SET ml = ml + ? WHERE id = ?');
const clear = db.prepare('DELETE FROM inventory.allocations WHERE buy_order = ?');
const restock = db.prepare('UPDATE inventory.perfumes SET ml = ml + ? WHERE id = ? AND ml <= ?');

function addStock(id, ml) {
  return restock.run(ml, id, Number.MAX_SAFE_INTEGER - ml).changes === 1;
}

function availableMl(id) {
  return balance.get(id)?.ml ?? 0;
}

function insufficient(id) {
  const error = new Error('Stock insuficiente para ' + CATALOG[id].name + '. Revisa los tamaños y cantidades.');
  error.code = 'INSUFFICIENT_STOCK';
  return error;
}

// Called inside the order transaction, after combining all sizes and pack components.
function reserve(buyOrder, amounts) {
  for (const [id, ml] of amounts) {
    if (!debit.run(ml, id, ml).changes) throw insufficient(id);
    record.run(buyOrder, id, ml);
  }
}

function release(buyOrder) {
  for (const row of allocations.all(buyOrder)) credit.run(row.ml, row.perfume_id);
  clear.run(buyOrder);
}

module.exports = { availableMl, addStock, insufficient, reserve, release };
