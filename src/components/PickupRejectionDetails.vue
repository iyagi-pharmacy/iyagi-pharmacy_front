<script setup lang="ts">
import { computed } from 'vue'
import type { PickupRejectionFields } from '../lib/pickupReservations'

const props = defineProps<{
  reservation: PickupRejectionFields
  cancelled?: boolean
  consumerView?: boolean
  formatDateTime: (value: string | null | undefined) => string
}>()

const refundMessage = computed(() => {
  switch (props.reservation.refundStatus) {
    case 'PENDING':
      return { tone: 'pending', label: '환불 처리 중', text: '예약금 5,000원의 환불을 처리하고 있습니다.' }
    case 'COMPLETED':
      return {
        tone: 'success',
        label: '환불 완료',
        text: props.reservation.refundAmount == null
          ? '예약금이 자동 환불되었습니다.'
          : `예약금 ${props.reservation.refundAmount.toLocaleString()}원이 자동 환불되었습니다.`,
      }
    case 'FAILED':
      return { tone: 'error', label: '환불 처리 실패', text: '예약금 환불 처리에 실패했습니다. 관리자에게 문의해주세요.' }
    default:
      return null
  }
})
</script>

<template>
  <section class="rejection-details">
    <h2>{{ cancelled ? '예약 취소 정보' : '예약 거절 정보' }}</h2>
    <p v-if="consumerView && reservation.cancelledBy === 'PHARMACY_STAFF'">약국 사정으로 예약이 취소되었습니다.</p>
    <div class="rejection-content" :class="{ 'has-refund': refundMessage }">
      <dl class="reason-card">
        <template v-if="cancelled">
          <dt>취소 주체</dt>
          <dd>{{ reservation.cancelledBy === 'CONSUMER' ? '고객' : reservation.cancelledBy === 'PHARMACY_STAFF' ? '약국' : '정보 없음' }}</dd>
        </template>
        <dt>{{ cancelled ? '취소 사유' : '거절 사유' }}</dt>
        <dd class="reason">{{ reservation.statusReason || (cancelled ? '취소 사유 정보 없음' : '거절 사유 정보 없음') }}</dd>
        <dt class="rejection-date">{{ cancelled ? '취소 일시' : '거절 시각' }}</dt>
        <dd>{{ formatDateTime(reservation.closedAt) }}</dd>
      </dl>
      <div v-if="refundMessage" class="refund-card" :class="`refund-card--${refundMessage.tone}`">
        <h3>환불 정보</h3>
        <span class="refund-badge">{{ refundMessage.label }}</span>
        <dl v-if="reservation.refundAmount != null || (reservation.refundStatus === 'COMPLETED' && reservation.refundedAt)" class="refund-meta">
          <template v-if="reservation.refundAmount != null">
            <dt>환불 금액</dt>
            <dd class="refund-amount">{{ reservation.refundAmount.toLocaleString() }}원</dd>
          </template>
          <template v-if="reservation.refundStatus === 'COMPLETED' && reservation.refundedAt">
            <dt>환불 완료 시각</dt>
            <dd>{{ formatDateTime(reservation.refundedAt) }}</dd>
          </template>
        </dl>
        <p>{{ refundMessage.text }}</p>
      </div>
    </div>
  </section>
</template>

<style scoped>
.rejection-details {
  container-type: inline-size;
  display: grid;
  gap: 14px;
  min-width: 0;
}
.rejection-details h2, .rejection-details h3, .rejection-details dl, .rejection-details p { margin: 0; }
.rejection-details h2 { font-size: 20px; }
.rejection-content { display: grid; gap: 18px; }
.reason-card, .refund-card {
  display: grid;
  align-content: start;
  gap: 6px;
  min-width: 0;
}
.reason-card { align-self: start; padding-left: 14px; border-left: 3px solid var(--border); }
.reason-card dt:first-child { color: var(--error-text); font-weight: 700; }
.rejection-details dd { margin: 0; overflow-wrap: anywhere; }
.reason { white-space: pre-wrap; font-weight: 700; line-height: 1.55; }
.rejection-date { margin-top: 8px; }
.rejection-date, .rejection-date + dd, .refund-meta dt { color: var(--muted); font-size: 13px; }
.refund-card { padding-top: 14px; border-top: 1px solid var(--border); }
.refund-card--pending { --refund-background: var(--pending); --refund-text: var(--pending-text); }
.refund-card--success { --refund-background: var(--success); --refund-text: var(--success-text); }
.refund-card--error { --refund-background: var(--error); --refund-text: var(--error-text); }
.refund-card h3 { font-size: 15px; }
.refund-badge {
  justify-self: start;
  padding: 3px 9px;
  border-radius: 999px;
  background: var(--refund-background);
  color: var(--refund-text);
  font-size: 12px;
  font-weight: 700;
}
.refund-meta { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: baseline; column-gap: 10px; row-gap: 4px; padding: 3px 0; }
.refund-amount { color: var(--refund-text); font-size: 24px; font-weight: 800; }
.refund-card p { color: var(--refund-text); font-size: 13px; }
@container (min-width: 560px) {
  .rejection-content.has-refund { grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr); }
  .refund-card { padding: 0 0 0 18px; border-top: 0; border-left: 1px solid var(--border); }
}
</style>
