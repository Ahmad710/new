const fs = require('fs');
const path = require('path');

const ORDERS_PATH = path.join(__dirname, '..', 'data', 'orders.json');
const ORDER_STATUSES = ['NEW', 'PREPARING', 'READY', 'COMPLETED'];

function readOrders() {
  if (!fs.existsSync(ORDERS_PATH)) {
    return [];
  }
  const raw = fs.readFileSync(ORDERS_PATH, 'utf8').trim();
  if (!raw) {
    return [];
  }
  const parsed = JSON.parse(raw);
  return Array.isArray(parsed) ? parsed : [];
}

function writeOrders(orders) {
  fs.writeFileSync(ORDERS_PATH, `${JSON.stringify(orders, null, 2)}\n`, 'utf8');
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

module.exports = { ORDER_STATUSES, listOrders, updateOrderStatus };
