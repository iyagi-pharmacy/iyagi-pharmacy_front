<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import kakaoLogo from '../assets/social/kakao.svg'
import FilePicker from '../components/FilePicker.vue'
import { preparePickupPayment, type PaymentProvider } from '../lib/pickupPayment'
import { usePharmacyDetail } from '../lib/usePharmacyDetail'
import { useAuthStore } from '../stores/auth'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const { pharmacy, loading, failed, retry, pickupId } = usePharmacyDetail(
  () => String(route.params.pharmacyId ?? ''),
)
const prescription = ref<File | null>(null)
const pickupAt = ref('')
const memo = ref('')
const error = ref('')
const pickupTimeError = ref('')
const paymentError = ref('')
const paymentFailed = ref(false)
const paymentModalOpen = ref(false)
const preparing = ref(false)
const selectedPaymentProvider = ref<PaymentProvider | null>(null)
const modalCloseButton = ref<HTMLButtonElement | null>(null)
const submitButton = ref<HTMLButtonElement | null>(null)
let paymentPopup: Window | null = null
let popupClosedTimer: ReturnType<typeof window.setInterval> | null = null
let activePaymentAttemptId: number | null = null
const isOwnPharmacy = computed(() =>
  auth.user?.pharmacyId != null && pharmacy.value?.pharmacyId === auth.user.pharmacyId,
)

function localDateTimeValue(date: Date) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  return local.toISOString().slice(0, 16)
}

const minimumPickupAt = computed(() => localDateTimeValue(new Date()))
const selectedOpeningHours = computed(() => {
  if (!pickupAt.value || !pharmacy.value?.openingHours) return null
  const selected = new Date(pickupAt.value)
  if (Number.isNaN(selected.getTime())) return null
  const weekdayKey = selected.getDay() === 0 ? 7 : selected.getDay()
  return pharmacy.value.openingHours[weekdayKey] ?? null
})
const pickupHoursGuide = computed(() => {
  if (!pickupAt.value) return '날짜를 선택하면 해당 요일의 약국 운영시간을 확인할 수 있어요.'
  const hours = selectedOpeningHours.value
  return hours ? `선택한 날짜 운영시간 ${hours.opensAt}–${hours.closesAt}` : '선택한 날짜는 휴무일이에요.'
})

function validatePickupTime(showRequired = true) {
  pickupTimeError.value = ''
  if (!pickupAt.value) {
    if (showRequired) pickupTimeError.value = '픽업 예정 시각을 선택해 주세요.'
    return false
  }

  const selected = new Date(pickupAt.value)
  if (Number.isNaN(selected.getTime())) {
    pickupTimeError.value = '올바른 픽업 예정 시각을 선택해 주세요.'
    return false
  }
  if (selected.getTime() < Date.now()) {
    pickupTimeError.value = '현재보다 이전 시각은 선택할 수 없어요.'
    return false
  }

  const hours = selectedOpeningHours.value
  if (!hours) {
    pickupTimeError.value = pharmacy.value?.openingHours
      ? '휴무일에는 픽업을 예약할 수 없어요.'
      : '약국 운영시간을 확인할 수 없어 픽업 시각을 선택할 수 없어요.'
    return false
  }

  const selectedTime = pickupAt.value.slice(11, 16)
  if (selectedTime < hours.opensAt) {
    pickupTimeError.value = `영업 시작 시각인 ${hours.opensAt} 이후로 선택해 주세요.`
    return false
  }
  if (selectedTime >= hours.closesAt) {
    pickupTimeError.value = `영업 종료 시각인 ${hours.closesAt} 이전으로 선택해 주세요.`
    return false
  }
  return true
}

function stopPopupMonitor() {
  if (popupClosedTimer !== null) window.clearInterval(popupClosedTimer)
  popupClosedTimer = null
}

function clearPaymentSession() {
  sessionStorage.removeItem('pickupPaymentAttemptId')
  sessionStorage.removeItem('pickupPaymentProvider')
  sessionStorage.removeItem('pickupPaymentPharmacyId')
  sessionStorage.removeItem('pickupPaymentAmount')
}

function monitorPopupClosed() {
  stopPopupMonitor()
  popupClosedTimer = window.setInterval(() => {
    if (!paymentPopup?.closed) return
    stopPopupMonitor()
    paymentPopup = null
    activePaymentAttemptId = null
    preparing.value = false
    selectedPaymentProvider.value = null
    paymentError.value = '결제창이 닫혔어요. 입력 내용은 유지되니 다시 시도해 주세요.'
  }, 500)
}

function handlePaymentMessage(event: MessageEvent) {
  if (event.origin !== window.location.origin || event.source !== paymentPopup) return
  if (!event.data || typeof event.data !== 'object') return

  const data = event.data as {
    type?: string
    paymentAttemptId?: unknown
    reservationId?: unknown
    message?: unknown
  }
  if (data.paymentAttemptId !== activePaymentAttemptId) return

  if (data.type === 'PICKUP_PAYMENT_CONFIRMED') {
    if (!Number.isInteger(data.reservationId) || Number(data.reservationId) <= 0) return
    stopPopupMonitor()
    paymentPopup = null
    activePaymentAttemptId = null
    clearPaymentSession()
    preparing.value = false
    paymentModalOpen.value = false
    void router.push({ name: 'reservation-detail', params: { id: Number(data.reservationId) } })
    return
  }

  if (data.type === 'PICKUP_PAYMENT_FAILED') {
    stopPopupMonitor()
    paymentPopup = null
    activePaymentAttemptId = null
    preparing.value = false
    selectedPaymentProvider.value = null
    paymentError.value = typeof data.message === 'string' && data.message
      ? data.message
      : '결제를 완료하지 못했어요. 다시 시도해 주세요.'
  }
}

onMounted(() => window.addEventListener('message', handlePaymentMessage))
onBeforeUnmount(() => {
  window.removeEventListener('message', handlePaymentMessage)
  stopPopupMonitor()
})

const onFile = (file: File | null) => { prescription.value = file }
const submit = async () => {
  error.value = ''
  if (!pickupId.value) { error.value = '픽업 가능한 제휴 약국을 다시 선택해 주세요.'; return }
  if (!prescription.value) { error.value = '전자처방전을 등록해 주세요.'; return }
  if (!validatePickupTime()) return
  paymentError.value = ''
  paymentModalOpen.value = true
  await nextTick()
  modalCloseButton.value?.focus()
}

const closePaymentModal = async () => {
  if (preparing.value) return
  paymentModalOpen.value = false
  await nextTick()
  submitButton.value?.focus()
}

const selectPaymentProvider = async (paymentProvider: PaymentProvider) => {
  if (!pickupId.value || !prescription.value || preparing.value) return
  error.value = ''
  paymentError.value = ''
  if (!validatePickupTime()) {
    paymentError.value = pickupTimeError.value
    return
  }

  if (paymentFailed.value) {
    paymentFailed.value = false
    paymentError.value = '테스트 결제에 실패했습니다. 입력 내용은 유지되니 다시 시도해 주세요.'
    return
  }

  selectedPaymentProvider.value = paymentProvider

  const kakaoPopup = window.open('', `iyagi-kakao-pay-${Date.now()}`, 'popup=yes,width=480,height=720,resizable=yes,scrollbars=yes')
  if (!kakaoPopup) {
    selectedPaymentProvider.value = null
    paymentError.value = '결제 팝업이 차단됐어요. 브라우저에서 팝업을 허용한 뒤 다시 시도해 주세요.'
    return
  }
  if (kakaoPopup) {
    paymentPopup = kakaoPopup
    paymentPopup.document.title = '카카오페이 결제 준비 중'
    paymentPopup.document.body.textContent = '결제창을 준비하고 있어요.'
  }

  preparing.value = true
  let keepPreparing = false
  try {
    const preparation = await preparePickupPayment({
      pharmacyId: pickupId.value,
      prescription: prescription.value,
      pickupAt: new Date(pickupAt.value).toISOString(),
      requestMemo: memo.value,
      paymentProvider,
    })
    if (!preparation.redirectUrl) throw new Error('결제사 이동 주소를 받지 못했어요.')
    sessionStorage.setItem('pickupPaymentAttemptId', String(preparation.paymentAttemptId))
    sessionStorage.setItem('pickupPaymentProvider', preparation.paymentProvider)
    sessionStorage.setItem('pickupPaymentPharmacyId', String(pickupId.value))
    sessionStorage.setItem('pickupPaymentAmount', String(preparation.amount))
    if (paymentPopup) {
      activePaymentAttemptId = preparation.paymentAttemptId
      paymentPopup.location.replace(preparation.redirectUrl)
      monitorPopupClosed()
      keepPreparing = true
    }
  } catch (cause) {
    if (kakaoPopup && !kakaoPopup.closed) kakaoPopup.close()
    if (paymentPopup === kakaoPopup) paymentPopup = null
    activePaymentAttemptId = null
    selectedPaymentProvider.value = null
    paymentError.value = cause instanceof Error ? cause.message : '결제 준비에 실패했어요. 입력 내용을 확인하고 다시 시도해 주세요.'
  } finally {
    if (!keepPreparing) preparing.value = false
  }
}
</script>

<template>
  <main class="page page--narrow">
    <section v-if="loading" class="empty-state" role="status">제휴 상태를 확인하고 있어요.</section>
    <section v-else-if="failed" class="empty-state">
      <p role="alert">약국 정보를 불러오지 못했어요.</p>
      <button type="button" class="btn" @click="retry++">다시 시도</button>
    </section>
    <section v-else-if="isOwnPharmacy" class="empty-state">
      <h1>소속 약국에는 픽업을 신청할 수 없어요</h1>
      <p>다른 제휴 약국을 선택해 처방약 픽업을 신청해 주세요.</p>
      <RouterLink class="btn" to="/pharmacies">다른 약국 찾기</RouterLink>
    </section>
    <section v-else-if="!pharmacy || !pickupId || String(pickupId) !== route.params.pharmacyId" class="empty-state"><h1>픽업을 예약할 수 없어요</h1><p>약국 목록에서 픽업할 약국을 다시 선택해 주세요.</p><RouterLink class="btn" to="/pharmacies">약국 목록으로</RouterLink></section>
    <template v-else><p class="eyebrow">{{ pharmacy.name }} 픽업 예약</p><h1 class="page-title">처방약 픽업을 신청하세요</h1><p class="page-lead">전자처방전 한 개와 방문 가능한 시간을 등록해 주세요.</p>
    <form class="pickup-form" @submit.prevent="submit">
      <section class="panel stack">
        <h2 class="section-title">예약 정보</h2>
        <div class="field"><label for="prescription">전자처방전</label><FilePicker id="prescription" accept="image/*,.pdf" hint="이미지 또는 PDF 파일 한 개" @change="onFile" /><p class="helper">선택한 파일은 신청을 완료하기 전까지 유지됩니다.</p></div>
        <div class="field">
          <label for="pickup-at">픽업 예정 시각</label>
          <input
            id="pickup-at"
            v-model="pickupAt"
            class="input"
            type="datetime-local"
            :min="minimumPickupAt"
            :aria-invalid="Boolean(pickupTimeError)"
            aria-describedby="pickup-at-guide pickup-at-error"
            @change="validatePickupTime(false)"
          />
          <p id="pickup-at-guide" class="helper">{{ pickupHoursGuide }}</p>
          <p v-if="pickupTimeError" id="pickup-at-error" class="field-error" role="alert">{{ pickupTimeError }}</p>
        </div>
        <div class="field"><label for="memo">추가 요청 메모</label><textarea id="memo" v-model="memo" class="textarea" placeholder="예: 덴탈 마스크 1개 추가 요청"></textarea></div>
      </section>
      <aside class="panel summary">
        <h2 class="section-title">결제 정보</h2><div class="summary-row"><span>예약금</span><strong>5,000원</strong></div><div class="summary-row"><span>약국</span><strong>{{ pharmacy.name }}</strong></div>
        <label class="test-fail"><input v-model="paymentFailed" type="checkbox" /> 결제 실패 상태 테스트</label>
        <p v-if="error" class="form-error" role="alert">{{ error }}</p><button ref="submitButton" class="btn btn--wide" type="submit">픽업 예약하기</button>
      </aside>
    </form>
    <div v-if="paymentModalOpen" class="payment-modal" @click.self="closePaymentModal">
      <section
        class="panel payment-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="payment-dialog-title"
        @keydown.esc="closePaymentModal"
      >
        <div class="payment-dialog-head">
          <div>
            <span class="payment-step">픽업 예약 결제</span>
            <h2 id="payment-dialog-title">결제수단을 선택해 주세요</h2>
          </div>
          <button ref="modalCloseButton" class="payment-close" type="button" :disabled="preparing" aria-label="결제수단 선택 닫기" @click="closePaymentModal">×</button>
        </div>
        <p class="payment-description">결제 승인 후 픽업 예약이 생성돼요.</p>
        <div class="payment-amount" aria-label="예약금 5,000원">
          <span>예약금</span>
          <strong>5,000<small>원</small></strong>
        </div>
        <div v-if="!preparing" class="payment-options">
          <button type="button" class="payment-option payment-option--kakao" :disabled="preparing" @click="selectPaymentProvider('KAKAO_PAY')">
            <img :src="kakaoLogo" alt="" />
            <span class="payment-option-copy"><strong>카카오페이</strong><small>카카오페이로 결제하기</small></span>
            <span class="payment-arrow" aria-hidden="true">›</span>
          </button>
        </div>
        <div v-else class="payment-processing" role="status">
          <div class="payment-processing-logo">
            <img :src="kakaoLogo" alt="" />
          </div>
          <span class="payment-spinner" aria-hidden="true"></span>
          <strong>결제 중...</strong>
          <p>카카오페이 결제창을 준비하고 있어요.</p>
          <small>결제창을 닫지 말고 잠시만 기다려 주세요.</small>
        </div>
        <p v-if="paymentError && !preparing" class="payment-error" role="alert">{{ paymentError }}</p>
      </section>
    </div>
    </template>
  </main>
</template>

<style scoped>
.pickup-form { display:grid; grid-template-columns:1fr 320px; align-items:start; gap:24px; margin-top:40px; }
.summary { position:sticky; top:96px; display:grid; gap:16px; }
.summary-row { display:flex; justify-content:space-between; gap:20px; min-width:0; padding-bottom:14px; border-bottom:1px solid var(--border); }.summary-row span,.summary-row strong { min-width:0; }
.test-fail { display:flex; align-items:flex-start; gap:8px; color:var(--muted); font-size:13px; }
.form-error { margin:0; padding:12px; border-radius:8px; background:var(--error); color:var(--error-text); font-size:13px; font-weight:600; }
.field-error { margin:0; color:var(--error-text); font-size:13px; font-weight:700; }
.payment-modal { position:fixed; z-index:1000; inset:0; display:grid; place-items:center; padding:20px; background:rgb(35 29 21 / 48%); backdrop-filter:blur(3px); }
.payment-dialog { width:min(100%, 430px); padding:28px; border:1px solid rgb(205 192 172 / 70%); border-radius:20px; box-shadow:0 24px 70px rgb(38 29 18 / 22%); }
.payment-dialog-head { display:flex; align-items:flex-start; justify-content:space-between; gap:20px; }
.payment-dialog h2 { margin:7px 0 0; font-size:24px; letter-spacing:-.04em; }
.payment-step { color:var(--brand); font-size:12px; font-weight:800; letter-spacing:.04em; }
.payment-description { margin:10px 0 0; color:var(--muted); font-size:14px; }
.payment-amount { display:flex; align-items:center; justify-content:space-between; gap:20px; margin-top:22px; padding:17px 18px; border:1px solid #e8d9bd; border-radius:13px; background:linear-gradient(135deg, #fffaf0, #f7ecda); }
.payment-amount > span { color:#756550; font-size:14px; font-weight:800; }
.payment-amount strong { color:#8a5a20; font-size:26px; line-height:1; letter-spacing:-.03em; }
.payment-amount small { margin-left:2px; font-size:15px; }
.payment-close { flex:0 0 auto; display:grid; width:38px; height:38px; place-items:center; border:0; border-radius:50%; background:var(--tinted); color:var(--text); font-size:25px; line-height:1; transition:background .2s, transform .2s; }
.payment-close:hover { background:#e8decc; transform:rotate(4deg); }
.payment-options { display:grid; gap:12px; margin-top:14px; }
.payment-option { display:grid; grid-template-columns:36px minmax(0,1fr) 20px; align-items:center; gap:13px; width:100%; min-height:72px; padding:14px 16px; border:1px solid transparent; border-radius:14px; text-align:left; transition:filter .2s, transform .2s, box-shadow .2s; }
.payment-option:hover { filter:brightness(.97); transform:translateY(-1px); box-shadow:0 7px 18px rgb(30 24 16 / 10%); }
.payment-option img { display:block; width:28px; height:28px; object-fit:contain; }
.payment-option-copy { display:grid; gap:3px; }
.payment-option-copy strong { font-size:16px; }
.payment-option-copy small { font-size:12px; opacity:.7; }
.payment-arrow { justify-self:end; font-size:25px; font-weight:300; opacity:.5; }
.payment-option--kakao { background:#fee500; color:#191919; }
.payment-option:disabled, .payment-close:disabled { cursor:wait; opacity:.6; }
.payment-option:disabled { transform:none; box-shadow:none; }
.payment-error { margin:14px 0 0; padding:12px 14px; border-radius:10px; background:var(--error); color:var(--error-text); font-size:13px; font-weight:700; line-height:1.45; }
.payment-processing { display:grid; justify-items:center; gap:8px; min-height:220px; padding:28px 16px 8px; text-align:center; }
.payment-processing-logo { display:grid; width:58px; height:58px; place-items:center; border-radius:16px; background:#fee500; }
.payment-processing-logo img { width:30px; height:30px; object-fit:contain; }
.payment-spinner { width:26px; height:26px; margin:8px 0 2px; border:3px solid #eadfce; border-top-color:var(--brand); border-radius:50%; animation:payment-spin .8s linear infinite; }
.payment-processing strong { font-size:21px; letter-spacing:-.03em; }
.payment-processing p { margin:0; color:var(--text); font-size:14px; font-weight:700; }
.payment-processing small { color:var(--muted); font-size:12px; }
@keyframes payment-spin { to { transform:rotate(360deg); } }
@media (max-width:720px) { .pickup-form { grid-template-columns:1fr; } .summary { position:static; } }
@media (max-width:480px) { .payment-dialog { padding:24px 20px; border-radius:16px; } .payment-dialog h2 { font-size:21px; } }
</style>
