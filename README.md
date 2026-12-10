# MCP Gateway Demo UI

A generic, browser-based MCP tool viewer for demoing an MCP server behind an API gateway
that validates Keycloak JWTs. A presenter can call the MCP endpoint with no credentials,
as any of several Keycloak personas, or with a pasted JWT, then list and run tools and
watch every exchange with the gateway. When the gateway applies claim-based access
control, each persona sees a different set of tools.

Everything environment-specific (Keycloak, personas, gateway URLs, title) is an app
property set at deploy time. The same JAR runs anywhere; with nothing configured it opens
a setup page that walks through the configuration and checks it live.

| Folder | What |
|---|---|
| [`ui/`](ui/) | Vue 3 + Vuetify SPA (Vite) |
| [`mule/`](mule/) | Mule 4.9 app: serves the SPA, `GET /api/config`, `POST /api/token`, `POST /mcp/{target}` proxy |
| [`deploy/`](deploy/) | [`example.properties`](deploy/example.properties): app properties template. Keep your own profiles as `deploy/*.private.properties` (git-ignored). |

## How it works

```
browser ──▶ Mule app ──▶ Keycloak      POST /api/token: password grant for a persona (secrets stay server-side)
               │
               └───────▶ MCP gateway   POST /mcp/{target}: forwards to target.<id>.url, passes status and headers through
```

The browser only talks to the Mule app, so no CORS setup is needed on the gateway, and
gateway rejections (401, 400, access denied) reach the UI unchanged. The proxy forwards
only to targets listed in the app properties.

## Download

A deploy-ready JAR is in [`releases/`](releases/):
[`mcp-demo-ui-1.1.2-mule-application.jar`](releases/mcp-demo-ui-1.1.2-mule-application.jar)
(Mule 4.9+, Java 17; checksum in [`releases/SHA256SUMS`](releases/SHA256SUMS)). It contains
no environment settings or secrets: deploy it as-is and configure it with app properties.

To deploy it to CloudHub 2.0 in any Anypoint organization, use Runtime Manager:
*Deploy application → Import file → from your computer*, runtime 4.9.x with Java 17 (0.1 vCore
is enough). No properties are needed for the first deploy; the app opens its setup page.

If you publish to Exchange yourself instead (Maven, the Exchange API or the CLI), set
`<groupId>` in `mule/pom.xml` to your organization ID and rebuild with `./build.sh`: Exchange
only accepts assets whose groupId is an organization you belong to.

## Setting it up for your environment

You need: a Keycloak realm you can administer, an MCP server published through a gateway
that validates Keycloak JWTs, and a CloudHub 2.0 (or other Mule 4.9) runtime.

1. **Deploy the app with no properties.** Build it (below) or use a published JAR, and
   deploy it (0.1 vCore is enough). Open its URL: you land on the **setup page**.
2. **Keycloak client.** Create a confidential OpenID Connect client with
   *Client authentication* and *Direct access grants* on. Add an **Audience** mapper for
   the audience your gateway requires, and a **User Attribute** mapper for each claim your
   access rules use (e.g. `cost_center`).
3. **Persona users.** One Keycloak user per persona, with a non-temporary password, no
   pending required actions, and the attributes your access rules depend on.
4. **Gateway.** JWT validation against
   `<kc.baseUrl>/realms/<kc.realm>/protocol/openid-connect/certs`, requiring the audience
   from step 2; optionally claim-based access control (e.g. MuleSoft's MCP Attribute-Based
   Access Control with Cedar rules on `principal.properties.claims.<claim>`).
5. **App properties.** Copy [`deploy/example.properties`](deploy/example.properties) (the
   setup page also generates a filled-in version), set your values in Runtime Manager
   (*app → Settings → Properties*), and add the client secret and persona passwords on the
   *Secure properties* tab.
6. **Verify.** After the app restarts, press **Reload config** on the setup page, then
   **Run checks**. Expected: anonymous calls are rejected; each persona gets a token with
   the expected audience and claims; each persona sees a tool count per target.

The setup page stays available from the gear icon in the app bar.

### App properties

| Property | Required | Meaning |
|---|---|---|
| `kc.baseUrl` | yes | Keycloak URL up to `/realms` (Keycloak 17+ usually has no `/auth`) |
| `kc.realm` | yes | Realm name |
| `kc.clientId` | yes | Confidential client with direct access grants |
| `kc.clientSecret` | yes, **secure** | Client secret |
| `demo.personas` | yes | Comma-separated Keycloak usernames, in display order |
| `persona.<user>.password` | yes, **secure** | Password for each persona |
| `persona.<user>.label` / `.subtitle` / `.tag` / `.color` | no | Display name (default: capitalized username), second line, chip text, Vuetify color |
| `demo.targets` | yes | Comma-separated target ids, e.g. `mcp` or `prod,staging` |
| `target.<id>.url` | yes | MCP endpoint behind the gateway |
| `target.<id>.label` | no | Name shown in the app bar; with several targets a picker appears |
| `demo.highlightClaims` | no | Claims to emphasise in the identity panel, e.g. `cost_center` |
| `demo.expectedAudience` | no | Audience your gateway requires; highlighted in the token and checked by the live checks |
| `demo.title` / `demo.icon` | no | App bar title and [Material Design Icon](https://pictogrammers.com/library/mdi/) name |

Property changes take effect after the app restarts (Runtime Manager does this on apply).

## Build

```bash
./build.sh    # npm build -> copy ui/dist into the Mule app -> mvn package
```

Output: `mule/target/mcp-demo-ui-<version>-mule-application.jar`. Needs Node 20+,
Maven 3.9+ and JDK 17 (the Mule Maven plugin refuses Java 21).

To publish to your own Exchange, set `<groupId>` in `mule/pom.xml` to your organization ID.

## Security note

The app has no login of its own: anyone with the URL can mint persona tokens and call the
MCP server through the gateway, within each persona's access rules. If the gateway injects
a shared upstream credential, those calls run as that credential. Keep the URL private or
stop the app between demos.
