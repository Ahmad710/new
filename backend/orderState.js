const crypto = require('crypto');

const orderSessions = new Map();

function createEmptyOrderState() {
  return {
    items: [], // Each item: { productId, name, price, quantity, options }
    orderType: null,
    pickupTime: null,
    customer: {
      name: null,
      email: null,
      phone: null,
      address: null,
      apartmentUnit: null,
      deliveryInstructions: null,
    },
    discount: {
      promotionId: null,
      name: null,
      amount: 0,
    },
    subtotal: 0,
    tax: 0,
    deliveryFee: 0,
    total: 0,
    addressConfirmed: false,
    summaryPresented: false,
    confirmed: false,
    status: 'draft',
    declinedRecommendations: [],
  };
}

function getOrderSession(sessionId) {
  const id =
    typeof sessionId === 'string' && sessionId.trim().length > 0
      ? sessionId.trim()
      : crypto.randomUUID();

  if (!orderSessions.has(id)) {
    orderSessions.set(id, createEmptyOrderState());
  }

  return { sessionId: id, orderState: orderSessions.get(id) };
}

function updateOrderSession(sessionId, updates) {
  const { sessionId: id, orderState } = getOrderSession(sessionId);
  if (updates && typeof updates === 'object') {
    Object.assign(orderState, updates);
  }
  return { sessionId: id, orderState };
}

function resetOrderSession(sessionId) {
  if (typeof sessionId === 'string' && orderSessions.has(sessionId)) {
    orderSessions.set(sessionId, createEmptyOrderState());
  }
}

module.exports = {
  createEmptyOrderState,
  getOrderSession,
  updateOrderSession,
  resetOrderSession,
};
