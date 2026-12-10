<script setup>
// Setup & diagnostics. Shown automatically while required app properties are missing,
// and from the app bar afterwards. Live checks only use the app's own routes
// (/api/token, /mcp/{target}), so they exercise exactly what the demo does.
import { computed, ref } from 'vue'
import { McpClient } from '../lib/mcp'
import { decodeJwt } from '../lib/jwt'

const props = defineProps({
  config: { type: Object, required: true },
  reloading: Boolean,
})
const emit = defineEmits(['close', 'reload'])

const groups = [
  { id: 'keycloak', title: 'Keycloak' },
  { id: 'personas', title: 'Personas' },
  { id: 'targets', title: 'MCP targets' },
]
const missing = computed(() => props.config.checks.filter((c) => !c.ok))
const checksByGroup = (g) => props.config.checks.filter((c) => c.group === g)

// ---- live checks -------------------------------------------------------------------

const running = ref(false)
const results = ref(null)

const TOKEN_HINTS = {
  invalid_client: 'Keycloak rejected the client credentials: check kc.clientId and kc.clientSecret.',
  unauthorized_client: 'The client may not use the password grant: enable "Direct access grants" on the Keycloak client.',
  invalid_grant: 'Login failed: check the persona password, and that the user has no pending required actions (e.g. "Update password").',
  not_configured: 'Some app properties are missing (listed in the message).',
  keycloak_unreachable: 'The app could not reach Keycloak: check kc.baseUrl (Keycloak 17+ usually has no /auth segment).',
  unknown_user: 'The persona is not listed in demo.personas.',
}

async function anonymousCheck (target) {
  const client = new McpClient(`mcp/${encodeURIComponent(target.id)}`)
  const out = await client.connect(null)
  const status = out.entry.status
  if (status === 400 || status === 401) {
    return { level: 'ok', text: `Gateway rejects anonymous calls (HTTP ${status}), so a JWT policy is enforcing auth.` }
  }
  if (out.ok) return { level: 'warn', text: 'Anonymous calls succeed: the endpoint is reachable, but nothing requires a token. Apply a JWT validation policy if the demo should show rejection.' }
  if (status === 404) return { level: 'error', text: `${out.error}. Check the target URL path.` }
  if (status === 502) return { level: 'error', text: `The app could not reach the gateway: ${out.error}` }
  return { level: 'error', text: out.error }
}

async function personaCheck (persona) {
  const res = await fetch('api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: persona.username }),
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok || !body.access_token) {
    const hint = TOKEN_HINTS[body.error] ?? ''
    return { token: null, items: [{ level: 'error', text: `Token request failed (HTTP ${res.status}): ${body.error_description || body.error || 'no details'}. ${hint}` }] }
  }
  const claims = decodeJwt(body.access_token)?.payload ?? {}
  const items = [{ level: 'ok', text: `Token issued by ${claims.iss}` }]
  const aud = [].concat(claims.aud ?? [])
  if (props.config.expectedAudience) {
    items.push(aud.includes(props.config.expectedAudience)
      ? { level: 'ok', text: `aud includes ${props.config.expectedAudience}` }
      : { level: 'error', text: `aud (${aud.join(', ') || 'none'}) is missing ${props.config.expectedAudience}: add an Audience mapper to the client.` })
  }
  for (const c of props.config.highlightClaims) {
    items.push(claims[c] !== undefined
      ? { level: 'ok', text: `${c} = ${JSON.stringify(claims[c])}` }
      : { level: 'warn', text: `Claim ${c} is missing: add a mapper for it, or set the user attribute.` })
  }
  return { token: body.access_token, items }
}

async function toolsCheck (target, token) {
  const client = new McpClient(`mcp/${encodeURIComponent(target.id)}`)
  const init = await client.connect(token)
  if (!init.ok) {
    const s = init.entry.status
    const why = s === 400 || s === 401
      ? 'The gateway rejected the token: check its JWT policy (JWKS URL, issuer, required audience).'
      : ''
    return { level: 'error', text: `${init.error} ${why}` }
  }
  const list = await client.listTools(token)
  if (!list.ok) return { level: 'error', text: list.error }
  const n = list.result?.tools?.length ?? 0
  return { level: n ? 'ok' : 'warn', text: n ? `${n} tools visible` : 'Connected, but no tools are visible to this persona.' }
}

async function runChecks () {
  running.value = true
  results.value = { targets: [], personas: [] }
  try {
    for (const t of props.config.targets) {
      results.value.targets.push({ label: t.label, item: await anonymousCheck(t) })
    }
    for (const p of props.config.personas) {
      const { token, items } = await personaCheck(p)
      results.value.personas.push({ label: p.label, items })
      // Mutate the reactive copy, not the plain object, or later updates never render.
      const row = results.value.personas.at(-1)
      if (token) {
        for (const t of props.config.targets) {
          const item = await toolsCheck(t, token)
          row.items.push({ ...item, text: `${t.label}: ${item.text}` })
        }
      }
    }
  } finally {
    running.value = false
  }
}

const levelIcon = { ok: 'mdi-check-circle', warn: 'mdi-alert', error: 'mdi-close-circle' }
const levelColor = { ok: 'success', warn: 'warning', error: 'error' }

// ---- generated properties --------------------------------------------------------------

const propertiesText = computed(() => {
  const c = props.config
  const kc = c.keycloak
  const personas = c.personas.length ? c.personas : [{ username: 'alice', label: 'Alice', subtitle: 'alice@example.com', tag: 'engineering' }]
  const targets = c.targets.length ? c.targets : [{ id: 'mcp', label: 'My gateway', url: 'https://my-gateway.example.com/mcp/' }]
  const lines = [
    `demo.title=${c.title}`,
    `demo.icon=${c.icon}`,
    '',
    `kc.baseUrl=${kc.baseUrl || 'https://keycloak.example.com'}`,
    `kc.realm=${kc.realm || 'my-realm'}`,
    `kc.clientId=${kc.clientId || 'mcp-demo'}`,
    'kc.clientSecret=<secure>',
    '',
    `demo.personas=${personas.map((p) => p.username).join(',')}`,
  ]
  for (const p of personas) {
    lines.push(`persona.${p.username}.password=<secure>`)
    lines.push(`persona.${p.username}.label=${p.label}`)
    if (p.subtitle) lines.push(`persona.${p.username}.subtitle=${p.subtitle}`)
    if (p.tag) lines.push(`persona.${p.username}.tag=${p.tag}`)
  }
  lines.push('', `demo.targets=${targets.map((t) => t.id).join(',')}`)
  for (const t of targets) {
    lines.push(`target.${t.id}.label=${t.label}`)
    lines.push(`target.${t.id}.url=${t.url || 'https://my-gateway.example.com/mcp/'}`)
  }
  lines.push('', `demo.highlightClaims=${c.highlightClaims.join(',')}`, `demo.expectedAudience=${c.expectedAudience}`)
  return lines.join('\n')
})

const copied = ref(false)
async function copyProperties () {
  await navigator.clipboard.writeText(propertiesText.value)
  copied.value = true
  setTimeout(() => { copied.value = false }, 1500)
}

const jwksUrl = computed(() => {
  const { baseUrl, realm } = props.config.keycloak
  return baseUrl && realm
    ? `${baseUrl.replace(/\/$/, '')}/realms/${realm}/protocol/openid-connect/certs`
    : '<kc.baseUrl>/realms/<kc.realm>/protocol/openid-connect/certs'
})
</script>

<template>
  <div class="setup">
    <v-card class="mb-4">
      <v-card-title class="d-flex align-center flex-wrap ga-2">
        <v-icon icon="mdi-cog-outline" />
        {{ config.configured ? 'Setup & diagnostics' : 'Finish setting up this demo' }}
        <v-spacer />
        <v-btn variant="text" prepend-icon="mdi-refresh" :loading="reloading" @click="emit('reload')">Reload config</v-btn>
        <v-btn v-if="config.configured" color="primary" prepend-icon="mdi-arrow-left" @click="emit('close')">Back to demo</v-btn>
      </v-card-title>
      <v-card-text>
        <v-alert v-if="!config.configured" type="warning" variant="tonal" icon="mdi-wrench-outline">
          {{ missing.length }} required setting{{ missing.length === 1 ? ' is' : 's are' }} missing. Work through the guide below,
          set the app properties in Runtime Manager, restart the app, then use <strong>Reload config</strong>.
        </v-alert>
        <v-alert v-else type="success" variant="tonal">
          All required settings are present. Run the live checks to confirm Keycloak and the gateway behave as the demo expects.
        </v-alert>
      </v-card-text>
    </v-card>

    <v-row>
      <v-col cols="12" lg="5">
        <v-card class="mb-4">
          <v-card-title>Configuration</v-card-title>
          <v-card-subtitle>App properties the backend can see. Secret values are never shown.</v-card-subtitle>
          <v-card-text>
            <template v-for="g in groups" :key="g.id">
              <div class="text-subtitle-2 mt-2">{{ g.title }}</div>
              <v-list density="compact" class="py-0">
                <v-list-item v-for="c in checksByGroup(g.id)" :key="c.property" class="px-0">
                  <template #prepend>
                    <v-icon :icon="c.ok ? 'mdi-check-circle' : 'mdi-circle-outline'" :color="c.ok ? 'success' : 'warning'" size="small" />
                  </template>
                  <v-list-item-title class="text-body-2">{{ c.label }}</v-list-item-title>
                  <v-list-item-subtitle class="mono">{{ c.property }}<span v-if="c.secure"> · secure</span></v-list-item-subtitle>
                </v-list-item>
              </v-list>
            </template>
          </v-card-text>
        </v-card>

        <v-card>
          <v-card-title class="d-flex align-center">
            Live checks
            <v-spacer />
            <v-btn color="primary" :loading="running" :disabled="!config.targets.length && !config.personas.length" prepend-icon="mdi-play" @click="runChecks">Run checks</v-btn>
          </v-card-title>
          <v-card-subtitle>Calls the gateway anonymously, mints a token per persona and lists tools with it.</v-card-subtitle>
          <v-card-text>
            <div v-if="!results" class="text-body-2 text-medium-emphasis">Not run yet.</div>
            <template v-else>
              <div v-if="results.targets.length" class="text-subtitle-2 mt-1">Anonymous call</div>
              <div v-for="t in results.targets" :key="t.label" class="d-flex ga-2 my-1 text-body-2">
                <v-icon :icon="levelIcon[t.item.level]" :color="levelColor[t.item.level]" size="small" />
                <span><strong>{{ t.label }}</strong>: {{ t.item.text }}</span>
              </div>
              <template v-for="p in results.personas" :key="p.label">
                <div class="text-subtitle-2 mt-3">{{ p.label }}</div>
                <div v-for="(i, n) in p.items" :key="n" class="d-flex ga-2 my-1 text-body-2">
                  <v-icon :icon="levelIcon[i.level]" :color="levelColor[i.level]" size="small" />
                  <span>{{ i.text }}</span>
                </div>
              </template>
            </template>
          </v-card-text>
        </v-card>
      </v-col>

      <v-col cols="12" lg="7">
        <v-card>
          <v-card-title>Setup guide</v-card-title>
          <v-card-text>
            <v-expansion-panels multiple :model-value="config.configured ? [] : [0]">
              <v-expansion-panel title="1. Keycloak client">
                <v-expansion-panel-text>
                  <ol class="guide">
                    <li>In your realm, create an <strong>OpenID Connect</strong> client (e.g. <code>mcp-demo</code>).</li>
                    <li>Turn on <strong>Client authentication</strong> and <strong>Direct access grants</strong>. The app logs personas in with the password grant from its backend, so the browser never sees passwords.</li>
                    <li>Copy the secret from the <strong>Credentials</strong> tab. It becomes the secure property <code>kc.clientSecret</code>.</li>
                    <li>Under <strong>Client scopes → &lt;client&gt;-dedicated</strong>, add an <strong>Audience</strong> mapper whose <em>Included Custom Audience</em> is the audience your gateway requires (<code>demo.expectedAudience</code>), added to the access token.</li>
                    <li>For each claim your gateway's access rules use (e.g. <code>cost_center</code>), add a <strong>User Attribute</strong> mapper to the access token, and list the claim in <code>demo.highlightClaims</code>.</li>
                  </ol>
                </v-expansion-panel-text>
              </v-expansion-panel>

              <v-expansion-panel title="2. Persona users">
                <v-expansion-panel-text>
                  <ol class="guide">
                    <li>Create one Keycloak user per persona, with a password set as <strong>not temporary</strong> and no pending required actions; otherwise the login fails with <code>invalid_grant</code>.</li>
                    <li>Give each user the attributes your access rules depend on (e.g. a different <code>cost_center</code> per persona), so each one sees a different set of tools.</li>
                    <li>List the usernames in <code>demo.personas</code> and add each password as the secure property <code>persona.&lt;username&gt;.password</code>.</li>
                  </ol>
                </v-expansion-panel-text>
              </v-expansion-panel>

              <v-expansion-panel title="3. Gateway">
                <v-expansion-panel-text>
                  <ol class="guide">
                    <li>Publish the MCP server through your gateway and note its URL. It becomes <code>target.&lt;id&gt;.url</code>; list several ids in <code>demo.targets</code> to switch between gateways or servers.</li>
                    <li>Add a <strong>JWT Validation</strong> policy: JWKS origin, URL <code class="break">{{ jwksUrl }}</code>, signing method RSA 256, expiration claim required, audience <code>{{ config.expectedAudience || '<demo.expectedAudience>' }}</code> required. Skip client ID validation unless you use contracts.</li>
                    <li>Optionally add <strong>MCP Attribute-Based Access Control</strong> right after it (authentication type <em>Other</em>), with Cedar rules on <code>principal.properties.claims.&lt;claim&gt;</code>.</li>
                    <li>Make sure the gateway can reach the MCP server upstream, including any credential the upstream needs.</li>
                  </ol>
                </v-expansion-panel-text>
              </v-expansion-panel>

              <v-expansion-panel title="4. App properties">
                <v-expansion-panel-text>
                  <p class="text-body-2 mb-2">
                    Set these in Runtime Manager (<em>app → Settings → Properties</em>). Add the
                    <code>&lt;secure&gt;</code> ones on the <em>Secure properties</em> tab so they stay masked.
                    Values already configured are filled in.
                  </p>
                  <div class="d-flex justify-end">
                    <v-btn size="small" variant="text" :prepend-icon="copied ? 'mdi-check' : 'mdi-content-copy'" @click="copyProperties">Copy</v-btn>
                  </div>
                  <pre class="code-block">{{ propertiesText }}</pre>
                </v-expansion-panel-text>
              </v-expansion-panel>

              <v-expansion-panel title="5. Apply and verify">
                <v-expansion-panel-text>
                  <ol class="guide">
                    <li>Apply the property changes (Runtime Manager restarts the app).</li>
                    <li>Come back here and press <strong>Reload config</strong>; the checklist should be all green.</li>
                    <li>Press <strong>Run checks</strong>. Expect anonymous calls to be rejected, a token per persona with the expected audience and claims, and a tool count per persona and gateway.</li>
                  </ol>
                </v-expansion-panel-text>
              </v-expansion-panel>
            </v-expansion-panels>
          </v-card-text>
        </v-card>
      </v-col>
    </v-row>
  </div>
</template>

<style scoped>
.guide { padding-left: 1.25rem; }
.guide li { margin-bottom: 0.5rem; font-size: 0.875rem; line-height: 1.5; }
.break { word-break: break-all; }
</style>
