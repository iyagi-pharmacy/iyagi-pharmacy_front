<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { useRoute } from 'vue-router'
import StatusBadge from '../components/StatusBadge.vue'
import { reservations } from '../data/mockData'

const route=useRoute()
const reservation=computed(()=>reservations.find((item)=>item.id===String(route.params.id)))
const paymentOpen=ref(false)
const amount=ref('')
const amountInput=ref<HTMLInputElement|null>(null)
const dialog=ref<HTMLElement|null>(null)
const opener=ref<HTMLElement|null>(null)

const confirmReservation=()=>{if(reservation.value?.status==='pending')reservation.value.status='confirmed'}
const openPayment=async(event:MouseEvent)=>{opener.value=event.currentTarget as HTMLElement;amount.value=reservation.value?.paymentAmount?.toString()??'';paymentOpen.value=true;await nextTick();amountInput.value?.focus()}
const closePayment=async()=>{paymentOpen.value=false;await nextTick();opener.value?.focus()}
const completePickup=()=>{const value=Number(amount.value);if(!reservation.value||!Number.isFinite(value)||value<0)return;reservation.value.paymentAmount=value;reservation.value.status='completed';closePayment()}
const handleDialogKeydown=(event:KeyboardEvent)=>{
  if(event.key==='Escape'){event.preventDefault();closePayment();return}
  if(event.key!=='Tab'||!dialog.value)return
  const focusable=[...dialog.value.querySelectorAll<HTMLElement>('button:not([disabled]),input:not([disabled]),a[href]')]
  if(!focusable.length)return
  const first=focusable[0]!,last=focusable[focusable.length-1]!
  if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus()}
  else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus()}
}
</script>

<template><main class="page"><section v-if="!reservation" class="empty-state"><h1>예약 정보를 찾을 수 없어요</h1><p>담당 약국 예약 목록에서 다시 선택해 주세요.</p><RouterLink class="btn" to="/staff">예약 목록으로</RouterLink></section><template v-else><div class="heading"><div><p class="eyebrow">{{reservation.pharmacy}} 예약 업무</p><h1 class="page-title">픽업 요청 {{reservation.id}}</h1><p class="page-lead">전자처방전과 요청사항을 확인하고 상태를 처리하세요.</p></div><StatusBadge :status="reservation.status" /></div><section class="progress panel"><span class="done">요청</span><span :class="{done:reservation.status!=='pending'}">예약 확정</span><span :class="{done:reservation.status==='completed'}">수령 완료</span></section><div class="detail-grid"><section class="panel"><h2>신청자·처방전</h2><dl><div><dt>신청자</dt><dd>{{reservation.consumer}}</dd></div><div><dt>방문 시간</dt><dd>{{reservation.date}}</dd></div><div><dt>처방전</dt><dd>{{reservation.prescriptionName}}</dd></div><div><dt>결제</dt><dd>예약금 {{reservation.depositAmount.toLocaleString()}}원 결제 완료</dd></div></dl><div class="memo"><strong>추가 요청</strong><p>{{reservation.memo}}</p></div></section><aside class="panel action-panel"><template v-if="reservation.status==='pending'"><h2>조제 가능 여부</h2><p>확정 시 예약 채팅방이 같은 처리 흐름에서 한 번 생성됩니다.</p><button class="btn" @click="confirmReservation">조제 가능 · 예약 확정</button><button class="btn btn--secondary">예약 처리 불가</button></template><template v-else-if="reservation.status==='confirmed'"><h2>확정된 픽업 준비</h2><p>소비자가 방문하면 현장 결제 금액을 입력하고 수령을 완료하세요.</p><RouterLink class="btn btn--secondary" :to="`/staff/chat/${reservation.id}`">소비자와 채팅</RouterLink><button class="btn" @click="openPayment">픽업 완료 처리</button></template><template v-else><h2>픽업 완료</h2><p>소비자에게 수령 완료 상태가 반영되었습니다.</p><strong>현장 결제 {{(reservation.paymentAmount??0).toLocaleString()}}원</strong><RouterLink class="btn" to="/staff">예약 목록으로</RouterLink></template></aside></div><div v-if="paymentOpen" class="modal" @click.self="closePayment"><section ref="dialog" class="panel" role="dialog" aria-modal="true" aria-labelledby="payment-dialog-title" @keydown="handleDialogKeydown"><button class="close" type="button" aria-label="결제 금액 입력 닫기" @click="closePayment">닫기</button><h2 id="payment-dialog-title">결제 금액 입력</h2><p>현장에서 받은 추가 물품 결제 금액을 기록해 주세요.</p><div class="field"><label for="payment-amount">현장 결제 금액</label><input id="payment-amount" ref="amountInput" v-model="amount" class="input" inputmode="numeric" type="number" min="0" placeholder="금액을 입력하세요" /></div><button class="btn btn--wide" :disabled="amount===''||Number(amount)<0" @click="completePickup">수령 완료</button></section></div></template></main></template>

<style scoped>.heading{display:flex;justify-content:space-between;gap:20px}.progress{display:grid;grid-template-columns:repeat(3,1fr);margin:30px 0;text-align:center}.progress span{padding:13px;color:var(--muted);border-bottom:4px solid var(--border)}.progress span.done{color:var(--text);border-color:var(--brand);font-weight:700}.detail-grid{display:grid;grid-template-columns:minmax(0,1fr) 340px;gap:22px}.detail-grid dl{display:grid;gap:14px}.detail-grid dl div{display:grid;grid-template-columns:110px 1fr}.detail-grid dt{color:var(--muted)}.detail-grid dd{margin:0;font-weight:700}.memo{margin-top:20px;padding:15px;background:var(--tinted);border-radius:8px}.memo p{margin:5px 0 0}.action-panel{display:grid;align-content:start;gap:12px}.action-panel p{color:var(--muted)}.action-panel a{display:grid;place-items:center}.modal{position:fixed;z-index:80;inset:0;display:grid;place-items:center;padding:20px;background:rgb(48 34 28/.55)}.modal section{width:min(460px,100%)}.modal .close{float:right;border:0;background:transparent}.modal .field{margin:18px 0}.modal button:disabled{background:var(--disabled);color:var(--muted)}@media(max-width:760px){.heading{align-items:start;flex-direction:column}.detail-grid{grid-template-columns:1fr}.detail-grid dl div{grid-template-columns:1fr}.progress{font-size:13px}}</style>
