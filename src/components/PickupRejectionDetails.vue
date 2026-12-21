<script setup lang="ts">
import { computed } from 'vue'
import type { PickupRejectionFields } from '../lib/pickupReservations'

const props = defineProps<{
  reservation: PickupRejectionFields
  formatDateTime: (value: string | null | undefined) => string
}>()

const refundMessage = computed(() => {
  switch (props.reservation.refundStatus) {
    case 'PENDING':
      return { label: '환불 처리 중', text: '예약금 5,000원의 환불을 처리하고 있습니다.' }
    case 'COMPLETED':
      return {
        label: '환불 완료',
        text: props.reservation.refundAmount == null
          ? '예약금이 자동 환불되었습니다.'
          : `예약금 ${props.reservation.refundAmount.toLocaleString()}원이 자동 환불되었습니다.`,
      }
    case 'FAILED':
      return { label: '환불 처리 실패', text: '예약금 환불 처리에 실패했습니다. 관리자에게 문의해주세요.' }
    default:
      return null
  }
})
</script>

<template>
  <section class="rejection-details">
    <h2>예약 거절 정보</h2>
    <dl>
      <dt>거절 사유</dt>
      <dd class="reason">{{ reservation.statusReason || '거절 사유 정보 없음' }}</dd>
      <dt>거절 시각</dt>
      <dd>{{ formatDateTime(reservation.closedAt) }}</dd>
      <template v-if="refundMessage">
        <dt>환불 상태</dt>
        <dd>{{ refundMessage.label }}</dd>
        <template v-if="reservation.refundAmount != null">
          <dt>환불 금액</dt>
          <dd>{{ reservation.refundAmount.toLocaleString() }}원</dd>
        </template>
        <template v-if="reservation.refundStatus === 'COMPLETED' && reservation.refundedAt">
          <dt>환불 완료 시각</dt>
          <dd>{{ formatDateTime(reservation.refundedAt) }}</dd>
        </template>
      </template>
    </dl>
    <p v-if="refundMessage" :class="{ 'refund-error': reservation.refundStatus === 'FAILED' }">{{ refundMessage.text }}</p>
  </section>
</template>

<style scoped>
.rejection-details { display: grid; gap: 12px; min-width: 0; }
.rejection-details h2, .rejection-details dl, .rejection-details p { margin: 0; }
.rejection-details dl { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 8px 12px; }
.rejection-details dt { color: var(--muted); }
.rejection-details dd { margin: 0; overflow-wrap: anywhere; }
.reason { white-space: pre-wrap; }
.refund-error { color: var(--error-text); }
</style>
