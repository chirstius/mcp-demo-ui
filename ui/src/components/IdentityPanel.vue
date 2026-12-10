<script setup>
import { computed, onBeforeUnmount, ref } from 'vue'

const props = defineProps({
  identities: { type: Array, required: true },
  selected: { type: String, required: true },
  token: { type: String, default: null },
  claims: { type: Object, default: null },
  loading: Boolean,
  error: { type: String, default: null },
  autoToken: Boolean,
  highlightClaims: { type: Array, default: () => [] },
  expectedAudience: { type: String, default: '' },
})
const emit = defineEmits(['update:selected', 'update:autoToken', 'generate', 'use-custom'])

const customToken = ref('')
const showRaw = ref(false)
const copied = ref(false)

const now = ref(Date.now())
const timer = setInterval(() => { now.value = Date.now() }, 1000)
onBeforeUnmount(() => clearInterval(timer))

const options = computed(() => [
  { key: 'none', title: 'No credentials', subtitle: 'Call the gateway without a token', icon: 'mdi-incognito', color: 'grey' },
  ...props.identities.map((i) => ({
    key: i.username,
    title: i.label,
    subtitle: i.subtitle,
    tag: i.tag,
    color: i.color,
    initial: i.label[0].toUpperCase(),
  })),
  { key: 'custom', title: 'Custom JWT', subtitle: 'Paste any token (e.g. expired or tampered)', icon: 'mdi-pencil-lock-outline', color: 'grey' },
])

const expiresIn = computed(() => {
  const exp = props.claims?.payload?.exp
  if (!exp) return null
  return Math.round(exp - now.value / 1000)
})

const keyClaims = computed(() => {
  const p = props.claims?.payload
  if (!p) return []
  const aud = Array.isArray(p.aud) ? p.aud : [p.aud]
  const show = (v) => (v === undefined || v === null ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v))
  return [
    { label: 'user', value: p.preferred_username },
    ...props.highlightClaims.map((c) => ({ label: c, value: show(p[c]), highlight: true })),
    { label: 'aud', value: aud.filter(Boolean).join(', '), highlight: Boolean(props.expectedAudience) && aud.includes(props.expectedAudience) },
    { label: 'azp', value: p.azp },
    { label: 'iss', value: p.iss?.replace(/^https?:\/\//, '') },
  ]
})

function select (key) {
  emit('update:selected', key)
}

async function copyToken () {
  await navigator.clipboard.writeText(props.token)
  copied.value = true
  setTimeout(() => { copied.value = false }, 1500)
}
</script>

<template>
  <v-card>
    <v-card-title class="d-flex align-center">
      <v-icon icon="mdi-account-key-outline" class="mr-2" />
      Identity
    </v-card-title>
    <v-card-subtitle>Who is calling the MCP server?</v-card-subtitle>

    <v-list density="comfortable" class="py-1">
      <v-list-item
        v-for="opt in options"
        :key="opt.key"
        :active="opt.key === selected"
        color="primary"
        rounded="lg"
        class="mx-2 mb-1"
        @click="select(opt.key)"
      >
        <template #prepend>
          <v-avatar :color="opt.color" size="36" variant="tonal">
            <v-icon v-if="opt.icon" :icon="opt.icon" />
            <span v-else class="font-weight-bold">{{ opt.initial }}</span>
          </v-avatar>
        </template>
        <v-list-item-title>{{ opt.title }}</v-list-item-title>
        <v-list-item-subtitle>{{ opt.subtitle }}</v-list-item-subtitle>
        <template v-if="opt.tag" #append>
          <v-chip size="small" :color="opt.color" variant="tonal" label>{{ opt.tag }}</v-chip>
        </template>
      </v-list-item>
    </v-list>

    <v-divider />

    <v-card-text>
      <template v-if="selected === 'none'">
        <v-alert type="info" variant="tonal" density="compact" icon="mdi-shield-off-outline">
          Requests go out with no <code>Authorization</code> header.
        </v-alert>
      </template>

      <template v-else-if="selected === 'custom'">
        <v-textarea
          v-model="customToken"
          label="Paste a JWT"
          rows="3"
          auto-grow
          variant="outlined"
          density="compact"
          class="mono"
          hide-details
        />
        <v-btn class="mt-3" color="primary" block :disabled="!customToken.trim()" @click="emit('use-custom', customToken.trim())">
          Use this token
        </v-btn>
      </template>

      <template v-else>
        <v-btn color="primary" block :loading="loading" prepend-icon="mdi-key-chain-variant" @click="emit('generate')">
          {{ token ? 'Regenerate JWT' : 'Generate JWT' }}
        </v-btn>
        <v-switch
          :model-value="autoToken"
          color="primary"
          density="compact"
          hide-details
          class="mt-2"
          label="Auto token"
          @update:model-value="emit('update:autoToken', $event)"
        />
        <div class="text-caption text-medium-emphasis">
          {{ autoToken
            ? 'Mints a JWT on select, refreshes it before expiry, and retries once if the gateway rejects it.'
            : 'Off: expired or missing tokens are sent as-is, so the gateway rejection is visible.' }}
        </div>
      </template>

      <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mt-3">{{ error }}</v-alert>

      <template v-if="token && selected !== 'none'">
        <div class="d-flex align-center mt-4 mb-2">
          <span class="text-subtitle-2">Token</span>
          <v-spacer />
          <v-chip
            v-if="expiresIn !== null"
            size="small"
            :color="expiresIn > 60 ? 'success' : expiresIn > 0 ? 'warning' : 'error'"
            variant="tonal"
            prepend-icon="mdi-timer-outline"
          >
            {{ expiresIn > 0
              ? `expires in ${Math.floor(expiresIn / 60)}:${String(expiresIn % 60).padStart(2, '0')}`
              : (autoToken && selected !== 'custom' ? 'expired · renews on next call' : 'expired') }}
          </v-chip>
          <v-btn size="small" variant="text" :icon="copied ? 'mdi-check' : 'mdi-content-copy'" @click="copyToken" />
        </div>

        <v-table v-if="claims" density="compact" class="claims">
          <tbody>
            <tr v-for="c in keyClaims" :key="c.label">
              <td class="text-medium-emphasis mono">{{ c.label }}</td>
              <td class="mono" :class="{ 'font-weight-bold text-primary': c.highlight }">{{ c.value }}</td>
            </tr>
          </tbody>
        </v-table>
        <v-alert v-else type="warning" variant="tonal" density="compact">Not a decodable JWT. Sent as-is.</v-alert>

        <v-btn variant="text" size="small" class="mt-2 px-0" :append-icon="showRaw ? 'mdi-chevron-up' : 'mdi-chevron-down'" @click="showRaw = !showRaw">
          Full claims
        </v-btn>
        <v-expand-transition>
          <pre v-if="showRaw && claims" class="code-block">{{ JSON.stringify(claims, null, 2) }}</pre>
        </v-expand-transition>
      </template>
    </v-card-text>
  </v-card>
</template>

<style scoped>
.claims td { padding: 4px 8px !important; font-size: 0.8rem; word-break: break-all; }
.claims td:first-child { white-space: nowrap; word-break: normal; }
</style>
