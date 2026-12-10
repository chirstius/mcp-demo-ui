<script setup>
import { computed, ref, watch } from 'vue'
import SchemaForm from './SchemaForm.vue'
import ResultView from './ResultView.vue'

const props = defineProps({
  tools: { type: Array, default: null }, // null = not listed yet
  listOutcome: { type: Object, default: null },
  loading: Boolean,
  running: Boolean,
  runOutcome: { type: Object, default: null },
  identityLabel: { type: String, required: true },
  sessionId: { type: String, default: null },
})
const emit = defineEmits(['list', 'run'])

const search = ref('')
const selectedName = ref(null)
const args = ref({})
const mode = ref('form')
const rawArgs = ref('{}')
const rawError = ref(null)

const filtered = computed(() => {
  const q = search.value.trim().toLowerCase()
  return (props.tools ?? []).filter((t) => !q || t.name.toLowerCase().includes(q) || t.description?.toLowerCase().includes(q))
})
const selected = computed(() => props.tools?.find((t) => t.name === selectedName.value) ?? null)

// A fresh listing (e.g. after switching identity) may no longer include the selected tool.
watch(() => props.tools, () => {
  if (selectedName.value && !selected.value) selectedName.value = null
})
watch(selectedName, () => {
  args.value = {}
  rawArgs.value = '{}'
  rawError.value = null
})
watch(mode, (m) => {
  if (m === 'json') rawArgs.value = JSON.stringify(clean(args.value), null, 2)
})

function clean (obj) {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined && v !== '' && !(Array.isArray(v) && !v.length)))
}

function run () {
  let payload
  if (mode.value === 'json') {
    try { payload = JSON.parse(rawArgs.value || '{}'); rawError.value = null } catch (e) { rawError.value = e.message; return }
  } else {
    payload = clean(args.value)
  }
  emit('run', selected.value.name, payload)
}

function verb (name) {
  return name.split('_')[0]
}
const verbColor = { get: 'blue', list: 'cyan', search: 'teal', add: 'orange', update: 'deep-orange', create: 'red' }
</script>

<template>
  <v-card>
    <v-card-title class="d-flex align-center flex-wrap ga-2">
      <v-icon icon="mdi-tools" />
      Tools
      <v-chip v-if="tools" size="small" variant="tonal">{{ tools.length }}</v-chip>
      <v-chip v-if="sessionId" size="small" variant="outlined" prepend-icon="mdi-link-variant" class="mono" :title="sessionId">session {{ sessionId.slice(0, 8) }}</v-chip>
      <v-spacer />
      <v-btn color="primary" :loading="loading" prepend-icon="mdi-format-list-bulleted" @click="emit('list')">
        List tools as {{ identityLabel }}
      </v-btn>
    </v-card-title>

    <v-card-text>
      <v-alert v-if="listOutcome && !listOutcome.ok" type="error" variant="tonal" class="mb-4" icon="mdi-shield-alert-outline" title="Gateway rejected the request">
        {{ listOutcome.error }}
      </v-alert>

      <div v-if="tools === null && !listOutcome" class="text-center py-10 text-medium-emphasis">
        <v-icon icon="mdi-gesture-tap-button" size="48" class="mb-2" />
        <div>Pick an identity, then list tools to see what the gateway exposes to that caller.</div>
      </div>

      <v-row v-else-if="tools" dense>
        <v-col cols="12" md="5">
          <v-text-field v-model="search" prepend-inner-icon="mdi-magnify" placeholder="Filter tools" variant="outlined" density="compact" hide-details clearable class="mb-2" />
          <div v-if="!tools.length" class="text-body-2 text-medium-emphasis pa-4 text-center">
            <v-icon icon="mdi-lock-outline" class="mb-1" /><br>
            No tools are visible to this caller.
          </div>
          <v-list v-else density="compact" class="tool-list" nav>
            <v-list-item
              v-for="t in filtered"
              :key="t.name"
              :active="t.name === selectedName"
              color="primary"
              @click="selectedName = t.name"
            >
              <v-list-item-title class="mono text-body-2">{{ t.name }}</v-list-item-title>
              <template #append>
                <v-chip size="x-small" :color="verbColor[verb(t.name)] ?? 'grey'" variant="tonal" label>{{ verb(t.name) }}</v-chip>
              </template>
            </v-list-item>
          </v-list>
        </v-col>

        <v-col cols="12" md="7">
          <div v-if="!selected" class="text-center py-10 text-medium-emphasis">Select a tool to run it.</div>
          <template v-else>
            <div class="mono text-h6">{{ selected.name }}</div>
            <div class="text-body-2 text-medium-emphasis mb-3">{{ selected.description }}</div>

            <v-btn-toggle v-model="mode" mandatory density="compact" variant="outlined" divided class="mb-3">
              <v-btn value="form" size="small">Form</v-btn>
              <v-btn value="json" size="small">JSON</v-btn>
            </v-btn-toggle>

            <SchemaForm v-if="mode === 'form'" v-model="args" :schema="selected.inputSchema" />
            <v-textarea
              v-else
              v-model="rawArgs"
              label="arguments"
              rows="5"
              auto-grow
              variant="outlined"
              density="compact"
              class="mono"
              :error-messages="rawError ?? undefined"
            />

            <v-btn color="primary" class="mt-2" :loading="running" prepend-icon="mdi-play" @click="run">
              Run as {{ identityLabel }}
            </v-btn>

            <template v-if="runOutcome">
              <v-divider class="my-4" />
              <ResultView :outcome="runOutcome" />
            </template>
          </template>
        </v-col>
      </v-row>
    </v-card-text>
  </v-card>
</template>

<style scoped>
.tool-list { max-height: 520px; overflow-y: auto; }
</style>
