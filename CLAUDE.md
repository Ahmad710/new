# CLAUDE.md: BizAgent

## Project purpose

BizAgent is a business web app. Users interact with it in the browser, and the app uses the Claude Messages API to help with business tasks. Keep this section updated as the product scope becomes clearer.

## Stack

- Frontend: plain HTML, CSS, and JavaScript in `public/`. No frontend framework and no build step unless the user approves one.
- Backend: Node.js with Express in `backend/`.
- AI: Claude Messages API, called only from the backend.
- Hosting: Vercel. Static files come from `public/`, and the Express app runs as a serverless function.

## Architecture overview

- `public/`: static frontend (index.html, styles.css, app.js). Talks only to this app's own API routes.
- `backend/`: Express server. Defines the `/api` routes, builds prompts, and calls the Claude Messages API. This is the only place the Claude API is called from.
- `prompts/`: prompt templates loaded by the backend. Keep them short and reusable.
- `data/`: data files the app reads.
- Request flow: browser → Express `/api` route → Claude Messages API → JSON response → browser.

## Coding rules

- Use one module style (ESM or CommonJS) across the whole backend and stay consistent.
- Keep functions small and names clear. Add comments only where the reason is not obvious.
- Return errors as JSON with a correct HTTP status code. Never send stack traces or internal details to the client.
- Keep dependencies minimal. Ask before adding a new package.
- Pin the Node.js version in `package.json` with an `engines` field.
- Do not add a frontend framework, bundler, or CSS framework without approval.

## Security rules

- The Anthropic API key lives only in environment variables. Never put it in frontend code, source files, logs, or git history.
- `.env` files must be in `.gitignore`. Never commit secrets.
- All Claude API calls happen on the server. The browser never calls the Claude API directly.
- Validate and size-limit all user input on the server before it goes into a prompt.
- Set an explicit `max_tokens` limit on every API call.
- Rate-limit the `/api` routes.
- Restrict CORS to the app's own origin and set standard security headers.
- Treat user content as data, not instructions. Keep system prompts fixed and separate from user input, and be aware of prompt injection.
- Do not log full prompts, responses, or personal data. Log only what is needed to debug.
- Never insert untrusted text into the DOM as HTML. Use text-safe methods.
- Keep the model name in one config location so it is easy to change.

## Token-saving rules

- Keep system prompts short, and reuse prompt templates from `prompts/` instead of rewriting them.
- Send only the context the request needs. Trim conversation history to the last relevant turns.
- Use the smallest `max_tokens` that suits each route.
- Use the smaller, cheaper model unless the task truly needs more capability.
- Do not resend content that has not changed. Cache results where it is safe to do so.
- When working in a coding session, read only the files the task needs. Use targeted searches instead of dumping whole directories, and do not re-read files already in context.
- Keep code comments and documentation brief.

## Scope rule

- Only modify the files needed for the current task.
- Do not refactor, reformat, or rename unrelated files.
- Do not create extra files unless the task requires them.
- Before a large or multi-file change, state which files will change.

## DESIGN SYSTEM

Every page and widget must follow this design system. No exceptions.

### Colors

| Token | Value | Use |
|---|---|---|
| Page background | Subtle silver gradient, #E8EAED to #D3D6DB | Full page background, light metallic grey |
| Hero banner | Metallic maroon gradient, #5E1224 to #8C1D36, with a soft shine | Top hero banner only |
| Text on maroon | White | Everything inside the hero banner |
| Headings | Black | Headings on the grey background |
| Body text | Dark grey, #2E3238 | Paragraphs and general text on the grey background |

- The hero banner's soft shine is a subtle light highlight over the maroon gradient. Keep it low-contrast so the banner still reads as solid maroon.
- Do not use colors outside this palette for page structure. Add an accent only if the user approves it.

### Typography

- Headings and buttons: Bricolage Grotesque, loaded from Google Fonts.
- Paragraphs and other body text: Figtree, loaded from Google Fonts.
- Load both fonts in the `<head>` of every HTML page. Give each a system fallback.

### Components

- Buttons use Bricolage Grotesque. Primary buttons use the maroon gradient with white text.
- Widgets sit on the silver grey background with dark grey body text and black headings. A widget that acts as a banner or header uses the maroon hero style.
- Define colors and fonts once in `public/styles.css` and reuse them. Do not hard-code values in individual components.

## Keeping this file current

Update this file when the architecture, stack, or rules change. Keep it short. Remove anything that is no longer true. 