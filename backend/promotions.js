const fs = require('fs');
const path = require('path');
const { getOrderSession } = require('./orderState');
const {
  loadCatalogMap,
  evaluatePromotionRule,
  calculateOrderTotals,
} = require('./pricing');

const PROMOTIONS_PATH = path.join(__dirname, '..', 'data', 'promotions.json');

function loadPromotions() {
  const raw = fs.readFileSync(PROMOTIONS_PATH, 'utf8');
  return JSON.parse(raw).promotions || [];
}

function applyDiscountToOrder(orderState, promo, discountAmount) {
  orderState.discount = {
    promotionId: promo.id,
    name: promo.name,
    amount: discountAmount,
  };
  orderState.summaryPresented = false;
  calculateOrderTotals(orderState);
}

function applyPromotion(input, sessionId) {
  const { promotionId, apply } = input || {};
  const { orderState } = getOrderSession(sessionId);

  if (orderState.confirmed || orderState.status !== 'draft') {
    throw new Error('Cannot apply promotions to a finalized order.');
  }

  const allPromotions = loadPromotions();
  const { map: catalogMap } = loadCatalogMap();

  if (typeof promotionId === 'string' && promotionId.trim().length > 0) {
    const requestedId = promotionId.trim();
    const promo = allPromotions.find((p) => p.id === requestedId);

    if (!promo) {
      throw new Error(
        `Unrecognized promotion "${requestedId}". Only active promotions from our catalog offers are accepted.`
      );
    }
    if (promo.active !== true) {
      throw new Error(`Promotion "${promo.name}" is not currently active.`);
    }

    const evaluation = evaluatePromotionRule(
      promo,
      orderState.items,
      catalogMap
    );
    if (!evaluation.eligible) {
      return {
        applied: false,
        eligible: false,
        promotion: { id: promo.id, name: promo.name, rule: promo.rule },
        reason: evaluation.reason,
      };
    }

    applyDiscountToOrder(orderState, promo, evaluation.discountAmount);
    return {
      applied: true,
      eligible: true,
      promotion: { id: promo.id, name: promo.name, rule: promo.rule },
      discountAmount: evaluation.discountAmount,
      orderState,
    };
  }

  const activePromotions = allPromotions.filter((p) => p.active === true);
  const eligiblePromotions = [];
  const otherActivePromotions = [];

  for (const promo of activePromotions) {
    const evaluation = evaluatePromotionRule(
      promo,
      orderState.items,
      catalogMap
    );
    if (evaluation.eligible) {
      eligiblePromotions.push({
        id: promo.id,
        name: promo.name,
        rule: promo.rule,
        discountAmount: evaluation.discountAmount,
        _raw: promo,
      });
    } else {
      otherActivePromotions.push({
        id: promo.id,
        name: promo.name,
        rule: promo.rule,
        reason: evaluation.reason,
      });
    }
  }

  eligiblePromotions.sort((a, b) => b.discountAmount - a.discountAmount);

  let appliedPromotion = null;
  if (apply === true && eligiblePromotions.length > 0) {
    const best = eligiblePromotions[0];
    applyDiscountToOrder(orderState, best._raw, best.discountAmount);
    appliedPromotion = {
      id: best.id,
      name: best.name,
      rule: best.rule,
      discountAmount: best.discountAmount,
    };
  }

  return {
    applied: Boolean(appliedPromotion),
    appliedPromotion,
    eligiblePromotions: eligiblePromotions.map(({ _raw, ...rest }) => rest),
    otherActivePromotions,
    orderState,
  };
}

module.exports = { applyPromotion };
