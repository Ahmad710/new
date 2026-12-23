const fs = require('fs');
const path = require('path');
const { getOrderSession } = require('./orderState');

const CATALOG_PATH = path.join(__dirname, '..', 'data', 'catalog.json');
const MAX_RECOMMENDATIONS = 2;

const COMPLEMENTARY_CATEGORIES = {
  Apparel: ['Accessories', 'Drinkware & Breakroom'],
  Accessories: ['Apparel', 'Office & Workspace'],
  'Office & Workspace': ['Drinkware & Breakroom', 'Accessories'],
  'Drinkware & Breakroom': ['Office & Workspace', 'Apparel'],
};

function getRecommendations(input, sessionId) {
  const { declinedProductIds } = input || {};
  const { orderState } = getOrderSession(sessionId);

  if (!Array.isArray(orderState.declinedRecommendations)) {
    orderState.declinedRecommendations = [];
  }

  if (Array.isArray(declinedProductIds)) {
    for (const id of declinedProductIds) {
      if (
        typeof id === 'string' &&
        id.trim().length > 0 &&
        !orderState.declinedRecommendations.includes(id.trim())
      ) {
        orderState.declinedRecommendations.push(id.trim());
      }
    }
  }

  const catalog = JSON.parse(fs.readFileSync(CATALOG_PATH, 'utf8'));
  const products = catalog.products || [];

  const cartIds = new Set(orderState.items.map((item) => item.productId));
  const declinedIds = new Set(orderState.declinedRecommendations);

  const cartCategories = new Set(
    orderState.items
      .map((item) => {
        const match = products.find((p) => p.id === item.productId);
        return match ? match.category : null;
      })
      .filter(Boolean)
  );

  const complementary = new Set();
  for (const cat of cartCategories) {
    for (const target of COMPLEMENTARY_CATEGORIES[cat] || []) {
      complementary.add(target);
    }
  }

  const candidates = products.filter(
    (p) =>
      p.availability &&
      p.availability.inStock === true &&
      !cartIds.has(p.id) &&
      !declinedIds.has(p.id)
  );

  const scored = candidates.map((product) => {
    let score = 0;
    if (complementary.has(product.category)) {
      score += 2;
    } else if (cartCategories.has(product.category)) {
      score += 1;
    }
    return { product, score };
  });

  scored.sort((a, b) => b.score - a.score);

  const recommendations = scored
    .slice(0, MAX_RECOMMENDATIONS)
    .map(({ product }) => ({
      id: product.id,
      name: product.name,
      category: product.category,
      price: product.price,
      description: product.description,
      options: product.options,
    }));

  return {
    currency: catalog.currency || 'USD',
    recommendations,
    declinedProductIds: orderState.declinedRecommendations,
  };
}

module.exports = { getRecommendations };
