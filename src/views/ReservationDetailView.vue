<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import PickupClosedChatLink from '../components/PickupClosedChatLink.vue'
import PickupCancelAction from '../components/PickupCancelAction.vue'
import PickupRejectionDetails from '../components/PickupRejectionDetails.vue'
import StatusBadge from '../components/StatusBadge.vue'
import { getPickupReservation, PickupReservationError, pickupReservationStatusLabel, type PickupCancellationResult, type PickupReservationDetail } from '../lib/pickupReservations'

const route = useRoute()
const reservation = ref<PickupReservationDetail | null>(null)
const loading = ref(true)
const error = ref('')
const errorStatus = ref<number | null>(null)
const retry = ref(0)

const uiStatus = computed<'pending' | 'confirmed' | 'completed' | 'failed'>(() => {
  if (!reservation.value) return 'failed'
  if (reservation.value.status === 'PENDING_CONFIRMATION') return 'pending'
  if (reservation.value.status === 'CONFIRMED') return 'confirmed'
  if (reservation.value.status === 'COMPLETED') return 'completed'
  return 'failed'
})
const cancellationNotice = ref('')
const statusLabel = computed(() => pickupReservationStatusLabel(
  reservation.value?.status ?? 'PENDING_CONFIRMATION', reservation.value?.cancelledBy,
))
function applyCancellation(result: PickupCancellationResult) {
  if (reservation.value?.reservationId === result.reservationId) reservation.value = { ...reservation.value, ...result }
}
const paymentStatusLabel = computed(() => {
  const status = reservation.value?.paymentStatus ?? reservation.value?.payment.status ?? 'READY'
  if ((reservation.value?.status === 'REJECTED' || reservation.value?.status === 'CANCELLED') && status === 'REFUNDED' && reservation.value.refundStatus !== 'COMPLETED') return null
  return { READY: '결제 준비', PAID: '결제 완료', FAILED: '결제 실패', REFUNDED: '환불 완료' }[status]
})
const canChat = computed(() =>
  reservation.value?.status === 'CONFIRMED',
)

function formatDateTime(value: string | null | undefined) {
  if (!value) return '-'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat('ko-KR', {
    year: 'numeric', month: 'long', day: 'numeric', weekday: 'short',
    hour: 'numeric', minute: '2-digit',
  }).format(date)
}

watch(
  [() => route.params.id, retry],
  async ([id], _previous, onCleanup) => {
    const reservationId = Number(id)
    reservation.value = null
    cancellationNotice.value = ''
    error.value = ''
    errorStatus.value = null
    if (!Number.isInteger(reservationId) || reservationId <= 0) {
      loading.value = false
      errorStatus.value = 404
      error.value = '올바르지 않은 예약 번호입니다.'
      return
    }

    const request = new AbortController()
    onCleanup(() => request.abort())
    loading.value = true
    try {
      const detail = await getPickupReservation(reservationId, request.signal)
      if (!request.signal.aborted) reservation.value = detail
    } catch (caught) {
      if (request.signal.aborted) return
      errorStatus.value = caught instanceof PickupReservationError ? caught.status : 0
      error.value = caught instanceof Error ? caught.message : '예약 정보를 불러오지 못했어요.'
    } finally {
      if (!request.signal.aborted) loading.value = false
    }
  },
  { immediate: true },
)
</script>

<template>
  <main class="page page--narrow">
    <section v-if="loading" class="empty-state" role="status">예약 정보를 불러오고 있어요.</section>
    <section v-else-if="!reservation" class="empty-state">
      <h1>{{ errorStatus === 403 ? '예약을 열 수 없어요' : '예약 정보를 찾을 수 없어요' }}</h1>
      <p role="alert">{{ error }}</p>
      <div class="empty-actions">
        <button v-if="errorStatus !== 403 && errorStatus !== 404" type="button" class="btn" @click="retry++">다시 시도</button>
        <RouterLink class="btn btn--secondary" to="/reservations">예약 목록으로</RouterLink>
      </div>
    </section>
    <template v-else>
      <div class="detail-heading">
        <div>
          <p class="eyebrow">예약 상세</p>
          <h1 class="page-title">{{ reservation.pharmacy.name }}</h1>
          <p class="page-lead">{{ formatDateTime(reservation.pickupAt) }} · {{ reservation.reservationNumber }}</p>
        </div>
        <StatusBadge :status="uiStatus" :label="statusLabel" />
      </div>

      <section v-if="reservation.status !== 'REJECTED' && reservation.status !== 'CANCELLED'" class="progress-panel panel" aria-label="예약 진행 상태">
        <div class="step done"><span>1</span><strong>요청</strong></div>
        <div class="line" :class="{ done: reservation.status === 'CONFIRMED' || reservation.status === 'COMPLETED' }"></div>
        <div class="step" :class="{ done: reservation.status === 'CONFIRMED' || reservation.status === 'COMPLETED' }"><span>2</span><strong>약국 확정</strong></div>
        <div class="line" :class="{ done: reservation.status === 'COMPLETED' }"></div>
        <div class="step" :class="{ done: reservation.status === 'COMPLETED' }"><span>3</span><strong>수령 완료</strong></div>
      </section>

      <div class="detail-grid">
        <section class="panel detail-card">
          <h2 class="section-title">예약 정보</h2>
          <dl class="visit-summary">
            <dt>{{ ['REJECTED', 'CANCELLED'].includes(reservation.status) ? '신청 픽업 시각' : '픽업 시각' }}</dt>
            <dd class="summary-value">{{ formatDateTime(reservation.pickupAt) }}</dd>
            <dt>약국 주소</dt>
            <dd>{{ reservation.pharmacy.address || '주소 정보 없음' }}</dd>
          </dl>
          <dl class="detail-fields">
            <div><dt>예약자</dt><dd>{{ reservation.consumer.name }}</dd></div>
            <div><dt>처방전</dt><dd>{{ reservation.prescription.fileName }}</dd></div>
          </dl>
        </section>
        <section class="panel detail-card">
          <h2 class="section-title">결제·요청 정보</h2>
          <dl class="payment-receipt">
            <div class="receipt-total">
              <dt>예약금</dt>
              <dd class="summary-value">{{ reservation.payment.amount.toLocaleString() }}원</dd>
            </div>
            <div v-if="paymentStatusLabel">
              <dt>결제 상태</dt>
              <dd><span class="payment-status">{{ paymentStatusLabel }}</span></dd>
            </div>
            <div v-if="reservation.status === 'COMPLETED' && reservation.additionalPaymentAmount != null">
              <dt>현장 결제 금액</dt><dd>{{ reservation.additionalPaymentAmount.toLocaleString('ko-KR') }}원</dd>
            </div>
            <div><dt>결제수단</dt><dd>카카오페이</dd></div>
          </dl>
          <dl class="request-note">
            <dt>추가 요청</dt>
            <dd>{{ reservation.requestMemo || '없음' }}</dd>
          </dl>
        </section>
      </div>

      <PickupRejectionDetails v-if="reservation.status === 'REJECTED' || reservation.status === 'CANCELLED'" class="panel rejection-panel" consumer-view :cancelled="reservation.status === 'CANCELLED'" :reservation="reservation" :format-date-time="formatDateTime" />

      <p v-if="cancellationNotice" role="status">{{ cancellationNotice }}</p>
      <div class="detail-actions">
        <PickupCancelAction :key="reservation.reservationId" :reservation="reservation" audience="consumer" :refresh="getPickupReservation"
          @cancelled="applyCancellation" @refreshed="reservation = $event" @notice="cancellationNotice = $event" />
        <RouterLink v-if="canChat" class="btn btn--secondary" :to="`/chat/${reservation.reservationId}`">약국과 채팅</RouterLink>
        <PickupClosedChatLink v-else-if="reservation.status === 'CANCELLED' || reservation.status === 'COMPLETED'" :reservation-id="reservation.reservationId" />
        <RouterLink class="btn btn--secondary" to="/reservations">예약 목록으로</RouterLink>
      </div>
    </template>
  </main>
</template>

<style scoped>
.rejection-panel { margin-top: 24px; }
.detail-heading + .detail-grid { margin-top: 28px; }
.detail-heading { display:flex; align-items:start; justify-content:space-between; gap:24px; }
.progress-panel { display:flex; align-items:center; margin:36px 0 24px; }
.step { display:grid; justify-items:center; gap:7px; color:var(--muted); font-size:12px; text-align:center; }
.step span { display:grid; width:26px; height:26px; place-items:center; border-radius:50%; background:var(--disabled); }
.step.done { color:var(--text); }.step.done span { background:var(--brand); color:white; }
.line { flex:1; height:2px; margin:0 8px 24px; background:var(--border); }.line.done { background:var(--brand); }
.detail-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 24px; }
.detail-card { display: grid; align-content: start; gap: 18px; min-width: 0; }
.detail-card h2 { margin: 0; }
.detail-card dl { display: grid; margin: 0; }
.detail-card dt { color: var(--muted); font-size: 13px; }
.detail-card dd { min-width: 0; margin: 0; overflow-wrap: anywhere; }
.visit-summary { gap: 4px; padding-left: 14px; border-left: 3px solid var(--border); }
.visit-summary dt:not(:first-child) { margin-top: 8px; }
.summary-value { font-size: clamp(19px, 2.2vw, 24px); font-weight: 750; line-height: 1.35; }
.detail-fields { gap: 8px; }
.detail-fields > div { display: grid; grid-template-columns: 62px minmax(0, 1fr); align-items: baseline; gap: 8px; }
.payment-receipt { gap: 7px; }
.payment-receipt > div { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: baseline; gap: 10px; }
.payment-receipt dd { text-align: right; }
.receipt-total { padding-bottom: 10px; border-bottom: 1px solid var(--border); }
.payment-status { display: inline-block; padding: 3px 9px; border-radius: 999px; background: var(--tinted); font-size: 13px; font-weight: 700; }
.request-note { gap: 4px; }
.request-note dd { color: var(--muted); white-space: pre-wrap; }
.detail-actions, .empty-actions { display:flex; justify-content:flex-end; flex-wrap:wrap; gap:10px; margin-top:24px; }
.empty-actions { justify-content:center; }
@media (max-width:650px) { .detail-grid { grid-template-columns:1fr; } .detail-heading { align-items:start; flex-direction:column; } }
</style>
