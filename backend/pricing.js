const fs = require('fs');
const path = require('path');

const CATALOG_PATH = path.join(__dirname, '..', 'data', 'catalog.json');
const PROMOTIONS_PATH = path.join(__dirname, '..', 'data', 'promotions.json');

const TAX_RATE = Number(process.env.TAX_RATE ?? 0.08);
const DELIVERY_FEE = Number(process.env.DELIVERY_FEE ?? 5.0);

function roundCurrency(value) {
  return Number(value.toFixed(2));
}

function loadCatalogMap() {
  const raw = fs.readFileSync(CATALOG_PATH, 'utf8');
  const catalog = JSON.parse(raw);
  const map = new Map();
  for (const product of catalog.products || []) {
    map.set(product.id, product);
  }
  return { currency: catalog.currency || 'USD', map };
}

function evaluatePromotionRule(promo, items, catalogMap) {
  const subtotal = items.reduce((sum, item) => {
    const product = catalogMap.get(item.productId);
    const unitPrice = product ? product.price : 0;
    return sum + unitPrice * item.quantity;
  }, 0);

  const categories =
    promo.eligibility && Array.isArray(promo.eligibility.categories)
      ? promo.eligibility.categories
      : [];

  const matchingItems =
    categories.length > 0
      ? items.filter((item) => {
          const product = catalogMap.get(item.productId);
          return product && categories.includes(product.category);
        })
      : items;

  const matchingQuantity = matchingItems.reduce(
    (sum, item) => sum + item.quantity,
    0
  );
  const matchingSubtotal = matchingItems.reduce((sum, item) => {
    const product = catalogMap.get(item.productId);
    const unitPrice = product ? product.price : 0;
    return sum + unitPrice * item.quantity;
  }, 0);

  const minQty = promo.eligibility ? promo.eligibility.minQuantity : null;
  if (typeof minQty === 'number' && matchingQuantity < minQty) {
    return {
      eligible: false,
      discountAmount: 0,
      reason: `Requires at least ${minQty} eligible item(s); currently have ${matchingQuantity}.`,
    };
  }

  const minSub = promo.eligibility ? promo.eligibility.minSubtotal : null;
  if (typeof minSub === 'number' && subtotal < minSub) {
    return {
      eligible: false,
      discountAmount: 0,
      reason: `Requires a subtotal of at least $${minSub.toFixed(2)}; current subtotal is $${subtotal.toFixed(2)}.`,
    };
  }

  let discountAmount = 0;
  if (promo.discountType === 'percentage') {
    discountAmount = roundCurrency(
      (matchingSubtotal * promo.discountValue) / 100
    );
  } else if (promo.discountType === 'fixed_amount') {
    discountAmount = roundCurrency(Math.min(subtotal, promo.discountValue));
  }

  return { eligible: true, discountAmount, reason: null };
}

function calculateOrderTotals(orderState) {
  const { currency, map: catalogMap } = loadCatalogMap();

  let subtotal = 0;
  for (const item of orderState.items) {
    const product = catalogMap.get(item.productId);
    if (!product) {
      throw new Error(`Product "${item.productId}" was not found in catalog.`);
    }
    item.price = product.price;
    item.name = product.name;
    subtotal += product.price * item.quantity;
  }
  subtotal = roundCurrency(subtotal);

  let discountAmount = 0;
  const activePromoId =
    orderState.discount && orderState.discount.promotionId
      ? orderState.discount.promotionId
      : null;

  if (activePromoId) {
    const promotions =
      JSON.parse(fs.readFileSync(PROMOTIONS_PATH, 'utf8')).promotions || [];
    const promo = promotions.find(
      (p) => p.id === activePromoId && p.active === true
    );
    if (promo) {
      const evalResult = evaluatePromotionRule(
        promo,
        orderState.items,
        catalogMap
      );
      if (evalResult.eligible) {
        discountAmount = evalResult.discountAmount;
        orderState.discount = {
          promotionId: promo.id,
          name: promo.name,
          amount: discountAmount,
        };
      } else {
        orderState.discount = { promotionId: null, name: null, amount: 0 };
      }
    } else {
      orderState.discount = { promotionId: null, name: null, amount: 0 };
    }
  } else {
    orderState.discount = { promotionId: null, name: null, amount: 0 };
  }

  const discountedSubtotal = Math.max(
    0,
    roundCurrency(subtotal - discountAmount)
  );
  const tax = roundCurrency(discountedSubtotal * TAX_RATE);
  const deliveryFee =
    orderState.orderType === 'delivery' && orderState.items.length > 0
      ? roundCurrency(DELIVERY_FEE)
      : 0;
  const total = roundCurrency(discountedSubtotal + tax + deliveryFee);

  orderState.subtotal = subtotal;
  orderState.tax = tax;
  orderState.deliveryFee = deliveryFee;
  orderState.total = total;

  return {
    currency,
    subtotal,
    discount: orderState.discount,
    taxRate: TAX_RATE,
    tax,
    deliveryFee,
    total,
  };
}

module.exports = {
  TAX_RATE,
  DELIVERY_FEE,
  loadCatalogMap,
  evaluatePromotionRule,
  calculateOrderTotals,
};
