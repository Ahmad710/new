const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { getOrderSession } = require('./orderState');
const { calculateOrderTotals } = require('./pricing');
const { generateOrderSummary } = require('./orderSummary');

const ORDERS_PATH = path.join(__dirname, '..', 'data', 'orders.json');

const AMBIGUOUS_PATTERN =
  /\b(maybe|perhaps|possibly|probably|not sure|unsure|i think|i guess|wait|hold on|hang on|later|change|edit|modify|question)\b|\?/i;

const EXPLICIT_AFFIRMATIVE_PATTERN =
  /^\s*(yes|yeah|yep|yup|confirm|confirmed|i confirm|please confirm|place order|place the order|place my order|submit|finalize|go ahead|looks good|approve|approved|do it)\b/i;

function isExplicitConfirmation(text) {
  if (typeof text !== 'string') {
    return false;
  }
  const trimmed = text.trim();
  if (trimmed.length === 0 || AMBIGUOUS_PATTERN.test(trimmed)) {
    return false;
  }
  return EXPLICIT_AFFIRMATIVE_PATTERN.test(trimmed);
}

function saveOrderToDevFile(orderRecord) {
  if (!orderRecord || orderRecord.confirmed !== true || orderRecord.status !== 'NEW') {
    throw new Error('Refusing to save an unconfirmed or draft order.');
  }

  let orders = [];
  if (fs.existsSync(ORDERS_PATH)) {
    const raw = fs.readFileSync(ORDERS_PATH, 'utf8').trim();
    if (raw.length > 0) {
      orders = JSON.parse(raw);
    }
  }
  if (!Array.isArray(orders)) {
    orders = [];
  }
  orders.push(orderRecord);
  fs.writeFileSync(ORDERS_PATH, `${JSON.stringify(orders, null, 2)}\n`, 'utf8');
}

function finalizeOrder(input, sessionId) {
  const { customerConfirmed, customerConfirmationText } = input || {};
  const { sessionId: activeSessionId, orderState } = getOrderSession(sessionId);

  if (orderState.confirmed || orderState.status !== 'draft') {
    throw new Error('This order has already been finalized.');
  }

  if (orderState.summaryPresented !== true) {
    throw new Error(
      'Confirmation gate: generateOrderSummary must be presented to the customer before finalizing.'
    );
  }

  if (
    customerConfirmed !== true ||
    !isExplicitConfirmation(customerConfirmationText)
  ) {
    throw new Error(
      'Confirmation gate: explicit, unambiguous customer confirmation is required after reviewing the final summary.'
    );
  }

  const summary = generateOrderSummary(activeSessionId);
  if (!summary.readyForCheckout) {
    throw new Error(
      `Cannot finalize order; missing required fields: ${summary.missingRequired.join(', ')}.`
    );
  }

  calculateOrderTotals(orderState);
  orderState.confirmed = true;
  orderState.status = 'confirmed';

  const orderRecord = {
    orderId: crypto.randomUUID(),
    sessionId: activeSessionId,
    timestamp: new Date().toISOString(),
    confirmed: true,
    status: 'NEW',
    items: summary.items,
    fulfillment: summary.fulfillment,
    promotions: summary.promotions,
    totals: summary.totals,
  };

  saveOrderToDevFile(orderRecord);

  return {
    finalized: true,
    orderId: orderRecord.orderId,
    order: orderRecord,
  };
}

module.exports = { isExplicitConfirmation, finalizeOrder };
