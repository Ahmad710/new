/*
 * NOTE: File-based order storage (data/orders.json) is for local development and
 * demo purposes only. Vercel serverless functions use an ephemeral filesystem and
 * do not guarantee persistent file writes in production—replace with a managed
 * database or external store before deploying to production.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');

const ORDERS_PATH = path.join(__dirname, '..', 'data', 'orders.json');
const TMP_ORDERS_PATH = path.join(os.tmpdir(), 'bizagent-orders.json');
const ORDER_STATUSES = ['NEW', 'PREPARING', 'READY', 'COMPLETED'];

function resolveReadPath() {
  if (fs.existsSync(TMP_ORDERS_PATH)) {
    return TMP_ORDERS_PATH;
  }
  return ORDERS_PATH;
}

function readOrders() {
  const targetPath = resolveReadPath();
  if (!fs.existsSync(targetPath)) {
    return [];
  }
  const raw = fs.readFileSync(targetPath, 'utf8').trim();
  if (!raw) {
    return [];
  }
  const parsed = JSON.parse(raw);
  return Array.isArray(parsed) ? parsed : [];
}

function writeOrders(orders) {
  const payload = `${JSON.stringify(orders, null, 2)}\n`;
  try {
    fs.writeFileSync(ORDERS_PATH, payload, 'utf8');
  } catch (err) {
    if (err.code === 'EROFS' || err.code === 'EACCES' || err.code === 'EPERM') {
      fs.writeFileSync(TMP_ORDERS_PATH, payload, 'utf8');
      return;
    }
    throw err;
  }
}

function listOrders() {
  const orders = readOrders();
  return [...orders].sort((a, b) => {
    const timeA = Date.parse(a.timestamp || '') || 0;
    const timeB = Date.parse(b.timestamp || '') || 0;
    return timeB - timeA;
  });
}

function updateOrderStatus(orderId, nextStatus) {
  if (!ORDER_STATUSES.includes(nextStatus)) {
    const err = new Error(
      `Invalid status "${nextStatus}". Allowed: ${ORDER_STATUSES.join(', ')}.`
    );
    err.statusCode = 400;
    throw err;
  }

  const orders = readOrders();
  const order = orders.find((entry) => entry.orderId === orderId);
  if (!order) {
    const err = new Error(`Order "${orderId}" not found.`);
    err.statusCode = 404;
    throw err;
  }

  const currentIdx = ORDER_STATUSES.indexOf(order.status);
  const nextIdx = ORDER_STATUSES.indexOf(nextStatus);
  if (currentIdx === -1 || nextIdx !== currentIdx + 1) {
    const err = new Error(
      `Invalid status transition from "${order.status}" to "${nextStatus}".`
    );
    err.statusCode = 400;
    throw err;
  }

  order.status = nextStatus;
  order.updatedAt = new Date().toISOString();
  writeOrders(orders);

  return order;
}

module.exports = {
  ORDER_STATUSES,
  readOrders,
  writeOrders,
  listOrders,
  updateOrderStatus,
};
