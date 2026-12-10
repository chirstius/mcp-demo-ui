# UI

Vue 3 + Vuetify 3 SPA. `npm run build` writes a static bundle to `dist/` with relative
asset paths, so it can be served from any path.

## Backend routes it uses

All are relative to the page, and provided by the Mule app in `../mule`.

| Route | Purpose |
|---|---|
| `GET api/config` | Title, personas, targets, claim hints, and the setup checklist. Without it the UI cannot start. |
| `POST api/token` `{"username"}` | Returns `{access_token, expires_in, token_type}` or a non-2xx `{error, error_description}` |
| `POST mcp/{target}` | MCP streamable-HTTP endpoint for that target; status, body and `Mcp-Session-Id` pass through unchanged |

## Screens

- **Demo**: identity picker (no credentials, each persona, custom JWT), tool list and
  runner, gateway traffic log. With several targets, a picker in the app bar switches
  between them.
- **Setup & diagnostics** (`components/SetupPage.vue`): shown automatically while
  `api/config` reports missing settings, and from the gear icon afterwards. Shows the
  configuration checklist, a step-by-step guide, a generated properties template, and
  live checks that call each target anonymously and with each persona's token.

## Token behaviour

With **Auto token** on (the default), selecting a persona mints its JWT, a call refreshes
it when it is within 20 s of expiry, and a JWT-policy rejection from the gateway (401, or
400 mentioning the token) triggers one new token and a single retry. "No credentials" and
"Custom JWT" are never auto-tokened. Turn the switch off to demo an expired token.

## Local development

```bash
npm install
npm run dev
```

The dev server forwards `/api` and `/mcp` to a running Mule app: one on
`http://localhost:8081` by default, or the one in `DEMO_BACKEND`:

```bash
DEMO_BACKEND=https://my-mcp-demo.example.com npm run dev
```
