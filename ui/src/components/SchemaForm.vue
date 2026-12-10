<script setup>
// Renders a form from a tool's JSON Schema. Scalars and string arrays get real
// inputs; anything nested falls back to a JSON field.
import { computed } from 'vue'

const props = defineProps({
  schema: { type: Object, default: () => ({}) },
  modelValue: { type: Object, required: true },
})
const emit = defineEmits(['update:modelValue'])

const fields = computed(() => {
  const required = new Set(props.schema?.required ?? [])
  return Object.entries(props.schema?.properties ?? {}).map(([name, s]) => {
    let kind = 'json'
    if (s.enum) kind = 'enum'
    else if (s.type === 'string') kind = 'string'
    else if (s.type === 'integer' || s.type === 'number') kind = 'number'
    else if (s.type === 'boolean') kind = 'boolean'
    else if (s.type === 'array' && s.items?.type === 'string') kind = 'string-array'
    return { name, kind, schema: s, required: required.has(name) }
  }).sort((a, b) => Number(b.required) - Number(a.required))
})

function set (name, value) {
  emit('update:modelValue', { ...props.modelValue, [name]: value })
}

function label (f) {
  return f.required ? `${f.name} *` : f.name
}
</script>

<template>
  <div v-if="!fields.length" class="text-body-2 text-medium-emphasis">This tool takes no arguments.</div>
  <div v-for="f in fields" :key="f.name" class="mb-1">
    <v-select
      v-if="f.kind === 'enum'"
      :label="label(f)"
      :items="f.schema.enum"
      :model-value="modelValue[f.name]"
      :hint="f.schema.description"
      persistent-hint
      clearable
      variant="outlined"
      density="compact"
      @update:model-value="set(f.name, $event)"
    />
    <v-text-field
      v-else-if="f.kind === 'string'"
      :label="label(f)"
      :model-value="modelValue[f.name]"
      :hint="f.schema.description"
      persistent-hint
      variant="outlined"
      density="compact"
      @update:model-value="set(f.name, $event)"
    />
    <v-text-field
      v-else-if="f.kind === 'number'"
      type="number"
      :label="label(f)"
      :model-value="modelValue[f.name]"
      :hint="f.schema.description"
      persistent-hint
      variant="outlined"
      density="compact"
      @update:model-value="set(f.name, $event === '' ? undefined : Number($event))"
    />
    <v-switch
      v-else-if="f.kind === 'boolean'"
      :label="label(f)"
      :model-value="modelValue[f.name] ?? false"
      :hint="f.schema.description"
      persistent-hint
      color="primary"
      density="compact"
      @update:model-value="set(f.name, $event)"
    />
    <v-combobox
      v-else-if="f.kind === 'string-array'"
      :label="label(f)"
      :model-value="modelValue[f.name] ?? []"
      :hint="f.schema.description"
      persistent-hint
      multiple
      chips
      closable-chips
      variant="outlined"
      density="compact"
      @update:model-value="set(f.name, $event)"
    />
    <v-textarea
      v-else
      :label="`${label(f)} (JSON)`"
      :model-value="modelValue[f.name] === undefined ? '' : JSON.stringify(modelValue[f.name])"
      :hint="f.schema.description"
      persistent-hint
      rows="2"
      auto-grow
      variant="outlined"
      density="compact"
      class="mono"
      @update:model-value="(v) => { try { set(f.name, v ? JSON.parse(v) : undefined) } catch { /* keep typing */ } }"
    />
  </div>
</template>
