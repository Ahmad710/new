# BizAgent

A business web app with an AI shopping assistant powered by the Claude Messages API and a minimal staff order dashboard.

## Structure

```
bizagent/
├── api/             Vercel serverless entry point
├── backend/         Order state, pricing, promotions, checkout, and dashboard helpers
├── data/            Catalog, promotions, and dev-only order storage
├── prompts/         System prompt templates
├── public/          Static frontend (index.html, staff.html, style.css, app.js, staff.js)
├── server.js        Express server
└── README.md
```

## Setup & Local Development

1. Install dependencies:

   ```bash
   npm install
   ```

2. Copy `.env.example` to `.env` and add your Anthropic API key:

   ```bash
   cp .env.example .env
   ```

3. Start the server:

   ```bash
   npm start
   ```

4. Open in your browser:
   - Storefront & chat widget: `http://localhost:3000`
   - Staff order dashboard: `http://localhost:3000/staff`

## Deployment (Vercel)

- Static files are served from `public/`.
- API routes are served via `api/index.js` and `vercel.json`.
- Set `ANTHROPIC_API_KEY` (and optional `CLAUDE_MODEL`, `TAX_RATE`, `DELIVERY_FEE`) in your Vercel project environment variables.

## Development Storage

- `data/orders.json` is temporary order storage for **local development only**. On read-only filesystems (such as Vercel serverless), writes fall back to the OS temp directory (`os.tmpdir()`). Revisit and replace this with persistent database storage before production.
