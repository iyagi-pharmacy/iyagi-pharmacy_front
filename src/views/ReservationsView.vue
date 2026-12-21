<script setup lang="ts">
import { ref, watch } from 'vue'
import StatusBadge from '../components/StatusBadge.vue'
import { getPickupReservations, pickupReservationStatusLabel, type PickupReservationListItem, type PickupReservationStatus } from '../lib/pickupReservations'

const filters: { value: 'ALL' | PickupReservationStatus; label: string }[] = [
  { value: 'ALL', label: '전체' },
  { value: 'PENDING_CONFIRMATION', label: '확인 대기' },
  { value: 'CONFIRMED', label: '예약 확정' },
  { value: 'COMPLETED', label: '수령 완료' },
  { value: 'CANCELLED', label: '예약 취소' },
  { value: 'REJECTED', label: '거절됨' },
]
const filter = ref<(typeof filters)[number]['value']>('ALL')
const items = ref<PickupReservationListItem[]>([])
const loading = ref(false)
const error = ref('')
const retry = ref(0)

function uiStatus(status: PickupReservationStatus) {
  if (status === 'PENDING_CONFIRMATION') return 'pending' as const
  if (status === 'CONFIRMED') return 'confirmed' as const
  if (status === 'COMPLETED') return 'completed' as const
  return 'failed' as const
}
function formatDateTime(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat('ko-KR', {
    month:'long', day:'numeric', weekday:'short', hour:'numeric', minute:'2-digit',
  }).format(date)
}

watch([filter, retry], async ([status], _previous, onCleanup) => {
  const request = new AbortController()
  onCleanup(() => request.abort())
  loading.value = true
  error.value = ''
  try {
    const page = await getPickupReservations({
      status: status === 'ALL' ? undefined : status,
      page: 0,
      size: 50,
    }, request.signal)
    if (!request.signal.aborted) items.value = page.content
  } catch (caught) {
    if (!request.signal.aborted) error.value = caught instanceof Error ? caught.message : '예약 목록을 불러오지 못했어요.'
  } finally {
    if (!request.signal.aborted) loading.value = false
  }
}, { immediate:true })
</script>

<template>
  <main class="page page--narrow">
    <p class="eyebrow">내 예약</p>
    <h1 class="page-title">내 약국 예약</h1>
    <p class="page-lead">신청한 픽업 예약의 진행 상태와 지난 기록을 확인하세요.</p>
    <RouterLink class="btn btn--secondary chat-list-link" :to="{ name: 'pickup-chat-rooms' }">예약 채팅</RouterLink>
    <div class="filters" role="group" aria-label="예약 상태 필터">
      <button v-for="item in filters" :key="item.value" :class="{ active:filter === item.value }" @click="filter = item.value">{{ item.label }}</button>
    </div>
    <section v-if="loading" class="empty-state" role="status">예약 목록을 불러오고 있어요.</section>
    <section v-else-if="error" class="empty-state">
      <p role="alert">{{ error }}</p><button class="btn" type="button" @click="retry++">다시 시도</button>
    </section>
    <section v-else-if="!items.length" class="empty-state">
      <h2>해당 상태의 예약이 없어요</h2><p>제휴 약국에서 처방약 픽업을 신청해 보세요.</p><RouterLink class="btn" to="/pharmacies">약국 찾기</RouterLink>
    </section>
    <section v-else class="reservation-list">
      <RouterLink
        v-for="item in items"
        :key="item.reservationId"
        class="reservation-row"
        :data-status="item.status"
        :to="`/reservations/${item.reservationId}`"
      >
        <div class="reservation-summary">
          <strong>{{ item.pharmacyName }}</strong>
          <small class="reservation-meta">{{ formatDateTime(item.pickupAt) }} · {{ item.reservationNumber }}</small>
        </div>
        <div v-if="item.status === 'REJECTED' && item.statusReason" class="row-note row-note--rejected">
          <small>거절 사유</small>
          <span class="note-text">{{ item.statusReason }}</span>
        </div>
        <div v-else-if="item.status === 'CANCELLED'" class="row-note">
          <small>취소 사유</small>
          <span class="note-text">{{ item.statusReason?.trim() || '정보 없음' }}</span>
        </div>
        <div v-else-if="!['REJECTED', 'CANCELLED'].includes(item.status)" class="row-note">
          <small>요청 메모</small>
          <span class="note-text">{{ item.requestMemo?.trim() || '없음' }}</span>
          <span v-if="item.status === 'COMPLETED' && item.additionalPaymentAmount != null" class="row-payment">
            현장 결제 금액 <strong>{{ item.additionalPaymentAmount.toLocaleString('ko-KR') }}원</strong>
          </span>
        </div>
        <StatusBadge class="row-status" :status="uiStatus(item.status)" :label="pickupReservationStatusLabel(item.status, item.cancelledBy)" />
      </RouterLink>
    </section>
  </main>
</template>

<style scoped>
.chat-list-link { margin-top: 14px; }
.filters { display: flex; flex-wrap: wrap; gap: 8px; margin: 34px 0 18px; }
.filters button { min-height: 38px; padding: 0 15px; border: 1px solid var(--border); border-radius: 8px; background: var(--raised); font-weight: 700; }
.filters button.active { border-color: var(--brand); background: var(--brand); color: white; }
.reservation-list { display: grid; gap: 8px; }
.reservation-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr) 6rem;
  align-items: center;
  gap: 12px;
  min-height: 96px;
  padding: 10px 14px;
  border: 1px solid var(--border);
  border-inline-start: 4px solid var(--status-accent);
  border-radius: 12px;
  background: var(--raised);
  text-decoration: none;
}
.reservation-row:hover { background: var(--tinted); }
.reservation-row[data-status='PENDING_CONFIRMATION'] { --status-accent: var(--pending-text); }
.reservation-row[data-status='CONFIRMED'] { --status-accent: var(--success-text); }
.reservation-row[data-status='COMPLETED'] { --status-accent: var(--brand); }
.reservation-row[data-status='REJECTED'] { --status-accent: var(--error-text); }
.reservation-row[data-status='CANCELLED'] { --status-accent: var(--muted); }
.reservation-summary, .row-note { display: grid; min-width: 0; gap: 3px; }
.reservation-summary strong, .note-text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.reservation-meta { color: var(--muted); overflow-wrap: anywhere; }
.row-note { grid-column: 2; padding-left: 12px; border-left: 2px solid var(--border); }
.row-note small { color: var(--muted); font-weight: 700; }
.row-note--rejected { border-color: var(--error); }
.row-note--rejected small { color: var(--error-text); }
.note-text { font-size: 14px; }
.row-payment { color: var(--muted); font-size: 13px; }
.row-payment strong { color: var(--text); }
.row-status { grid-column: 3; grid-row: 1; align-self: center; justify-self: end; }
.reservation-row[data-status='COMPLETED'] :deep(.status) { background: var(--tinted); color: var(--brand); }
.reservation-row[data-status='CANCELLED'] :deep(.status) { background: var(--disabled); color: var(--muted); }
@media (max-width: 600px) {
  .reservation-row { grid-template-columns: minmax(0, 1fr) 6rem; gap: 5px 8px; padding-inline: 10px; }
  .row-status { grid-column: 2; }
  .row-payment { grid-column: 1 / -1; }
  .row-note {
    grid-column: 1 / -1;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: baseline;
    gap: 8px;
    padding-left: 0;
    border-left: 0;
  }
}
</style>
