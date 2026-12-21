<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import PickupRejectionDetails from '../components/PickupRejectionDetails.vue'
import StatusBadge from '../components/StatusBadge.vue'
import { getPickupReservation, PickupReservationError, type PickupReservationDetail } from '../lib/pickupReservations'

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
const statusLabel = computed(() => ({
  PENDING_CONFIRMATION: '확인 대기', CONFIRMED: '예약 확정', COMPLETED: '수령 완료',
  CANCELLED: '예약 취소', REJECTED: '거절됨',
})[reservation.value?.status ?? 'PENDING_CONFIRMATION'])
const paymentStatusLabel = computed(() => {
  const status = reservation.value?.paymentStatus ?? reservation.value?.payment.status ?? 'READY'
  if (reservation.value?.status === 'REJECTED' && status === 'REFUNDED' && reservation.value.refundStatus !== 'COMPLETED') return null
  return { READY: '결제 준비', PAID: '결제 완료', FAILED: '결제 실패', REFUNDED: '환불 완료' }[status]
})
const canChat = computed(() =>
  reservation.value?.status === 'CONFIRMED' || reservation.value?.status === 'COMPLETED',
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

      <section class="progress-panel panel" aria-label="예약 진행 상태">
        <div class="step done"><span>1</span><strong>요청</strong></div>
        <div class="line" :class="{ done: reservation.status === 'CONFIRMED' || reservation.status === 'COMPLETED' }"></div>
        <div class="step" :class="{ done: reservation.status === 'CONFIRMED' || reservation.status === 'COMPLETED' }"><span>2</span><strong>약국 확정</strong></div>
        <div class="line" :class="{ done: reservation.status === 'COMPLETED' }"></div>
        <div class="step" :class="{ done: reservation.status === 'COMPLETED' }"><span>3</span><strong>수령 완료</strong></div>
      </section>

      <div class="detail-grid">
        <section class="panel stack">
          <h2 class="section-title">예약 정보</h2>
          <dl>
            <div><dt>예약자</dt><dd>{{ reservation.consumer.name }}</dd></div>
            <div><dt>처방전</dt><dd>{{ reservation.prescription.fileName }}</dd></div>
            <div><dt>픽업 시각</dt><dd>{{ formatDateTime(reservation.pickupAt) }}</dd></div>
            <div><dt>약국 주소</dt><dd>{{ reservation.pharmacy.address || '주소 정보 없음' }}</dd></div>
          </dl>
        </section>
        <section class="panel stack">
          <h2 class="section-title">결제·요청 정보</h2>
          <dl>
            <div><dt>예약금</dt><dd>{{ reservation.payment.amount.toLocaleString() }}원</dd></div>
            <div v-if="paymentStatusLabel"><dt>결제 상태</dt><dd>{{ paymentStatusLabel }}</dd></div>
            <div><dt>결제수단</dt><dd>카카오페이</dd></div>
            <div><dt>추가 요청</dt><dd>{{ reservation.requestMemo || '없음' }}</dd></div>
          </dl>
        </section>
      </div>

      <PickupRejectionDetails v-if="reservation.status === 'REJECTED'" class="panel rejection-panel" :reservation="reservation" :format-date-time="formatDateTime" />

      <div class="detail-actions">
        <RouterLink v-if="canChat" class="btn btn--secondary" :to="`/chat/${reservation.reservationId}`">약국과 채팅</RouterLink>
        <RouterLink class="btn btn--secondary" to="/reservations">예약 목록으로</RouterLink>
      </div>
    </template>
  </main>
</template>

<style scoped>
.rejection-panel { margin-top: 24px; }
.detail-heading { display:flex; align-items:start; justify-content:space-between; gap:24px; }
.progress-panel { display:flex; align-items:center; margin:36px 0 24px; }
.step { display:grid; justify-items:center; gap:7px; color:var(--muted); font-size:12px; text-align:center; }
.step span { display:grid; width:26px; height:26px; place-items:center; border-radius:50%; background:var(--disabled); }
.step.done { color:var(--text); }.step.done span { background:var(--brand); color:white; }
.line { flex:1; height:2px; margin:0 8px 24px; background:var(--border); }.line.done { background:var(--brand); }
.detail-grid { display:grid; grid-template-columns:1fr 1fr; gap:24px; }
dl { display:grid; gap:14px; margin:0; } dl div { display:grid; grid-template-columns:90px minmax(0,1fr); gap:14px; } dt { color:var(--muted); } dd { min-width:0; margin:0; font-weight:700; overflow-wrap:anywhere; }
.detail-actions, .empty-actions { display:flex; justify-content:flex-end; flex-wrap:wrap; gap:10px; margin-top:24px; }
.empty-actions { justify-content:center; }
@media (max-width:650px) { .detail-grid { grid-template-columns:1fr; } .detail-heading { align-items:start; flex-direction:column; } dl div { grid-template-columns:80px 1fr; } }
</style>
