const MAX_LINES = 20;
const MAX_QTY = 10;

function validItem(item) {
  return !!item && typeof item.perfumeId === "string" && /^[a-z0-9-]{1,100}$/.test(item.perfumeId) &&
    [3, 5, 10].includes(item.ml) && Number.isInteger(item.qty) && item.qty >= 1 && item.qty <= MAX_QTY;
}

module.exports = { MAX_LINES, MAX_QTY, validItem };
