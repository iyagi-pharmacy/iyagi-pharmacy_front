<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import PickupRejectionDetails from '../components/PickupRejectionDetails.vue'
import StatusBadge from '../components/StatusBadge.vue'
import {
  completeStaffPickupReservation,
  confirmStaffPickupReservation,
  getStaffPickupPrescription,
  getStaffPickupReservation,
  PickupReservationError,
  rejectStaffPickupReservation,
  type StaffPickupReservationDetail,
} from '../lib/pickupReservations'

const route=useRoute()
const router=useRouter()
const auth=useAuthStore()
const reservation=ref<StaffPickupReservationDetail|null>(null)
const loading=ref(true)
const error=ref('')
const errorStatus=ref<number|null>(null)
const retry=ref(0)
const actionLoading=ref(false)
const actionError=ref('')
const documentLoading=ref(false)
const paymentOpen=ref(false)
const amount=ref('0')
const amountInput=ref<HTMLInputElement|null>(null)
const dialog=ref<HTMLElement|null>(null)
const opener=ref<HTMLElement|null>(null)
const rejectOpen = ref(false)
const rejectionReason = ref('')
const rejectionError = ref('')
const needsStatusCheck = ref(false)
const rejectionInput = ref<HTMLTextAreaElement | null>(null)
const rejectionOpener = ref<HTMLElement | null>(null)
const rejectionHeading = ref<HTMLElement | null>(null)
const maxReasonLength = 500
const validRejectionReason = computed(() =>
  rejectionReason.value.trim().length > 0 && rejectionReason.value.length <= maxReasonLength,
)

const uiStatus=computed<'pending'|'confirmed'|'completed'|'failed'>(()=>{
  if(reservation.value?.status==='PENDING_CONFIRMATION')return'pending'
  if(reservation.value?.status==='CONFIRMED')return'confirmed'
  if(reservation.value?.status==='COMPLETED')return'completed'
  return'failed'
})
const statusLabel=computed(()=>({PENDING_CONFIRMATION:'확인 대기',CONFIRMED:'예약 확정',COMPLETED:'수령 완료',CANCELLED:'예약 취소',REJECTED:'거절됨'})[reservation.value?.status??'PENDING_CONFIRMATION'])

function formatDateTime(value:string|null|undefined){if(!value)return'-';const date=new Date(value);return Number.isNaN(date.getTime())?value:new Intl.DateTimeFormat('ko-KR',{year:'numeric',month:'long',day:'numeric',weekday:'short',hour:'numeric',minute:'2-digit'}).format(date)}

watch([()=>route.params.id,retry],async([id],_previous,onCleanup)=>{
  rejectOpen.value = false
  rejectionReason.value = ''
  needsStatusCheck.value = false
  const reservationId=Number(id);reservation.value=null;error.value='';errorStatus.value=null
  if(!Number.isInteger(reservationId)||reservationId<=0){loading.value=false;errorStatus.value=404;error.value='올바르지 않은 예약 번호입니다.';return}
  const request=new AbortController();onCleanup(()=>request.abort());loading.value=true
  try{const detail=await getStaffPickupReservation(reservationId,request.signal);if(!request.signal.aborted)reservation.value=detail}
  catch(caught){if(request.signal.aborted)return;errorStatus.value=caught instanceof PickupReservationError?caught.status:0;error.value=caught instanceof Error?caught.message:'예약 정보를 불러오지 못했어요.'}
  finally{if(!request.signal.aborted)loading.value=false}
},{immediate:true})

async function confirmReservation(){if(!reservation.value||actionLoading.value)return;actionLoading.value=true;actionError.value='';try{const result=await confirmStaffPickupReservation(reservation.value.reservationId);reservation.value={...reservation.value,status:result.status,confirmedAt:result.confirmedAt}}catch(caught){actionError.value=caught instanceof Error?caught.message:'예약을 확정하지 못했어요.'}finally{actionLoading.value=false}}
async function openPrescription(){if(!reservation.value||reservation.value.status==='REJECTED'||!reservation.value.prescription||documentLoading.value)return;documentLoading.value=true;actionError.value='';try{const { reservationId, prescription: { fileName } } = reservation.value;const blob=await getStaffPickupPrescription(reservationId);if (!canOpenPrescription(reservationId)) return;const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download=fileName;link.click();window.setTimeout(()=>URL.revokeObjectURL(url),60_000)}catch(caught){actionError.value=caught instanceof Error?caught.message:'처방전을 불러오지 못했어요.'}finally{documentLoading.value=false}}
const openPayment=async(event:MouseEvent)=>{opener.value=event.currentTarget as HTMLElement;amount.value=String(reservation.value?.additionalPaymentAmount??0);paymentOpen.value=true;await nextTick();amountInput.value?.focus()}
const closePayment=async()=>{if(actionLoading.value)return;paymentOpen.value=false;await nextTick();opener.value?.focus()}
async function completePickup(){const value=Number(amount.value);if(!reservation.value||actionLoading.value||!Number.isInteger(value)||value<0)return;actionLoading.value=true;actionError.value='';try{const result=await completeStaffPickupReservation(reservation.value.reservationId,value);reservation.value={...reservation.value,status:result.status,additionalPaymentAmount:result.additionalPaymentAmount,completedAt:result.completedAt};paymentOpen.value=false;await nextTick();opener.value?.focus()}catch(caught){actionError.value=caught instanceof Error?caught.message:'수령 완료를 처리하지 못했어요.'}finally{actionLoading.value=false}}
function canOpenPrescription(reservationId: number) {
  return reservation.value?.reservationId === reservationId && reservation.value.status !== 'REJECTED'
}

async function openRejection(event: MouseEvent) {
  rejectionOpener.value = event.currentTarget as HTMLElement
  rejectionError.value = ''
  rejectOpen.value = true
  await nextTick()
  rejectionInput.value?.focus()
}

async function closeRejection() {
  if (actionLoading.value) return
  rejectOpen.value = false
  await nextTick()
  rejectionOpener.value?.focus()
}

async function finishRejectionDialog() {
  rejectOpen.value = false
  rejectionReason.value = ''
  needsStatusCheck.value = false
  await nextTick()
  rejectionHeading.value?.focus()
}

async function handleExpiredSession() {
  auth.clearSession()
  await router.replace({ name: 'login', query: { redirect: route.fullPath, reason: 'session-expired' } })
}

async function checkRejectionStatus(reservationId: number, conflict = false) {
  needsStatusCheck.value = true
  try {
    const detail = await getStaffPickupReservation(reservationId, AbortSignal.timeout(15000))
    if (reservation.value?.reservationId !== reservationId) return
    reservation.value = detail
    needsStatusCheck.value = false
    if (detail.status !== 'PENDING_CONFIRMATION') {
      if (conflict || detail.status !== 'REJECTED') actionError.value = '이미 처리된 예약입니다. 최신 상태를 확인해주세요.'
      await finishRejectionDialog()
    } else {
      rejectionError.value = conflict
        ? '이미 처리된 예약이라는 응답을 받았어요. 최신 상태를 확인한 뒤 다시 시도해주세요.'
        : '아직 확인 대기 상태입니다. 거절 사유를 확인한 뒤 다시 시도해주세요.'
    }
  } catch (caught) {
    if (reservation.value?.reservationId !== reservationId) return
    if (caught instanceof PickupReservationError && caught.status === 401) {
      await handleExpiredSession()
      return
    }
    rejectionError.value = conflict
      ? '이미 처리된 예약입니다. 최신 상태를 확인하지 못했어요.'
      : '예약 상태를 확인하지 못했어요. 상태를 다시 확인해주세요.'
  }
}

async function submitRejection() {
  const current = reservation.value
  if (current?.status !== 'PENDING_CONFIRMATION' || actionLoading.value || needsStatusCheck.value || !validRejectionReason.value) return
  const { reservationId } = current
  const signal = AbortSignal.timeout(15000)
  actionLoading.value = true
  rejectionError.value = ''
  actionError.value = ''
  try {
    const result = await rejectStaffPickupReservation(reservationId, rejectionReason.value.trim(), signal)
    if (reservation.value?.reservationId !== reservationId) return
    reservation.value = { ...current, ...result }
    await finishRejectionDialog()
    try {
      const detail = await getStaffPickupReservation(reservationId, AbortSignal.timeout(15000))
      if (reservation.value?.reservationId === reservationId && detail.status === 'REJECTED') reservation.value = { ...reservation.value, ...detail }
    } catch (caught) {
      if (reservation.value?.reservationId !== reservationId) return
      if (caught instanceof PickupReservationError && caught.status === 401) await handleExpiredSession()
      else actionError.value = '예약은 거절됐어요. 최신 환불 정보는 다시 열어 확인해주세요.'
    }
  } catch (caught) {
    if (reservation.value?.reservationId !== reservationId) return
    if (caught instanceof PickupReservationError && caught.status === 401) {
      await handleExpiredSession()
    } else if (signal.aborted || !(caught instanceof PickupReservationError) || caught.status === 409 || caught.status === 408 || caught.status === 504 || caught.status === 200) {
      await checkRejectionStatus(reservationId, caught instanceof PickupReservationError && caught.status === 409)
    } else {
      const fallback: Record<number, string> = {
        400: '거절 사유를 확인해주세요.',
        403: '예약을 거절할 권한이 없습니다.',
        404: '예약 정보를 찾을 수 없습니다.',
        500: '서버 오류로 예약을 거절하지 못했어요.',
      }
      rejectionError.value = caught.status === 400 ? caught.message : (fallback[caught.status] || caught.message)
    }
  } finally {
    actionLoading.value = false
  }
}

async function recheckRejection() {
  if (!reservation.value || actionLoading.value) return
  actionLoading.value = true
  try {
    await checkRejectionStatus(reservation.value.reservationId)
  } finally {
    actionLoading.value = false
  }
}

function handleDialogKeydown(event:KeyboardEvent){if(event.key==='Escape'){event.preventDefault();void (rejectOpen.value ? closeRejection() : closePayment());return}if(event.key!=='Tab'||!dialog.value)return;const focusable=[...dialog.value.querySelectorAll<HTMLElement>('button:not([disabled]),input:not([disabled]),textarea:not([disabled])')];if(!focusable.length)return;const first=focusable[0]!,last=focusable[focusable.length-1]!;if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus()}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus()}}
</script>

<template>
  <main class="page">
    <section v-if="loading" class="empty-state" role="status">예약 상세를 불러오고 있어요.</section>
    <section v-else-if="!reservation" class="empty-state"><h1>{{errorStatus===403?'예약을 열 수 없어요':'예약 정보를 찾을 수 없어요'}}</h1><p role="alert">{{error}}</p><button v-if="errorStatus!==403&&errorStatus!==404" class="btn" @click="retry++">다시 시도</button><RouterLink class="btn btn--secondary" to="/staff">예약 목록으로</RouterLink></section>
    <template v-else>
      <div class="heading"><div><p class="eyebrow">{{reservation.pharmacy.name}} 예약 업무</p><h1 ref="rejectionHeading" class="page-title" tabindex="-1">픽업 요청 {{reservation.reservationNumber}}</h1><p class="page-lead">전자처방전과 요청사항을 확인하고 상태를 처리하세요.</p></div><StatusBadge :status="uiStatus" :label="statusLabel" /></div>
      <section class="progress panel"><span class="done">요청</span><span :class="{done:reservation.status==='CONFIRMED'||reservation.status==='COMPLETED'}">예약 확정</span><span :class="{done:reservation.status==='COMPLETED'}">수령 완료</span></section>
      <p v-if="actionError" class="action-error" role="alert">{{actionError}}</p>
      <div class="detail-grid"><section class="panel"><h2>신청자·처방전</h2><dl><div><dt>신청자</dt><dd>{{reservation.consumer.name}}</dd></div><div><dt>연락처</dt><dd>{{reservation.consumer.phone||'정보 없음'}}</dd></div><div><dt>방문 시간</dt><dd>{{formatDateTime(reservation.pickupAt)}}</dd></div><div><dt>처방전</dt><dd>{{reservation.prescription?.fileName || '정보 없음'}}</dd></div><div><dt>예약금</dt><dd>{{reservation.payment.amount.toLocaleString()}}원<span v-if="reservation.status !== 'REJECTED'"> · {{reservation.payment.status==='PAID'?'결제 완료':reservation.payment.status}}</span></dd></div></dl><div class="memo"><strong>추가 요청</strong><p>{{reservation.requestMemo||'없음'}}</p></div><button v-if="reservation.status !== 'REJECTED' && reservation.prescription" class="btn btn--secondary" :disabled="documentLoading" @click="openPrescription">{{documentLoading?'처방전 불러오는 중...':'처방전 확인'}}</button></section>
        <aside class="panel action-panel"><template v-if="reservation.status==='PENDING_CONFIRMATION'"><h2>조제 가능 여부</h2><p>확정 시 예약 채팅방이 같은 트랜잭션에서 한 번 생성됩니다.</p><button class="btn" :disabled="actionLoading || needsStatusCheck" @click="confirmReservation">{{actionLoading?'확정 처리 중...':'조제 가능 · 예약 확정'}}</button><button class="btn btn--secondary rejection-button" :disabled="actionLoading" @click="openRejection">예약 거절</button></template><template v-else-if="reservation.status==='CONFIRMED'"><h2>확정된 픽업 준비</h2><p>소비자가 방문하면 현장 추가 결제 금액을 입력하고 수령을 완료하세요.</p><RouterLink class="btn btn--secondary" :to="`/staff/chat/${reservation.reservationId}`">소비자와 채팅</RouterLink><button class="btn" @click="openPayment">픽업 완료 처리</button></template><template v-else-if="reservation.status==='COMPLETED'"><h2>픽업 완료</h2><p>{{formatDateTime(reservation.completedAt)}}에 수령 완료됐어요.</p><strong>현장 추가 결제 {{(reservation.additionalPaymentAmount??0).toLocaleString()}}원</strong><RouterLink class="btn" to="/staff">예약 목록으로</RouterLink></template><template v-else><PickupRejectionDetails v-if="reservation.status === 'REJECTED'" :reservation="reservation" :format-date-time="formatDateTime" /><template v-else><h2>{{statusLabel}}</h2><p>종료된 예약입니다.</p></template><RouterLink class="btn" to="/staff">예약 목록으로</RouterLink></template></aside></div>
      <div v-if="rejectOpen" class="modal" @click.self="closeRejection">
        <section ref="dialog" class="panel rejection-dialog" role="dialog" aria-modal="true" aria-labelledby="rejection-dialog-title" @keydown="handleDialogKeydown">
          <h2 id="rejection-dialog-title">예약 거절</h2>
          <p>예약을 거절하시겠습니까?</p>
          <p>예약을 거절하면 고객에게 거절 사유가 전달되며 예약금 5,000원이 자동 환불됩니다.</p>
          <p class="rejection-warning">거절 후에는 취소하거나 사유를 수정할 수 없습니다.</p>
          <form @submit.prevent="submitRejection">
            <div class="field">
              <label for="rejection-reason">거절 사유</label>
              <textarea id="rejection-reason" ref="rejectionInput" v-model="rejectionReason" class="input"
                rows="4" :maxlength="maxReasonLength" :readonly="actionLoading" required
                aria-describedby="rejection-count" placeholder="예약을 거절하는 사유를 입력해주세요." />
              <small id="rejection-count">{{ rejectionReason.length }} / {{ maxReasonLength }}</small>
            </div>
            <p v-if="rejectionError" class="action-error" role="alert">{{ rejectionError }}</p>
            <p v-if="actionLoading" role="status">{{ needsStatusCheck ? '예약 상태 확인 중...' : '예약 거절 처리 중...' }}</p>
            <div class="rejection-actions">
              <button type="button" class="btn btn--secondary" :disabled="actionLoading" @click="closeRejection">취소</button>
              <button v-if="needsStatusCheck" type="button" class="btn" :disabled="actionLoading" @click="recheckRejection">예약 상태 확인</button>
              <button v-else type="submit" class="btn rejection-button" :disabled="actionLoading || !validRejectionReason">예약 거절</button>
            </div>
          </form>
        </section>
      </div>
      <div v-if="paymentOpen" class="modal" @click.self="closePayment"><section ref="dialog" class="panel" role="dialog" aria-modal="true" aria-labelledby="payment-dialog-title" @keydown="handleDialogKeydown"><button class="close" @click="closePayment">닫기</button><h2 id="payment-dialog-title">추가 결제 금액 입력</h2><p>현장에서 받은 추가 물품 결제 금액을 기록해 주세요.</p><div class="field"><label for="payment-amount">현장 추가 결제 금액</label><input id="payment-amount" ref="amountInput" v-model="amount" class="input" type="number" min="0" step="1" /></div><p v-if="actionError" class="action-error">{{actionError}}</p><button class="btn btn--wide" :disabled="actionLoading||amount===''||Number(amount)<0" @click="completePickup">{{actionLoading?'완료 처리 중...':'수령 완료'}}</button></section></div>
    </template>
  </main>
</template>

<style scoped>
.rejection-dialog { max-height: calc(100dvh - 40px); overflow: auto; }
.rejection-dialog textarea { min-height: 110px; padding: 10px 14px; resize: vertical; }
.rejection-dialog small { justify-self: end; color: var(--muted); }
.rejection-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; }
.rejection-warning { font-weight: 700; color: var(--error-text); }
.btn.rejection-button { background: var(--error); border-color: var(--error-text); color: var(--error-text); }

.heading{display:flex;justify-content:space-between;gap:20px}.progress{display:grid;grid-template-columns:repeat(3,1fr);margin:30px 0;text-align:center}.progress span{padding:13px;color:var(--muted);border-bottom:4px solid var(--border)}.progress span.done{color:var(--text);border-color:var(--brand);font-weight:700}.detail-grid{display:grid;grid-template-columns:minmax(0,1fr) 340px;gap:22px}.detail-grid dl{display:grid;gap:14px}.detail-grid dl div{display:grid;grid-template-columns:110px 1fr}.detail-grid dt{color:var(--muted)}.detail-grid dd{margin:0;font-weight:700}.memo{margin:20px 0;padding:15px;background:var(--tinted);border-radius:8px}.memo p{margin:5px 0 0}.action-panel{display:grid;align-content:start;gap:12px}.action-panel p{color:var(--muted)}.action-panel a{display:grid;place-items:center}.action-error{padding:12px;border-radius:8px;background:var(--error);color:var(--error-text);font-weight:700}.modal{position:fixed;z-index:80;inset:0;display:grid;place-items:center;padding:20px;background:rgb(48 34 28/.55)}.modal section{width:min(460px,100%)}.modal .close{float:right;border:0;background:transparent}.modal .field{margin:18px 0}@media(max-width:760px){.heading{align-items:start;flex-direction:column}.detail-grid{grid-template-columns:1fr}.detail-grid dl div{grid-template-columns:1fr}.progress{font-size:13px}}
</style>
