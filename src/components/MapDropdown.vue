<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'

type Option = { code: string; name: string; detail?: string; status?: string; color?: string }

const props = defineProps<{ id: string; label: string; options: Option[]; disabled?: boolean }>()
const model = defineModel<string>({ required: true })
const dropdown = ref<HTMLElement>()
const open = ref(false)
const activeIndex = ref(0)
const choices = computed<Option[]>(() => [{ code: '', name: props.label }, ...props.options])
const selected = computed(() => choices.value.find(({ code }) => code === model.value))
const listId = computed(() => `${props.id}-options`)

function show() {
  if (props.disabled) return
  activeIndex.value = Math.max(
    0,
    choices.value.findIndex(({ code }) => code === model.value),
  )
  open.value = true
  scrollActiveOption()
}

function scrollActiveOption() {
  void nextTick(() => {
    dropdown.value?.querySelector('[data-active="true"]')?.scrollIntoView?.({ block: 'nearest' })
  })
}

function choose(option: Option) {
  model.value = option.code
  open.value = false
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    if (!open.value) {
      show()
      return
    }
    const offset = event.key === 'ArrowDown' ? 1 : -1
    activeIndex.value = Math.min(choices.value.length - 1, Math.max(0, activeIndex.value + offset))
    scrollActiveOption()
  } else if (open.value && (event.key === 'Enter' || event.key === ' ')) {
    event.preventDefault()
    const option = choices.value[activeIndex.value]
    if (option) choose(option)
  } else if (open.value && event.key === 'Escape') {
    event.preventDefault()
    open.value = false
  }
}

function closeOutside(event: PointerEvent) {
  if (event.target instanceof Node && !dropdown.value?.contains(event.target)) open.value = false
}

onMounted(() => document.addEventListener('pointerdown', closeOutside))
onUnmounted(() => document.removeEventListener('pointerdown', closeOutside))
</script>

<template>
  <div ref="dropdown" class="map-dropdown">
    <button
      :id="id"
      type="button"
      class="input dropdown-trigger"
      role="combobox"
      :disabled="disabled"
      :aria-label="label"
      :aria-expanded="open"
      :aria-controls="open ? listId : undefined"
      :aria-activedescendant="open ? `${listId}-${activeIndex}` : undefined"
      @click="open ? (open = false) : show()"
      @keydown="onKeydown"
      @blur="open = false"
    >
      <span>{{ selected?.name ?? label }}</span>
    </button>
    <ul
      v-if="open && !disabled"
      :id="listId"
      class="dropdown-options"
      role="listbox"
      :aria-label="label"
    >
      <li
        v-for="(option, index) in choices"
        :id="`${listId}-${index}`"
        :key="option.code"
        role="option"
        :aria-selected="option.code === model"
        :data-active="index === activeIndex"
        :data-code="option.code"
        @pointermove="activeIndex = index"
        @mousedown.prevent
        @click="choose(option)"
      >
        <span class="option-label">
          <strong>{{ option.name }}</strong>
          <small v-if="option.detail">{{ option.detail }}</small>
        </span>
        <span v-if="option.status" class="option-status">
          <i :style="{ backgroundColor: option.color }" aria-hidden="true"></i>
          {{ option.status }}
        </span>
        <span v-else-if="option.code === model" class="option-check" aria-hidden="true">✓</span>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.map-dropdown {
  position: relative;
  min-width: 0;
}
.dropdown-trigger {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-height: 42px;
  padding-inline: 12px;
  border-radius: 10px;
  color: var(--text);
  font-size: 13px;
  font-weight: 650;
  text-align: start;
  cursor: pointer;
}
.dropdown-trigger span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dropdown-trigger::after {
  content: '';
  flex: 0 0 7px;
  height: 7px;
  border: solid var(--muted);
  border-width: 0 1.5px 1.5px 0;
  transform: translateY(-2px) rotate(45deg);
}
.dropdown-trigger[aria-expanded='true']::after {
  transform: translateY(2px) rotate(225deg);
}
.dropdown-trigger:disabled {
  background: var(--disabled);
  color: var(--muted);
  cursor: default;
}
.dropdown-options {
  position: absolute;
  z-index: 3;
  inset: calc(100% + 6px) auto auto 0;
  width: var(--dropdown-width, max(100%, 152px));
  max-height: var(--dropdown-height, min(240px, 45vh));
  overflow: auto;
  overscroll-behavior: contain;
  margin: 0;
  padding: 5px;
  list-style: none;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--raised);
  box-shadow: var(--shadow);
}
.dropdown-options li {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-height: 36px;
  padding: 7px 9px;
  border-radius: 7px;
  cursor: pointer;
  font-size: 13px;
}
.dropdown-options li[aria-selected='true'] {
  background: var(--pending);
}
.dropdown-options li[data-active='true'] {
  outline: 1px solid var(--border);
  outline-offset: -1px;
  background: var(--tinted);
}
.option-label {
  display: grid;
  overflow-wrap: anywhere;
}
.option-label small,
.option-status {
  color: var(--muted);
  font-size: 11px;
}
.option-status {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}
.option-status i {
  width: 7px;
  height: 7px;
  border-radius: 50%;
}
.option-check {
  color: var(--brand);
}
</style>
