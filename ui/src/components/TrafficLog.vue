<script setup>
defineProps({
  entries: { type: Array, required: true },
})
defineEmits(['clear'])

function statusColor (e) {
  if (!e.ok) return 'error'
  if (e.response.json?.error) return 'warning'
  return 'success'
}

// Collapse embedded data URIs (tool icons etc.) so the interesting fields stay readable.
function pretty (obj) {
  return JSON.stringify(obj, (k, v) => (typeof v === 'string' && v.startsWith('data:') && v.length > 80
    ? `${v.slice(0, v.indexOf(',') + 1)}… (${v.length} chars)`
    : v), 2)
}

function fmtTime (d) {
  return d.toLocaleTimeString([], { hour12: false })
}
</script>

<template>
  <v-card>
    <v-card-title class="d-flex align-center">
      <v-icon icon="mdi-swap-vertical" class="mr-2" />
      Gateway traffic
      <v-chip size="small" class="ml-2" variant="tonal">{{ entries.length }}</v-chip>
      <v-spacer />
      <v-btn size="small" variant="text" prepend-icon="mdi-delete-sweep-outline" :disabled="!entries.length" @click="$emit('clear')">Clear</v-btn>
    </v-card-title>
    <v-card-subtitle>Token requests and every MCP exchange with the gateway, newest first. Tokens are truncated.</v-card-subtitle>

    <v-card-text>
      <div v-if="!entries.length" class="text-body-2 text-medium-emphasis">No requests yet.</div>
      <v-expansion-panels v-else variant="accordion">
        <v-expansion-panel v-for="e in entries" :key="e.id">
          <v-expansion-panel-title>
            <div class="d-flex align-center ga-2 w-100 overflow-hidden">
              <span class="text-caption text-medium-emphasis mono">{{ fmtTime(e.time) }}</span>
              <v-chip size="x-small" :color="statusColor(e)" variant="flat" label class="mono">{{ e.status || 'ERR' }}</v-chip>
              <template v-if="e.kind === 'token'">
                <v-icon icon="mdi-key-chain-variant" size="small" color="primary" />
                <span class="mono text-body-2 text-truncate">JWT for {{ e.request.body.username }}</span>
              </template>
              <template v-else>
                <span class="mono text-body-2 text-truncate">{{ e.rpcMethod }}</span>
                <span v-if="e.request.body.params?.name" class="mono text-body-2 text-medium-emphasis text-truncate">· {{ e.request.body.params.name }}</span>
              </template>
              <v-spacer />
              <v-icon v-if="!e.request.auth && e.kind !== 'token'" icon="mdi-lock-open-variant-outline" size="small" color="grey" title="no Authorization header" />
              <span class="text-caption text-medium-emphasis">{{ e.durationMs }} ms</span>
            </div>
          </v-expansion-panel-title>
          <v-expansion-panel-text>
            <div class="text-subtitle-2 mb-1">Request</div>
            <pre class="code-block">POST {{ e.request.url }}
Authorization: {{ e.request.auth ?? '(none)' }}{{ e.request.sessionId ? `\nMcp-Session-Id: ${e.request.sessionId}` : '' }}

{{ pretty(e.request.body) }}</pre>
            <div class="text-subtitle-2 mt-3 mb-1">Response · {{ e.response.kind }}</div>
            <pre class="code-block">{{ e.response.json ? pretty(e.response.json) : (e.response.raw || '(empty body)') }}</pre>
          </v-expansion-panel-text>
        </v-expansion-panel>
      </v-expansion-panels>
    </v-card-text>
  </v-card>
</template>
