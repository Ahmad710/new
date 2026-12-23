require('dotenv').config();

const fs = require('fs');
const path = require('path');
const express = require('express');
const Anthropic = require('@anthropic-ai/sdk');
const { getOrderSession } = require('./backend/orderState');
const { getRecommendations } = require('./backend/recommendations');
const { applyPromotion } = require('./backend/promotions');
const { calculateOrderTotals } = require('./backend/pricing');
const { generateOrderSummary } = require('./backend/orderSummary');
const { finalizeOrder } = require('./backend/checkout');
const { listOrders, updateOrderStatus } = require('./backend/orders');

const app = express();
const PORT = process.env.PORT || 3000;

const CLAUDE_MODEL = process.env.CLAUDE_MODEL || 'claude-sonnet-5-6';
const MAX_TOKENS = 1024;
const MAX_MESSAGE_LENGTH = 2000;
const MAX_HISTORY_MESSAGES = 20;
const MAX_TOOL_ROUNDS = 5;

const CATALOG_PATH = path.join(__dirname, 'data', 'catalog.json');

const baseSystemPrompt = fs.readFileSync(
  path.join(__dirname, 'prompts', 'system-prompt.md'),
  'utf8'
);

const businessInfo = {
  name: 'BizAgent',
  showroom: 'BizAgent Showroom',
  address: '123 Business Street, Your City, Country',
  phone: '+1 (555) 123-4567',
  email: 'hello@bizagent.example',
  hours: {
    'Monday - Friday': '9:00 AM - 6:00 PM',
    Saturday: '10:00 AM - 4:00 PM',
    Sunday: 'Closed',
  },
};

const systemPrompt = `${baseSystemPrompt}\n\n## Business & Hours\n${JSON.stringify(
  businessInfo
)}`;

const tools = [
  {
    name: 'getCatalog',
    description:
      'Read the product catalog and return all items currently marked available.',
    input_schema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'addItem',
    description:
      'Add an available catalog item to the current order after confirming all required size and option choices with the customer.',
    input_schema: {
      type: 'object',
      properties: {
        productId: {
          type: 'string',
          description: 'The catalog product ID to add.',
        },
        quantity: {
          type: 'integer',
          minimum: 1,
          description: 'Quantity to add (defaults to 1).',
        },
        size: {
          type: 'string',
          description: 'Selected size, if applicable.',
        },
        options: {
          type: 'object',
          description:
            'Key-value map of selected options (e.g., color, size, inkColor).',
          additionalProperties: { type: 'string' },
        },
      },
      required: ['productId'],
    },
  },
  {
    name: 'modifyItem',
    description:
      'Adjust the quantity, size, or options of an existing item in the current order, validated against the catalog.',
    input_schema: {
      type: 'object',
      properties: {
        productId: {
          type: 'string',
          description: 'The catalog product ID of the existing order item.',
        },
        quantity: {
          type: 'integer',
          minimum: 1,
          description: 'New quantity for the item (must be at least 1).',
        },
        size: {
          type: 'string',
          description: 'New size for the item, if applicable.',
        },
        options: {
          type: 'object',
          description:
            'Key-value map of options to update (e.g., color, size, inkColor).',
          additionalProperties: { type: 'string' },
        },
      },
      required: ['productId'],
    },
  },
  {
    name: 'removeItem',
    description:
      'Remove an item from the current order, or reduce its quantity if a smaller quantity is specified.',
    input_schema: {
      type: 'object',
      properties: {
        productId: {
          type: 'string',
          description: 'The catalog product ID of the order item to remove.',
        },
        quantity: {
          type: 'integer',
          minimum: 1,
          description:
            'Quantity to remove. Omit (or pass >= current quantity) to remove the item completely.',
        },
      },
      required: ['productId'],
    },
  },
  {
    name: 'viewCart',
    description:
      'Return a concise, itemized summary of the current order, items, quantities, and customizations.',
    input_schema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'getRecommendations',
    description:
      'Suggest 1 to 2 relevant, in-stock catalog items based on the current order, excluding already-ordered and declined items. Pass declinedProductIds if the customer declined a previous suggestion.',
    input_schema: {
      type: 'object',
      properties: {
        declinedProductIds: {
          type: 'array',
          items: { type: 'string' },
          description:
            'Optional product IDs the customer declined so they are never suggested again in this session.',
        },
      },
    },
  },
  {
    name: 'applyPromotion',
    description:
      'Check or apply active promotions from promotions.json when eligibility rules are satisfied. Rejects inactive or unrecognized promotion IDs.',
    input_schema: {
      type: 'object',
      properties: {
        promotionId: {
          type: 'string',
          description:
            'Optional promotion ID to validate and apply. Omit to list eligible and active promotions.',
        },
        apply: {
          type: 'boolean',
          description:
            'When true and promotionId is omitted, automatically applies the best eligible active promotion.',
        },
      },
    },
  },
  {
    name: 'setOrderDetails',
    description:
      'Set fulfillment type (pickup or delivery) and customer/delivery details on the current order state, returning only fields still missing before checkout.',
    input_schema: {
      type: 'object',
      properties: {
        orderType: {
          type: 'string',
          enum: ['pickup', 'delivery'],
          description: 'Order fulfillment type: pickup or delivery.',
        },
        customerName: {
          type: 'string',
          description: 'Customer full name for the order.',
        },
        pickupTime: {
          type: 'string',
          description: 'Optional preferred pickup time (for pickup orders).',
        },
        phone: {
          type: 'string',
          description: 'Customer phone number (required for delivery orders).',
        },
        address: {
          type: 'string',
          description:
            'Full street delivery address (required for delivery orders).',
        },
        apartmentUnit: {
          type: 'string',
          description:
            'Apartment, suite, or unit number if applicable (or "N/A").',
        },
        deliveryInstructions: {
          type: 'string',
          description:
            'Delivery instructions (e.g., gate code, leave at reception, or "None").',
        },
        addressConfirmed: {
          type: 'boolean',
          description:
            'Set to true only after repeating the full delivery address back to the customer and receiving their explicit confirmation.',
        },
      },
    },
  },
  {
    name: 'calculateOrderTotal',
    description:
      'Deterministically calculate subtotal, valid active promotion discount, tax, delivery fee, and final total from real catalog prices.',
    input_schema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'generateOrderSummary',
    description:
      'Generate a complete structured pre-checkout order summary showing items, quantities, customizations, fulfillment details, valid promotions, and totals.',
    input_schema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'finalizeOrder',
    description:
      'Finalize and save the order ONLY after generateOrderSummary has been presented and the customer gives explicit, unambiguous confirmation. Ambiguous replies must never be passed as confirmation.',
    input_schema: {
      type: 'object',
      properties: {
        customerConfirmed: {
          type: 'boolean',
          description:
            'Must be true only if the customer explicitly confirmed after reviewing the final order summary.',
        },
        customerConfirmationText: {
          type: 'string',
          description:
            'Exact verbatim confirmation phrase from the customer (e.g., "Yes, place my order").',
        },
      },
      required: ['customerConfirmed', 'customerConfirmationText'],
    },
  },
];

function getCatalog() {
  const raw = fs.readFileSync(CATALOG_PATH, 'utf8');
  const catalog = JSON.parse(raw);
  const availableProducts = (catalog.products || []).filter(
    (item) => item.availability && item.availability.inStock === true
  );
  return {
    currency: catalog.currency || 'USD',
    products: availableProducts,
  };
}

function validateCatalogOptions(product, updates) {
  const catalogOptions = product.options || {};
  const validated = {};

  for (const [rawKey, value] of Object.entries(updates)) {
    if (value === undefined || value === null) {
      continue;
    }
    const allowedValues =
      catalogOptions[rawKey] || catalogOptions[`${rawKey}s`];

    if (!Array.isArray(allowedValues)) {
      throw new Error(
        `Option "${rawKey}" is not valid for ${product.name}. Valid option keys: ${Object.keys(catalogOptions).join(', ')}.`
      );
    }

    if (!allowedValues.includes(value)) {
      throw new Error(
        `Invalid ${rawKey} "${value}" for ${product.name}. Valid choices: ${allowedValues.join(', ')}.`
      );
    }

    const normalizedKey = rawKey.endsWith('s') ? rawKey.slice(0, -1) : rawKey;
    validated[normalizedKey] = value;
  }

  return validated;
}

function recalculateOrderTotal(orderState) {
  orderState.summaryPresented = false;
  calculateOrderTotals(orderState);
}

function addItem(input, sessionId) {
  const { productId, quantity = 1, size, options } = input || {};
  if (typeof productId !== 'string' || productId.trim().length === 0) {
    throw new Error('productId is required.');
  }

  const { orderState } = getOrderSession(sessionId);
  if (orderState.confirmed || orderState.status !== 'draft') {
    throw new Error('Cannot add items to a finalized order.');
  }

  if (!Number.isInteger(quantity) || quantity < 1) {
    throw new Error('quantity must be an integer of at least 1.');
  }

  const catalog = JSON.parse(fs.readFileSync(CATALOG_PATH, 'utf8'));
  const product = (catalog.products || []).find(
    (p) => p.id === productId.trim()
  );
  if (!product) {
    throw new Error(`Product "${productId}" was not found in the catalog.`);
  }
  if (!product.availability || product.availability.inStock !== true) {
    throw new Error(`${product.name} is currently unavailable.`);
  }

  const optionUpdates = {};
  if (options && typeof options === 'object' && !Array.isArray(options)) {
    Object.assign(optionUpdates, options);
  }
  if (size !== undefined) {
    optionUpdates.size = size;
  }

  const validatedOptions = validateCatalogOptions(product, optionUpdates);
  const missingOptions = [];
  for (const [catalogKey, choices] of Object.entries(product.options || {})) {
    if (!Array.isArray(choices) || choices.length === 0) {
      continue;
    }
    const singularKey = catalogKey.endsWith('s')
      ? catalogKey.slice(0, -1)
      : catalogKey;
    if (!validatedOptions[singularKey] && !validatedOptions[catalogKey]) {
      missingOptions.push(`${singularKey} (${choices.join(', ')})`);
    }
  }

  if (missingOptions.length > 0) {
    throw new Error(
      `Missing required option(s) for ${product.name}: ${missingOptions.join('; ')}. Ask the customer to choose before adding.`
    );
  }

  const existing = orderState.items.find(
    (item) =>
      item.productId === product.id &&
      JSON.stringify(item.options || {}) === JSON.stringify(validatedOptions)
  );

  if (existing) {
    existing.quantity += quantity;
  } else {
    orderState.items.push({
      productId: product.id,
      name: product.name,
      price: product.price,
      quantity,
      options: validatedOptions,
    });
  }

  recalculateOrderTotal(orderState);

  return {
    added: true,
    item: existing || orderState.items[orderState.items.length - 1],
    orderState,
  };
}

function modifyItem(input, sessionId) {
  const { productId, quantity, size, options } = input || {};
  if (typeof productId !== 'string' || productId.trim().length === 0) {
    throw new Error('productId is required.');
  }

  const { orderState } = getOrderSession(sessionId);
  if (orderState.confirmed || orderState.status !== 'draft') {
    throw new Error('Cannot modify items on a finalized order.');
  }

  const existingItem = orderState.items.find(
    (item) => item.productId === productId.trim()
  );
  if (!existingItem) {
    throw new Error(`Item "${productId}" is not in the current order.`);
  }

  const catalog = JSON.parse(fs.readFileSync(CATALOG_PATH, 'utf8'));
  const product = (catalog.products || []).find(
    (p) => p.id === productId.trim()
  );
  if (!product) {
    throw new Error(`Product "${productId}" was not found in the catalog.`);
  }
  if (!product.availability || product.availability.inStock !== true) {
    throw new Error(`${product.name} is currently unavailable.`);
  }

  if (quantity !== undefined) {
    if (!Number.isInteger(quantity) || quantity < 1) {
      throw new Error('quantity must be an integer of at least 1.');
    }
  }

  const optionUpdates = {};
  if (options && typeof options === 'object' && !Array.isArray(options)) {
    Object.assign(optionUpdates, options);
  }
  if (size !== undefined) {
    optionUpdates.size = size;
  }

  const validatedOptions = validateCatalogOptions(product, optionUpdates);

  if (quantity !== undefined) {
    existingItem.quantity = quantity;
  }
  existingItem.options = {
    ...(existingItem.options || {}),
    ...validatedOptions,
  };
  existingItem.price = product.price;
  existingItem.name = product.name;

  recalculateOrderTotal(orderState);

  return {
    updated: true,
    item: existingItem,
    orderState,
  };
}

function removeItem(input, sessionId) {
  const { productId, quantity } = input || {};
  if (typeof productId !== 'string' || productId.trim().length === 0) {
    throw new Error('productId is required.');
  }

  const { orderState } = getOrderSession(sessionId);
  if (orderState.confirmed || orderState.status !== 'draft') {
    throw new Error('Cannot remove items from a finalized order.');
  }

  const itemIndex = orderState.items.findIndex(
    (item) => item.productId === productId.trim()
  );
  if (itemIndex === -1) {
    throw new Error(`Item "${productId}" is not in the current order.`);
  }

  if (quantity !== undefined) {
    if (!Number.isInteger(quantity) || quantity < 1) {
      throw new Error('quantity must be an integer of at least 1.');
    }
  }

  const existingItem = orderState.items[itemIndex];

  if (quantity === undefined || quantity >= existingItem.quantity) {
    orderState.items.splice(itemIndex, 1);
    recalculateOrderTotal(orderState);
    return {
      removed: true,
      productId: existingItem.productId,
      remainingQuantity: 0,
      orderState,
    };
  }

  existingItem.quantity -= quantity;
  recalculateOrderTotal(orderState);
  return {
    removed: false,
    productId: existingItem.productId,
    remainingQuantity: existingItem.quantity,
    orderState,
  };
}

function viewCart(sessionId) {
  const { orderState } = getOrderSession(sessionId);
  const items = orderState.items.map((item) => ({
    productId: item.productId,
    name: item.name,
    quantity: item.quantity,
    customizations: item.options || {},
  }));

  return {
    itemCount: items.reduce((sum, item) => sum + item.quantity, 0),
    items,
    orderType: orderState.orderType,
    status: orderState.status,
    confirmed: orderState.confirmed,
  };
}

function setOrderDetails(input, sessionId) {
  const {
    orderType,
    customerName,
    pickupTime,
    phone,
    address,
    apartmentUnit,
    deliveryInstructions,
    addressConfirmed,
  } = input || {};
  const { orderState } = getOrderSession(sessionId);

  if (orderState.confirmed || orderState.status !== 'draft') {
    throw new Error('Cannot update details on a finalized order.');
  }

  if (orderType !== undefined) {
    if (orderType !== 'pickup' && orderType !== 'delivery') {
      throw new Error('orderType must be "pickup" or "delivery".');
    }
    orderState.orderType = orderType;
  }

  const customerFieldUpdates = {
    name: customerName,
    phone,
    address,
    apartmentUnit,
    deliveryInstructions,
  };
  let addressChanged = false;
  for (const [key, val] of Object.entries(customerFieldUpdates)) {
    if (typeof val === 'string' && val.trim().length > 0) {
      const trimmed = val.trim();
      if (
        (key === 'address' || key === 'apartmentUnit') &&
        orderState.customer[key] !== trimmed
      ) {
        addressChanged = true;
      }
      orderState.customer[key] = trimmed;
    }
  }

  if (addressChanged) {
    orderState.addressConfirmed = false;
  }

  if (addressConfirmed === true) {
    if (!orderState.customer.address) {
      throw new Error('Cannot confirm delivery address before an address is captured.');
    }
    orderState.addressConfirmed = true;
  } else if (addressConfirmed === false) {
    orderState.addressConfirmed = false;
  }

  if (typeof pickupTime === 'string' && pickupTime.trim().length > 0) {
    orderState.pickupTime = pickupTime.trim();
  }

  orderState.summaryPresented = false;
  calculateOrderTotals(orderState);

  const fullDeliveryAddress = orderState.customer.address
    ? [orderState.customer.address, orderState.customer.apartmentUnit]
        .filter((part) => part && part.toLowerCase() !== 'n/a')
        .join(', ')
    : null;

  const missingRequired = [];
  if (!orderState.orderType) {
    missingRequired.push('orderType');
  }
  if (!orderState.customer.name) {
    missingRequired.push('customerName');
  }
  if (orderState.orderType === 'delivery') {
    if (!orderState.customer.phone) {
      missingRequired.push('phone');
    }
    if (!orderState.customer.address) {
      missingRequired.push('address');
    } else if (!orderState.addressConfirmed) {
      missingRequired.push('addressConfirmed');
    }
  }

  const missingOptional = [];
  if (orderState.orderType === 'pickup' && !orderState.pickupTime) {
    missingOptional.push('pickupTime');
  }
  if (orderState.orderType === 'delivery') {
    if (!orderState.customer.apartmentUnit) {
      missingOptional.push('apartmentUnit');
    }
    if (!orderState.customer.deliveryInstructions) {
      missingOptional.push('deliveryInstructions');
    }
  }

  return {
    orderType: orderState.orderType,
    customer: orderState.customer,
    pickupTime: orderState.pickupTime,
    fullDeliveryAddress,
    addressConfirmed: orderState.addressConfirmed,
    missingRequired,
    missingOptional,
    readyForCheckout:
      missingRequired.length === 0 && orderState.items.length > 0,
    orderState,
  };
}

function runTool(name, input, sessionId) {
  if (name === 'getCatalog') {
    return getCatalog();
  }
  if (name === 'addItem') {
    return addItem(input, sessionId);
  }
  if (name === 'modifyItem') {
    return modifyItem(input, sessionId);
  }
  if (name === 'removeItem') {
    return removeItem(input, sessionId);
  }
  if (name === 'viewCart') {
    return viewCart(sessionId);
  }
  if (name === 'getRecommendations') {
    return getRecommendations(input, sessionId);
  }
  if (name === 'applyPromotion') {
    return applyPromotion(input, sessionId);
  }
  if (name === 'setOrderDetails' || name === 'setPickupDetails') {
    return setOrderDetails(input, sessionId);
  }
  if (name === 'calculateOrderTotal') {
    const { orderState } = getOrderSession(sessionId);
    return calculateOrderTotals(orderState);
  }
  if (name === 'generateOrderSummary') {
    return generateOrderSummary(sessionId);
  }
  if (name === 'finalizeOrder') {
    return finalizeOrder(input, sessionId);
  }
  throw new Error(`Unknown tool: ${name}`);
}

const anthropic = new Anthropic();

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

function sanitizeHistory(history) {
  if (!Array.isArray(history)) {
    return [];
  }
  return history
    .filter(
      (turn) =>
        turn &&
        (turn.role === 'user' || turn.role === 'assistant') &&
        typeof turn.content === 'string' &&
        turn.content.trim().length > 0
    )
    .slice(-MAX_HISTORY_MESSAGES)
    .map((turn) => ({
      role: turn.role,
      content: turn.content.trim().slice(0, MAX_MESSAGE_LENGTH),
    }));
}

app.post('/api/chat', async (req, res) => {
  const { message, conversationHistory, sessionId } = req.body || {};

  if (typeof message !== 'string' || message.trim().length === 0) {
    return res.status(400).json({ error: 'Message is required.' });
  }

  const trimmedMessage = message.trim();
  if (trimmedMessage.length > MAX_MESSAGE_LENGTH) {
    return res.status(400).json({
      error: `Message must be ${MAX_MESSAGE_LENGTH} characters or fewer.`,
    });
  }

  const { sessionId: activeSessionId, orderState } = getOrderSession(sessionId);

  const messages = [
    ...sanitizeHistory(conversationHistory),
    { role: 'user', content: trimmedMessage },
  ];

  const systemWithOrder = `${systemPrompt}\n\n## Current Order State\n${JSON.stringify(
    orderState
  )}`;

  try {
    let response = null;

    for (let round = 0; round < MAX_TOOL_ROUNDS; round += 1) {
      response = await anthropic.messages.create({
        model: CLAUDE_MODEL,
        max_tokens: MAX_TOKENS,
        system: systemWithOrder,
        tools,
        messages,
      });

      if (response.stop_reason !== 'tool_use') {
        break;
      }

      messages.push({ role: 'assistant', content: response.content });

      const toolUseBlocks = response.content.filter(
        (block) => block.type === 'tool_use'
      );

      const toolResults = toolUseBlocks.map((block) => {
        try {
          const result = runTool(block.name, block.input, activeSessionId);
          return {
            type: 'tool_result',
            tool_use_id: block.id,
            content: JSON.stringify(result),
          };
        } catch (toolErr) {
          return {
            type: 'tool_result',
            tool_use_id: block.id,
            is_error: true,
            content: toolErr.message,
          };
        }
      });

      messages.push({ role: 'user', content: toolResults });
    }

    const textBlock = response
      ? response.content.find((block) => block.type === 'text')
      : null;
    const reply = textBlock ? textBlock.text : '';

    return res.json({ reply, sessionId: activeSessionId, orderState });
  } catch (err) {
    console.error('Claude API error:', err.status || '', err.message);
    return res.status(502).json({
      error: 'Sorry, I am having trouble responding right now. Please try again in a moment.',
    });
  }
});

app.get('/staff', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'staff.html'));
});

app.get('/api/orders', (req, res) => {
  try {
    return res.json({ orders: listOrders() });
  } catch (err) {
    console.error('Failed to list orders:', err.message);
    return res.status(500).json({ error: 'Unable to load orders.' });
  }
});

app.patch('/api/orders/:orderId/status', (req, res) => {
  const { orderId } = req.params;
  const { status } = req.body || {};

  if (typeof status !== 'string' || status.trim().length === 0) {
    return res.status(400).json({ error: 'status is required.' });
  }

  try {
    const order = updateOrderStatus(orderId, status.trim());
    return res.json({ order });
  } catch (err) {
    const code = err.statusCode || 500;
    return res.status(code).json({
      error: code === 500 ? 'Unable to update order status.' : err.message,
    });
  }
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

module.exports = app;
