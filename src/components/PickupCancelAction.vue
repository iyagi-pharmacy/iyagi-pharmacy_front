<script setup lang="ts" generic="T extends { reservationId: number; status: PickupReservationStatus }">
import { nextTick, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import {
  cancelPickupReservation,
  PickupReservationError,
  type PickupCancellationResult,
  type PickupReservationStatus,
} from '../lib/pickupReservations'
import PickupReasonDialog from './PickupReasonDialog.vue'

const props = defineProps<{
  reservation: T
  audience: 'consumer' | 'staff'
  disabled?: boolean
  refresh: (id: number, signal: AbortSignal) => Promise<T>
}>()
const emit = defineEmits<{
  cancelled: [PickupCancellationResult]
  refreshed: [T]
  notice: [string]
  locked: [boolean]
}>()
const router = useRouter()
const route = useRoute()
const open = ref(false)
const busy = ref(false)
const pendingCheck = ref(false)
const reason = ref('')
const error = ref('')
const trigger = ref<HTMLButtonElement | null>(null)
const conflictMessage = '예약 상태가 변경되어 취소할 수 없습니다.'

function allowed(status: PickupReservationStatus) {
  return status === (props.audience === 'consumer' ? 'PENDING_CONFIRMATION' : 'CONFIRMED')
}

async function expiredSession() {
  useAuthStore().clearSession()
  await router.replace({ name: 'login', query: { redirect: route.fullPath, reason: 'session-expired' } })
}

async function refreshStatus(id: number, conflict: boolean) {
  pendingCheck.value = true
  try {
    const detail = await props.refresh(id, AbortSignal.timeout(15000))
    if (props.reservation.reservationId !== id) return
    emit('refreshed', detail)
    pendingCheck.value = false
    if (conflict) emit('notice', conflictMessage)
    if (!allowed(detail.status)) {
      open.value = false
      reason.value = ''
    } else {
      error.value = conflict ? conflictMessage : '예약 상태를 확인했어요. 취소 사유를 확인한 뒤 다시 시도해주세요.'
    }
  } catch (caught) {
    if (props.reservation.reservationId !== id) return
    if (caught instanceof PickupReservationError && caught.status === 401) await expiredSession()
    else error.value = conflict
      ? `${conflictMessage} 최신 정보를 다시 확인해주세요.`
      : '예약 상태를 확인하지 못했어요. 상태를 다시 확인해주세요.'
  }
}

function setBusy(value: boolean) {
  busy.value = value
  emit('locked', value || pendingCheck.value)
}

async function submit() {
  const { reservationId, status } = props.reservation
  if (!allowed(status) || props.disabled || busy.value || pendingCheck.value || !reason.value.trim() || reason.value.length > 500) return
  const signal = AbortSignal.timeout(15000)
  setBusy(true)
  error.value = ''
  emit('notice', '')
  try {
    const result = await cancelPickupReservation(reservationId, reason.value.trim(), props.audience, signal)
    if (props.reservation.reservationId !== reservationId) return
    emit('cancelled', result)
    open.value = false
    reason.value = ''
    try {
      const detail = await props.refresh(reservationId, AbortSignal.timeout(15000))
      if (props.reservation.reservationId === reservationId && detail.status === 'CANCELLED') emit('refreshed', { ...result, ...detail })
    } catch (caught) {
      if (props.reservation.reservationId !== reservationId) return
      if (caught instanceof PickupReservationError && caught.status === 401) await expiredSession()
      else emit('notice', '예약은 취소됐어요. 최신 환불 정보는 상세 화면을 다시 열어 확인해주세요.')
    }
  } catch (caught) {
    if (props.reservation.reservationId !== reservationId) return
    const status = caught instanceof PickupReservationError ? caught.status : null
    if (status === 401) await expiredSession()
    else if (signal.aborted || status === null || [200, 408, 409, 504].includes(status)) await refreshStatus(reservationId, status === 409)
    else if (status === 403) error.value = '예약을 취소할 권한이 없습니다.'
    else if (status === 404) error.value = '예약 정보를 찾을 수 없습니다.'
    else if (status >= 500) error.value = '서버 오류로 예약 취소를 처리하지 못했어요.'
    else error.value = caught instanceof Error ? caught.message : '예약을 취소하지 못했어요.'
  } finally {
    setBusy(false)
  }
}

async function recheck() {
  if (busy.value) return
  setBusy(true)
  try {
    await refreshStatus(props.reservation.reservationId, false)
  } finally {
    setBusy(false)
  }
}

async function close() {
  open.value = false
  await nextTick()
  trigger.value?.focus()
}
</script>

<template>
  <button v-if="allowed(reservation.status)" ref="trigger" type="button" class="btn btn--secondary cancel-trigger"
    :disabled="disabled || busy" @click="open = true">예약 취소</button>
  <PickupReasonDialog v-if="open" v-model="reason"
    title="예약 취소" label="취소 사유" back-label="돌아가기"
    :prompt="audience === 'staff' ? '확정된 예약을 취소하시겠습니까?' : '예약을 취소하시겠습니까?'"
    :description="`예약을 취소하면 ${audience === 'staff' ? '고객' : '약국'}에게 취소 사유가 전달되며 예약금 5,000원이 자동 환불됩니다.`"
    warning="취소 후에는 예약을 복구하거나 사유를 수정할 수 없습니다."
    :placeholder="audience === 'staff' ? '고객에게 전달할 취소 사유를 입력해주세요.' : '예약을 취소하는 사유를 입력해주세요.'"
    :busy="busy" :needs-status-check="pendingCheck" :error="error"
    @close="close" @submit="submit" @check="recheck" />
</template>

<style scoped>
.btn.cancel-trigger { background: var(--error); border-color: var(--error-text); color: var(--error-text); }
</style>
