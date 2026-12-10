<script setup>
import { computed, onMounted, ref, shallowRef } from 'vue'
import { useTheme } from 'vuetify'
import IdentityPanel from './components/IdentityPanel.vue'
import ToolsPanel from './components/ToolsPanel.vue'
import TrafficLog from './components/TrafficLog.vue'
import SetupPage from './components/SetupPage.vue'
import { McpClient } from './lib/mcp'
import { decodeJwt } from './lib/jwt'

// Refresh a persona token this many seconds before it expires.
const REFRESH_MARGIN_S = 20

const theme = useTheme()

const config = ref(null)
const configError = ref(null)
const configLoading = ref(false)
const setupOpen = ref(false)
const targetId = ref(null)

const selected = ref('none')
const token = ref(null)
const tokenLoading = ref(false)
const tokenError = ref(null)
const autoToken = ref(true)

const tools = ref(null)
const listOutcome = ref(null)
const listing = ref(false)
const running = ref(false)
const runOutcome = ref(null)
const traffic = ref([])
const notice = ref({ show: false, text: '' })

const client = shallowRef(null)
const sessionId = ref(null)

const claims = computed(() => (token.value ? decodeJwt(token.value) : null))
const isPersona = computed(() => !['none', 'custom'].includes(selected.value))
const identityLabel = computed(() => {
  if (selected.value === 'none') return 'anonymous'
  if (selected.value === 'custom') return 'custom JWT'
  return config.value?.personas.find((i) => i.username === selected.value)?.label ?? selected.value
})

const showSetup = computed(() => Boolean(config.value) && (!config.value.configured || setupOpen.value))
const currentTarget = computed(() => config.value?.targets.find((t) => t.id === targetId.value) ?? null)

// Config comes from the backend's app properties, so a deployment is configured
// without rebuilding the UI.
async function loadConfig () {
  configLoading.value = true
  try {
    const res = await fetch('api/config', { cache: 'no-store' })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    config.value = await res.json()
    configError.value = null
    if (!config.value.targets.some((t) => t.id === targetId.value)) selectTarget(config.value.targets[0]?.id ?? null)
    if (!config.value.personas.some((p) => p.username === selected.value)) selectIdentity('none')
  } catch (e) {
    configError.value = `Could not load the app configuration from api/config: ${e.message}`
  } finally {
    configLoading.value = false
  }
}

onMounted(loadConfig)

function selectTarget (id) {
  targetId.value = id
  client.value = id ? new McpClient(`mcp/${encodeURIComponent(id)}`, logTraffic) : null
  sessionId.value = null
  tools.value = null
  listOutcome.value = null
  runOutcome.value = null
}

function logTraffic (entry) {
  traffic.value = [entry, ...traffic.value]
}

function notify (text) {
  notice.value = { show: true, text }
}

// A new token means a new MCP session; the visible tool list is left alone.
function resetSession () {
  client.value?.reset()
  sessionId.value = null
}

// Switching identity starts the view over as well.
function resetView () {
  resetSession()
  tools.value = null
  listOutcome.value = null
  runOutcome.value = null
}

function selectIdentity (key) {
  if (key === selected.value) return
  selected.value = key
  token.value = null
  tokenError.value = null
  resetView()
  if (isPersona.value && autoToken.value && config.value?.configured) generateToken()
}

async function generateToken () {
  tokenLoading.value = true
  tokenError.value = null
  const username = selected.value
  const started = performance.now()
  const entry = {
    id: `token-${Date.now()}`,
    kind: 'token',
    time: new Date(),
    rpcMethod: 'token',
    request: { url: 'api/token', auth: null, body: { username } },
  }
  try {
    const res = await fetch('api/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username }),
    })
    const body = await res.json().catch(() => ({}))
    Object.assign(entry, {
      status: res.status,
      ok: res.ok,
      durationMs: Math.round(performance.now() - started),
      response: { kind: 'json', json: body.access_token ? { ...body, access_token: `${body.access_token.slice(0, 12)}… (redacted)` } : body },
    })
    if (!res.ok || !body.access_token) {
      throw new Error(body.error_description || body.error || `HTTP ${res.status}`)
    }
    // Ignore a late response if the presenter already switched identity.
    if (selected.value !== username) return false
    token.value = body.access_token
    resetSession()
    return true
  } catch (e) {
    entry.status ??= 0
    entry.ok = false
    entry.durationMs ??= Math.round(performance.now() - started)
    entry.response ??= { kind: 'error', raw: String(e.message), json: null }
    if (selected.value === username) tokenError.value = `Token request failed: ${e.message}`
    return false
  } finally {
    logTraffic(entry)
    tokenLoading.value = false
  }
}

function useCustomToken (t) {
  token.value = t
  tokenError.value = null
  resetView()
}

const effectiveToken = computed(() => (selected.value === 'none' ? null : token.value))

function tokenFresh () {
  const exp = claims.value?.payload?.exp
  return Boolean(token.value) && (!exp || exp - Date.now() / 1000 > REFRESH_MARGIN_S)
}

// Personas get a token on demand; anonymous and custom tokens are sent as-is.
async function ensureToken () {
  if (!isPersona.value || !autoToken.value || tokenFresh()) return
  await generateToken()
}

async function ensureSession () {
  if (client.value.sessionId || client.value.serverInfo) return { ok: true }
  const init = await client.value.connect(effectiveToken.value)
  sessionId.value = client.value.sessionId
  return init
}

// Rejections from the gateway's JWT policy, as opposed to ABAC denials or tool errors.
function isAuthFailure (outcome) {
  const status = outcome.entry?.status
  if (status === 401) return true
  const msg = JSON.stringify(outcome.entry?.response?.json ?? outcome.entry?.response?.raw ?? '')
  return status === 400 && /jwt|token/i.test(msg)
}

async function callWithAuth (op) {
  await ensureToken()
  const attempt = async () => {
    const init = await ensureSession()
    return init.ok ? op() : init
  }
  let out = await attempt()
  if (!out.ok && isPersona.value && autoToken.value && isAuthFailure(out)) {
    if (await generateToken()) {
      notify(`Gateway rejected the token. Generated a new JWT for ${identityLabel.value} and retried.`)
      out = await attempt()
    }
  }
  return out
}

async function listTools () {
  listing.value = true
  runOutcome.value = null
  try {
    const out = await callWithAuth(() => client.value.listTools(effectiveToken.value))
    listOutcome.value = out
    tools.value = out.ok ? (out.result?.tools ?? []).slice().sort((a, b) => a.name.localeCompare(b.name)) : null
  } finally {
    listing.value = false
  }
}

async function runTool (name, args) {
  running.value = true
  try {
    runOutcome.value = await callWithAuth(() => client.value.callTool(name, args, effectiveToken.value))
  } finally {
    running.value = false
  }
}

function toggleTheme () {
  theme.global.name.value = theme.global.current.value.dark ? 'light' : 'dark'
}
</script>

<template>
  <v-app>
    <v-app-bar flat border="b" density="comfortable">
      <v-app-bar-title>
        <v-icon :icon="config?.icon ?? 'mdi-server-network'" class="mr-2" />
        {{ config?.title ?? 'MCP Gateway Demo' }}
      </v-app-bar-title>
      <template v-if="config && !showSetup && config.targets.length">
        <v-select
          v-if="config.targets.length > 1"
          :model-value="targetId"
          :items="config.targets"
          item-title="label"
          item-value="id"
          prepend-inner-icon="mdi-router-network"
          density="compact"
          variant="solo-filled"
          flat
          hide-details
          class="target-select mr-2 d-none d-sm-flex"
          @update:model-value="selectTarget"
        />
        <v-chip v-else class="mr-2 d-none d-sm-flex" variant="tonal" prepend-icon="mdi-router-network" :title="currentTarget?.url">{{ currentTarget?.label }}</v-chip>
      </template>
      <v-btn v-if="config?.configured" :icon="setupOpen ? 'mdi-close' : 'mdi-cog-outline'" variant="text" :title="setupOpen ? 'Back to demo' : 'Setup & diagnostics'" @click="setupOpen = !setupOpen" />
      <v-btn icon="mdi-theme-light-dark" variant="text" @click="toggleTheme" />
    </v-app-bar>

    <v-main>
      <v-container fluid class="pa-4" style="max-width: 1600px">
        <v-alert v-if="configError" type="error" class="mb-4">
          {{ configError }}
          <template #append><v-btn variant="text" :loading="configLoading" @click="loadConfig">Retry</v-btn></template>
        </v-alert>

        <SetupPage v-if="showSetup" :config="config" :reloading="configLoading" @reload="loadConfig" @close="setupOpen = false" />

        <v-row v-else-if="config">
          <v-col cols="12" md="4" lg="3">
            <IdentityPanel
              v-model:auto-token="autoToken"
              :identities="config.personas"
              :highlight-claims="config.highlightClaims"
              :expected-audience="config.expectedAudience"
              :selected="selected"
              :token="token"
              :claims="claims"
              :loading="tokenLoading"
              :error="tokenError"
              @update:selected="selectIdentity"
              @generate="generateToken"
              @use-custom="useCustomToken"
            />
          </v-col>
          <v-col cols="12" md="8" lg="9">
            <ToolsPanel
              :tools="tools"
              :list-outcome="listOutcome"
              :loading="listing"
              :running="running"
              :run-outcome="runOutcome"
              :identity-label="identityLabel"
              :session-id="sessionId"
              @list="listTools"
              @run="runTool"
            />
            <TrafficLog class="mt-4" :entries="traffic" @clear="traffic = []" />
          </v-col>
        </v-row>
      </v-container>
    </v-main>

    <v-snackbar v-model="notice.show" color="info" timeout="5000" location="bottom right">
      <v-icon icon="mdi-key-change" class="mr-2" />{{ notice.text }}
    </v-snackbar>
  </v-app>
</template>

<style>
.mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
.target-select { max-width: 280px; }
.code-block {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.78rem;
  line-height: 1.45;
  background: rgba(var(--v-theme-on-surface), 0.05);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.08);
  border-radius: 8px;
  padding: 10px 12px;
  max-height: 420px;
  overflow: auto;
  white-space: pre-wrap;
  word-break: break-word;
}
</style>
