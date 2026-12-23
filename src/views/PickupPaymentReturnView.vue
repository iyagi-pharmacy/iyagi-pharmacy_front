<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { confirmKakaoPickupPayment } from '../lib/pickupPayment'

const route = useRoute()
const router = useRouter()
const error = ref('')

const pharmacyId = sessionStorage.getItem('pickupPaymentPharmacyId')
const retryLocation = computed(() => pharmacyId ? `/pickup/${pharmacyId}` : '/pharmacies')

onMounted(async () => {
  const attemptValue = route.query.paymentAttemptId ?? sessionStorage.getItem('pickupPaymentAttemptId')
  const paymentAttemptId = Number(attemptValue)
  const opener = window.opener && !window.opener.closed ? window.opener : null

  const finishPopup = (message: {
    type: 'PICKUP_PAYMENT_CONFIRMED' | 'PICKUP_PAYMENT_FAILED'
    paymentAttemptId: number
    reservationId?: number
    message?: string
  }) => {
    if (!opener) return false
    opener.postMessage(message, window.location.origin)
    window.close()
    return true
  }

  if (!Number.isInteger(paymentAttemptId) || paymentAttemptId <= 0) {
    error.value = '결제 시도 정보를 찾을 수 없어요. 픽업 신청 화면에서 다시 시도해 주세요.'
    return
  }

  const pgToken = typeof route.query.pg_token === 'string' ? route.query.pg_token : ''
  if (!pgToken) {
    error.value = '카카오페이 승인 정보를 확인할 수 없어요. 픽업 신청 화면에서 다시 시도해 주세요.'
    finishPopup({
      type: 'PICKUP_PAYMENT_FAILED',
      paymentAttemptId,
      message: error.value,
    })
    return
  }

  try {
    const confirmation = await confirmKakaoPickupPayment(paymentAttemptId, pgToken)
    sessionStorage.removeItem('pickupPaymentAttemptId')
    sessionStorage.removeItem('pickupPaymentProvider')
    sessionStorage.removeItem('pickupPaymentPharmacyId')
    sessionStorage.removeItem('pickupPaymentAmount')
    if (finishPopup({
      type: 'PICKUP_PAYMENT_CONFIRMED',
      paymentAttemptId,
      reservationId: confirmation.reservationId,
    })) return
    await router.replace({ name: 'reservation-detail', params: { id: confirmation.reservationId } })
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '결제 승인에 실패했어요. 다시 시도해 주세요.'
    finishPopup({
      type: 'PICKUP_PAYMENT_FAILED',
      paymentAttemptId,
      message: error.value,
    })
  }
})
</script>

<template>
  <main class="page page--narrow">
    <section class="payment-return panel" aria-live="polite">
      <template v-if="error">
        <span class="return-icon return-icon--error" aria-hidden="true">!</span>
        <h1>결제 승인을 완료하지 못했어요</h1>
        <p role="alert">{{ error }}</p>
        <RouterLink class="btn" :to="retryLocation">픽업 신청으로 돌아가기</RouterLink>
      </template>
      <template v-else>
        <span class="return-icon" aria-hidden="true">···</span>
        <h1>결제를 승인하고 있어요</h1>
        <p>예약이 생성될 때까지 잠시만 기다려 주세요.</p>
      </template>
    </section>
  </main>
</template>

<style scoped>
.payment-return { display:grid; justify-items:center; gap:14px; margin-top:60px; padding:48px 24px; text-align:center; }
.payment-return h1, .payment-return p { margin:0; }
.payment-return p { max-width:520px; color:var(--muted); }
.return-icon { display:grid; width:58px; height:58px; place-items:center; border-radius:50%; background:var(--tinted); color:var(--brand); font-size:24px; font-weight:800; }
.return-icon--error { background:var(--error); color:var(--error-text); }
</style>
