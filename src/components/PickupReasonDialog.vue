<script setup lang="ts">
import { onMounted, ref, useId } from 'vue'

const props = defineProps<{
  title: string
  prompt: string
  description: string
  warning: string
  label: string
  placeholder: string
  backLabel: string
  busy: boolean
  needsStatusCheck: boolean
  error: string
}>()
const emit = defineEmits<{ close: []; submit: []; check: [] }>()
const reason = defineModel<string>({ required: true })
const id = useId()
const panel = ref<HTMLElement | null>(null)
const input = ref<HTMLTextAreaElement | null>(null)
const maxLength = 500

onMounted(() => input.value?.focus())

function close() {
  if (!props.busy) emit('close')
}

function handleKey(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    event.preventDefault()
    close()
  } else if (event.key === 'Tab') {
    const controls = panel.value?.querySelectorAll<HTMLElement>('textarea, button:not(:disabled)')
    if (!controls?.length) return
    const first = controls[0]
    const last = controls[controls.length - 1]
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last?.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first?.focus()
    }
  }
}
</script>

<template>
  <div class="reason-modal" @click.self="close">
    <section ref="panel" class="panel reason-dialog" role="dialog" aria-modal="true" :aria-labelledby="`${id}-title`" @keydown="handleKey">
      <h2 :id="`${id}-title`">{{ title }}</h2>
      <p>{{ prompt }}</p>
      <p>{{ description }}</p>
      <p class="warning">{{ warning }}</p>
      <form @submit.prevent="emit('submit')">
        <div class="field">
          <label :for="`${id}-reason`">{{ label }}</label>
          <textarea :id="`${id}-reason`" ref="input" v-model="reason" class="input" rows="4" :maxlength="maxLength"
            :readonly="busy" required :aria-describedby="`${id}-count`" :placeholder="placeholder" />
          <small :id="`${id}-count`">{{ reason.length }} / {{ maxLength }}</small>
        </div>
        <p v-if="error" class="reason-error" role="alert">{{ error }}</p>
        <p v-if="busy" role="status">{{ needsStatusCheck ? '예약 상태 확인 중...' : `${title} 처리 중...` }}</p>
        <div class="reason-actions">
          <button type="button" class="btn btn--secondary" :disabled="busy" @click="close">{{ backLabel }}</button>
          <button v-if="needsStatusCheck" type="button" class="btn" :disabled="busy" @click="emit('check')">예약 상태 확인</button>
          <button v-else type="submit" class="btn rejection-button" :disabled="busy || !reason.trim() || reason.length > maxLength">{{ title }}</button>
        </div>
      </form>
    </section>
  </div>
</template>

<style scoped>
.reason-modal { position: fixed; z-index: 80; inset: 0; display: grid; place-items: center; padding: 20px; background: rgb(48 34 28 / .55); }
.reason-dialog { width: min(460px, 100%); max-height: calc(100dvh - 40px); overflow: auto; }
.reason-dialog .field { margin: 18px 0; }
.reason-dialog textarea { min-height: 110px; padding: 10px 14px; resize: vertical; }
.reason-dialog small { justify-self: end; color: var(--muted); }
.reason-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; }
.warning, .reason-error { color: var(--error-text); font-weight: 700; }
.reason-error { background: var(--error); border-radius: 8px; padding: 12px; }
.btn.rejection-button { background: var(--error); border-color: var(--error-text); color: var(--error-text); }
</style>
