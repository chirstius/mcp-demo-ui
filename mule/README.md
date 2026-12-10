# Mule app

Mule 4.9 application (Java 17) that hosts the SPA and its backend routes on one listener.
All configuration is read from app properties at request time (see `../README.md`), so the
app deploys and starts with none set and reports what is missing through `/api/config`.

| File | Flows |
|---|---|
| `src/main/mule/ui.xml` | `/*`: serves `dist/` from the app home; unknown paths fall back to `index.html` |
| `src/main/mule/api.xml` | `GET /api/config`: UI config and setup checklist (no secrets). `POST /api/token`: Keycloak password grant for a configured persona. `POST /mcp/{target}`: proxy to `target.<target>.url`, configured targets only |
| `src/main/mule/global.xml` | Listener (`${http.port}`), outbound HTTPS/HTTP request configs, `config.yaml` |

Outbound calls use absolute URLs from the properties; `outbound-post` picks the HTTPS or
HTTP request config by scheme and returns any status rather than raising it, so gateway
rejections reach the browser unchanged.

Token errors: `400 unknown_user`, `503 not_configured` (lists the missing properties),
`502 keycloak_unreachable`, otherwise Keycloak's own error. Proxy errors:
`404 unknown_target`, `502 gateway_unreachable`.

`src/main/resources/dist/` is not committed; `../build.sh` copies it in from `ui/dist`.
