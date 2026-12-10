<script setup>
import { computed } from 'vue'

const props = defineProps({
  outcome: { type: Object, required: true }, // { ok, result, error, rpcError, entry }
})

const accessDenied = computed(() => props.outcome.rpcError?.code === -32008)

const items = computed(() => (props.outcome.result?.content ?? []).map((c) => {
  if (c.type !== 'text') return c
  try { return { ...c, pretty: JSON.stringify(JSON.parse(c.text), null, 2) } } catch { return c }
}))
</script>

<template>
  <div>
    <div class="d-flex align-center mb-2 ga-2">
      <v-chip size="small" :color="outcome.entry.ok ? 'success' : 'error'" variant="tonal" label>
        HTTP {{ outcome.entry.status || '—' }}
      </v-chip>
      <v-chip size="small" variant="tonal" label>{{ outcome.entry.durationMs }} ms</v-chip>
      <v-chip v-if="outcome.result?.isError" size="small" color="warning" variant="tonal" label>tool reported an error</v-chip>
    </div>

    <v-alert
      v-if="!outcome.ok"
      :type="accessDenied ? 'warning' : 'error'"
      variant="tonal"
      density="compact"
      :icon="accessDenied ? 'mdi-shield-lock-outline' : undefined"
      :title="accessDenied ? 'Blocked by Attribute-Based Access Control' : undefined"
    >
      {{ outcome.error }}
    </v-alert>

    <template v-else>
      <div v-if="!items.length" class="text-body-2 text-medium-emphasis">Empty result.</div>
      <template v-for="(c, i) in items" :key="i">
        <pre v-if="c.type === 'text'" class="code-block">{{ c.pretty ?? c.text }}</pre>
        <v-img v-else-if="c.type === 'image'" :src="`data:${c.mimeType};base64,${c.data}`" max-height="320" class="my-2" />
        <pre v-else class="code-block">{{ JSON.stringify(c, null, 2) }}</pre>
      </template>
      <template v-if="outcome.result?.structuredContent">
        <div class="text-subtitle-2 mt-3 mb-1">structuredContent</div>
        <pre class="code-block">{{ JSON.stringify(outcome.result.structuredContent, null, 2) }}</pre>
      </template>
    </template>
  </div>
</template>
