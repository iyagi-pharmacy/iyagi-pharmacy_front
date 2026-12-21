<script setup lang="ts">
import { computed, onUnmounted, ref, useId, watch } from 'vue'
import { updateStaffPickupRequestMemo } from '../lib/pickupReservations'

const props = defineProps<{ reservationId: number; memo?: string | null; canEdit: boolean }>()
const emit = defineEmits<{ saved: [requestMemo: string | null] }>()
const saving = ref(false)
const draft = ref(props.memo ?? '')
const dirty = computed(() => draft.value !== (props.memo ?? ''))
const error = ref('')
const status = ref('')
const id = useId()
const controller = new AbortController()

onUnmounted(() => controller.abort())

watch(() => props.memo, (memo, previous) => {
  if (draft.value === (previous ?? '')) draft.value = memo ?? ''
})

function resetMemo() {
  draft.value = props.memo ?? ''
  error.value = ''
  status.value = ''
}

async function save() {
  if (!props.canEdit || saving.value || !dirty.value) return
  saving.value = true
  error.value = ''
  try {
    const result = await updateStaffPickupRequestMemo(props.reservationId, draft.value, controller.signal)
    if (controller.signal.aborted) return
    draft.value = result.requestMemo ?? ''
    emit('saved', result.requestMemo)
    status.value = '추가 요청 메모를 저장했어요.'
  } catch (caught) {
    if (!controller.signal.aborted) error.value = caught instanceof Error ? caught.message : '메모를 저장하지 못했어요.'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <section class="panel request-memo" :aria-labelledby="`${id}-heading`">
    <header>
      <h2 :id="`${id}-heading`">추가 요청 메모</h2>
    </header>
    <p v-if="!canEdit" class="memo-text">{{ memo?.trim() ? memo : '추가 요청이 없어요.' }}</p>
    <form v-else @submit.prevent="save">
      <label class="sr-only" :for="`${id}-input`">추가 요청 메모</label>
      <textarea :id="`${id}-input`" v-model="draft" class="input" rows="5" placeholder="추가 요청을 입력하세요." :readonly="saving" @input="status = ''" />
      <p v-if="error" class="memo-error" role="alert">{{ error }}</p>
      <div class="memo-actions">
        <button type="button" class="btn btn--secondary memo-reset" aria-label="메모 되돌리기"
          title="메모 되돌리기" :disabled="saving || !dirty" @click="resetMemo">
          <span class="undo-icon" aria-hidden="true"></span>
        </button>
        <button type="submit" class="btn" :disabled="saving || !dirty">{{ saving ? '저장 중…' : '저장' }}</button>
      </div>
    </form>
    <p v-if="status" class="memo-status" role="status">{{ status }}</p>
  </section>
</template>

<style scoped>
.request-memo { display: grid; gap: 8px; padding: 14px 16px; }
.request-memo header { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.request-memo h2 { margin: 0; font-size: 16px; }
.request-memo form { display: grid; gap: 8px; }
.request-memo textarea { width: 100%; min-height: 76px; padding: 8px 10px; resize: vertical; }
.request-memo p { margin: 0; }
.memo-text { color: var(--muted); white-space: pre-wrap; overflow-wrap: anywhere; }
.memo-actions { display: flex; flex-wrap: wrap; justify-content: end; gap: 8px; }
.btn.memo-reset {
  display: inline-grid;
  width: 42px;
  min-height: 42px;
  padding: 0;
  place-items: center;
  border-color: var(--border);
  border-radius: 12px;
  background: var(--tinted);
  color: var(--brand);
}
.btn.memo-reset:disabled { background: var(--raised); color: var(--muted); }
.btn.memo-reset:not(:disabled):hover { border-color: var(--brand); }
.undo-icon {
  position: relative;
  display: block;
  width: 15px;
  height: 15px;
  border: 1.5px solid currentColor;
  border-left-color: transparent;
  border-radius: 50%;
}
.undo-icon::after {
  content: '';
  position: absolute;
  top: 0;
  left: -1px;
  width: 5px;
  height: 5px;
  border-bottom: 1.5px solid currentColor;
  border-left: 1.5px solid currentColor;
  border-radius: 1px;
  transform: rotate(-12deg);
}
.memo-error { color: var(--error-text); }
.memo-status { color: var(--success-text); font-size: 13px; }
</style>
