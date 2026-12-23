const { getOrderSession } = require('./orderState');
const { calculateOrderTotals, roundCurrency } = require('./pricing');
const { applyPromotion } = require('./promotions');

function buildFulfillmentSummary(orderState) {
  if (orderState.orderType === 'delivery') {
    return {
      orderType: 'delivery',
      customerName: orderState.customer.name,
      phone: orderState.customer.phone,
      address: orderState.customer.address,
      apartmentUnit: orderState.customer.apartmentUnit,
      deliveryInstructions: orderState.customer.deliveryInstructions,
      addressConfirmed: orderState.addressConfirmed,
    };
  }

  return {
    orderType: orderState.orderType,
    customerName: orderState.customer.name,
    pickupTime: orderState.pickupTime,
  };
}

function getMissingRequiredFields(orderState) {
  const missing = [];
  if (orderState.items.length === 0) {
    missing.push('items');
  }
  if (!orderState.orderType) {
    missing.push('orderType');
  }
  if (!orderState.customer.name) {
    missing.push('customerName');
  }
  if (orderState.orderType === 'delivery') {
    if (!orderState.customer.phone) {
      missing.push('phone');
    }
    if (!orderState.customer.address) {
      missing.push('address');
    } else if (!orderState.addressConfirmed) {
      missing.push('addressConfirmed');
    }
  }
  return missing;
}

function generateOrderSummary(sessionId) {
  const { orderState } = getOrderSession(sessionId);
  const totals = calculateOrderTotals(orderState);
  const promoCheck = applyPromotion({ apply: false }, sessionId);

  const items = orderState.items.map((item) => ({
    productId: item.productId,
    name: item.name,
    quantity: item.quantity,
    unitPrice: item.price,
    lineTotal: Number((item.price * item.quantity).toFixed(2)),
    customizations: item.options || {},
  }));

  const missingRequired = getMissingRequiredFields(orderState);
  if (missingRequired.length === 0) {
    orderState.summaryPresented = true;
  }

  return {
    readyForCheckout: missingRequired.length === 0,
    missingRequired,
    items,
    fulfillment: buildFulfillmentSummary(orderState),
    promotions: {
      applied:
        orderState.discount && orderState.discount.promotionId
          ? orderState.discount
          : null,
      eligible: promoCheck.eligiblePromotions || [],
    },
    totals: {
      currency: totals.currency,
      subtotal: totals.subtotal,
      discountAmount: totals.discount.amount,
      taxRate: totals.taxRate,
      tax: totals.tax,
      deliveryFee: totals.deliveryFee,
      total: totals.total,
    },
    status: orderState.status,
    confirmed: orderState.confirmed,
  };
}

module.exports = { generateOrderSummary };
