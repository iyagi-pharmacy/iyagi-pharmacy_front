<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import StatusBadge from '../components/StatusBadge.vue'
import {
  completeStaffPickupReservation,
  confirmStaffPickupReservation,
  getStaffPickupPrescription,
  getStaffPickupReservation,
  PickupReservationError,
  type StaffPickupReservationDetail,
} from '../lib/pickupReservations'

const route=useRoute()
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

const uiStatus=computed<'pending'|'confirmed'|'completed'|'failed'>(()=>{
  if(reservation.value?.status==='PENDING_CONFIRMATION')return'pending'
  if(reservation.value?.status==='CONFIRMED')return'confirmed'
  if(reservation.value?.status==='COMPLETED')return'completed'
  return'failed'
})
const statusLabel=computed(()=>({PENDING_CONFIRMATION:'확인 대기',CONFIRMED:'예약 확정',COMPLETED:'수령 완료',CANCELLED:'예약 취소',REJECTED:'예약 거절'})[reservation.value?.status??'PENDING_CONFIRMATION'])

function formatDateTime(value:string|null|undefined){if(!value)return'-';const date=new Date(value);return Number.isNaN(date.getTime())?value:new Intl.DateTimeFormat('ko-KR',{year:'numeric',month:'long',day:'numeric',weekday:'short',hour:'numeric',minute:'2-digit'}).format(date)}

watch([()=>route.params.id,retry],async([id],_previous,onCleanup)=>{
  const reservationId=Number(id);reservation.value=null;error.value='';errorStatus.value=null
  if(!Number.isInteger(reservationId)||reservationId<=0){loading.value=false;errorStatus.value=404;error.value='올바르지 않은 예약 번호입니다.';return}
  const request=new AbortController();onCleanup(()=>request.abort());loading.value=true
  try{const detail=await getStaffPickupReservation(reservationId,request.signal);if(!request.signal.aborted)reservation.value=detail}
  catch(caught){if(request.signal.aborted)return;errorStatus.value=caught instanceof PickupReservationError?caught.status:0;error.value=caught instanceof Error?caught.message:'예약 정보를 불러오지 못했어요.'}
  finally{if(!request.signal.aborted)loading.value=false}
},{immediate:true})

async function confirmReservation(){if(!reservation.value||actionLoading.value)return;actionLoading.value=true;actionError.value='';try{const result=await confirmStaffPickupReservation(reservation.value.reservationId);reservation.value={...reservation.value,status:result.status,confirmedAt:result.confirmedAt}}catch(caught){actionError.value=caught instanceof Error?caught.message:'예약을 확정하지 못했어요.'}finally{actionLoading.value=false}}
async function openPrescription(){if(!reservation.value||documentLoading.value)return;documentLoading.value=true;actionError.value='';try{const blob=await getStaffPickupPrescription(reservation.value.reservationId);const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download=reservation.value.prescription.fileName;link.click();window.setTimeout(()=>URL.revokeObjectURL(url),60_000)}catch(caught){actionError.value=caught instanceof Error?caught.message:'처방전을 불러오지 못했어요.'}finally{documentLoading.value=false}}
const openPayment=async(event:MouseEvent)=>{opener.value=event.currentTarget as HTMLElement;amount.value=String(reservation.value?.additionalPaymentAmount??0);paymentOpen.value=true;await nextTick();amountInput.value?.focus()}
const closePayment=async()=>{if(actionLoading.value)return;paymentOpen.value=false;await nextTick();opener.value?.focus()}
async function completePickup(){const value=Number(amount.value);if(!reservation.value||actionLoading.value||!Number.isInteger(value)||value<0)return;actionLoading.value=true;actionError.value='';try{const result=await completeStaffPickupReservation(reservation.value.reservationId,value);reservation.value={...reservation.value,status:result.status,additionalPaymentAmount:result.additionalPaymentAmount,completedAt:result.completedAt};paymentOpen.value=false;await nextTick();opener.value?.focus()}catch(caught){actionError.value=caught instanceof Error?caught.message:'수령 완료를 처리하지 못했어요.'}finally{actionLoading.value=false}}
function handleDialogKeydown(event:KeyboardEvent){if(event.key==='Escape'){event.preventDefault();void closePayment();return}if(event.key!=='Tab'||!dialog.value)return;const focusable=[...dialog.value.querySelectorAll<HTMLElement>('button:not([disabled]),input:not([disabled])')];if(!focusable.length)return;const first=focusable[0]!,last=focusable[focusable.length-1]!;if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus()}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus()}}
</script>

<template>
  <main class="page">
    <section v-if="loading" class="empty-state" role="status">예약 상세를 불러오고 있어요.</section>
    <section v-else-if="!reservation" class="empty-state"><h1>{{errorStatus===403?'예약을 열 수 없어요':'예약 정보를 찾을 수 없어요'}}</h1><p role="alert">{{error}}</p><button v-if="errorStatus!==403&&errorStatus!==404" class="btn" @click="retry++">다시 시도</button><RouterLink class="btn btn--secondary" to="/staff">예약 목록으로</RouterLink></section>
    <template v-else>
      <div class="heading"><div><p class="eyebrow">{{reservation.pharmacy.name}} 예약 업무</p><h1 class="page-title">픽업 요청 {{reservation.reservationNumber}}</h1><p class="page-lead">전자처방전과 요청사항을 확인하고 상태를 처리하세요.</p></div><StatusBadge :status="uiStatus" :label="statusLabel" /></div>
      <section class="progress panel"><span class="done">요청</span><span :class="{done:reservation.status==='CONFIRMED'||reservation.status==='COMPLETED'}">예약 확정</span><span :class="{done:reservation.status==='COMPLETED'}">수령 완료</span></section>
      <p v-if="actionError" class="action-error" role="alert">{{actionError}}</p>
      <div class="detail-grid"><section class="panel"><h2>신청자·처방전</h2><dl><div><dt>신청자</dt><dd>{{reservation.consumer.name}}</dd></div><div><dt>연락처</dt><dd>{{reservation.consumer.phone||'정보 없음'}}</dd></div><div><dt>방문 시간</dt><dd>{{formatDateTime(reservation.pickupAt)}}</dd></div><div><dt>처방전</dt><dd>{{reservation.prescription.fileName}}</dd></div><div><dt>예약금</dt><dd>{{reservation.payment.amount.toLocaleString()}}원 · {{reservation.payment.status==='PAID'?'결제 완료':reservation.payment.status}}</dd></div></dl><div class="memo"><strong>추가 요청</strong><p>{{reservation.requestMemo||'없음'}}</p></div><button class="btn btn--secondary" :disabled="documentLoading" @click="openPrescription">{{documentLoading?'처방전 불러오는 중...':'처방전 확인'}}</button></section>
        <aside class="panel action-panel"><template v-if="reservation.status==='PENDING_CONFIRMATION'"><h2>조제 가능 여부</h2><p>확정 시 예약 채팅방이 같은 트랜잭션에서 한 번 생성됩니다.</p><button class="btn" :disabled="actionLoading" @click="confirmReservation">{{actionLoading?'확정 처리 중...':'조제 가능 · 예약 확정'}}</button></template><template v-else-if="reservation.status==='CONFIRMED'"><h2>확정된 픽업 준비</h2><p>소비자가 방문하면 현장 추가 결제 금액을 입력하고 수령을 완료하세요.</p><RouterLink class="btn btn--secondary" :to="`/staff/chat/${reservation.reservationId}`">소비자와 채팅</RouterLink><button class="btn" @click="openPayment">픽업 완료 처리</button></template><template v-else-if="reservation.status==='COMPLETED'"><h2>픽업 완료</h2><p>{{formatDateTime(reservation.completedAt)}}에 수령 완료됐어요.</p><strong>현장 추가 결제 {{(reservation.additionalPaymentAmount??0).toLocaleString()}}원</strong><RouterLink class="btn" to="/staff">예약 목록으로</RouterLink></template><template v-else><h2>{{statusLabel}}</h2><p>종료된 예약입니다.</p><RouterLink class="btn" to="/staff">예약 목록으로</RouterLink></template></aside></div>
      <div v-if="paymentOpen" class="modal" @click.self="closePayment"><section ref="dialog" class="panel" role="dialog" aria-modal="true" aria-labelledby="payment-dialog-title" @keydown="handleDialogKeydown"><button class="close" @click="closePayment">닫기</button><h2 id="payment-dialog-title">추가 결제 금액 입력</h2><p>현장에서 받은 추가 물품 결제 금액을 기록해 주세요.</p><div class="field"><label for="payment-amount">현장 추가 결제 금액</label><input id="payment-amount" ref="amountInput" v-model="amount" class="input" type="number" min="0" step="1" /></div><p v-if="actionError" class="action-error">{{actionError}}</p><button class="btn btn--wide" :disabled="actionLoading||amount===''||Number(amount)<0" @click="completePickup">{{actionLoading?'완료 처리 중...':'수령 완료'}}</button></section></div>
    </template>
  </main>
</template>

<style scoped>
.heading{display:flex;justify-content:space-between;gap:20px}.progress{display:grid;grid-template-columns:repeat(3,1fr);margin:30px 0;text-align:center}.progress span{padding:13px;color:var(--muted);border-bottom:4px solid var(--border)}.progress span.done{color:var(--text);border-color:var(--brand);font-weight:700}.detail-grid{display:grid;grid-template-columns:minmax(0,1fr) 340px;gap:22px}.detail-grid dl{display:grid;gap:14px}.detail-grid dl div{display:grid;grid-template-columns:110px 1fr}.detail-grid dt{color:var(--muted)}.detail-grid dd{margin:0;font-weight:700}.memo{margin:20px 0;padding:15px;background:var(--tinted);border-radius:8px}.memo p{margin:5px 0 0}.action-panel{display:grid;align-content:start;gap:12px}.action-panel p{color:var(--muted)}.action-panel a{display:grid;place-items:center}.action-error{padding:12px;border-radius:8px;background:var(--error);color:var(--error-text);font-weight:700}.modal{position:fixed;z-index:80;inset:0;display:grid;place-items:center;padding:20px;background:rgb(48 34 28/.55)}.modal section{width:min(460px,100%)}.modal .close{float:right;border:0;background:transparent}.modal .field{margin:18px 0}@media(max-width:760px){.heading{align-items:start;flex-direction:column}.detail-grid{grid-template-columns:1fr}.detail-grid dl div{grid-template-columns:1fr}.progress{font-size:13px}}
</style>
