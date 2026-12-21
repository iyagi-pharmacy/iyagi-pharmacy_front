<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { getPickupReservation, getStaffPickupReservation } from '../lib/pickupReservations'
import { useAuthStore } from '../stores/auth'

const route=useRoute()
const auth=useAuthStore()
const reservation=ref<{id:number;number:string;pharmacy:string;pickupAt:string}|null>(null)
const loading=ref(true)
const error=ref('')
const retry=ref(0)
const message=ref('')
const messages=ref<{mine:boolean;text:string}[]>([])
const end=ref<HTMLElement|null>(null)
const isStaff=computed(()=>auth.isStaff)
const detailLink=computed(()=>reservation.value?(isStaff.value?`/staff/reservations/${reservation.value.id}`:`/reservations/${reservation.value.id}`):(isStaff.value?'/staff':'/reservations'))

function formatDateTime(value:string){const date=new Date(value);return Number.isNaN(date.getTime())?value:new Intl.DateTimeFormat('ko-KR',{month:'long',day:'numeric',weekday:'short',hour:'numeric',minute:'2-digit'}).format(date)}

watch([()=>route.params.id,retry],async([id],_previous,onCleanup)=>{
  const reservationId=Number(id);reservation.value=null;error.value='';messages.value=[]
  if(!Number.isInteger(reservationId)||reservationId<=0){loading.value=false;error.value='올바르지 않은 예약 번호입니다.';return}
  const request=new AbortController();onCleanup(()=>request.abort());loading.value=true
  try{
    const detail=isStaff.value?await getStaffPickupReservation(reservationId,request.signal):await getPickupReservation(reservationId,request.signal)
    if (detail.status === 'CANCELLED') throw new Error('취소된 예약으로 더 이상 메시지를 보낼 수 없습니다.')
    if (detail.status === 'REJECTED') throw new Error('거절된 예약은 채팅을 이용할 수 없어요.')
    if(!request.signal.aborted)reservation.value={id:detail.reservationId,number:detail.reservationNumber,pharmacy:detail.pharmacy.name,pickupAt:detail.pickupAt}
  }catch(caught){if(!request.signal.aborted)error.value=caught instanceof Error?caught.message:'채팅 예약을 불러오지 못했어요.'}
  finally{if(!request.signal.aborted)loading.value=false}
},{immediate:true})

async function send(){if(!message.value.trim()||!reservation.value)return;messages.value.push({mine:true,text:message.value.trim()});message.value='';await nextTick();end.value?.scrollIntoView({behavior:'smooth'})}
</script>

<template>
  <main class="page chat-page">
    <section v-if="loading" class="empty-state" role="status">예약 채팅을 불러오고 있어요.</section>
    <section v-else-if="!reservation" class="empty-state"><h1>채팅 예약을 열 수 없어요</h1><p role="alert">{{error}}</p><button class="btn" @click="retry++">다시 시도</button><RouterLink class="btn btn--secondary" :to="isStaff?'/staff':'/reservations'">예약 목록으로</RouterLink></section>
    <template v-else><section class="booking-summary panel"><p class="eyebrow">예약 채팅</p><h1>{{reservation.pharmacy}} 채팅</h1><p>{{reservation.number}} · {{formatDateTime(reservation.pickupAt)}}</p><RouterLink :to="detailLink">예약 정보 보기</RouterLink></section><section class="booking-chat card"><div class="chat-notice">메시지 API 연결 전 임시 대화 화면입니다. 개인정보와 결제 정보는 남기지 마세요.</div><div class="chat-messages"><div v-if="messages.length===0" class="empty-message">아직 주고받은 메시지가 없어요.</div><div v-for="(item,index) in messages" :key="index" :class="['bubble',{mine:item.mine}]">{{item.text}}</div><div ref="end"></div></div><form @submit.prevent="send"><label class="sr-only" for="chat-message">메시지</label><input id="chat-message" v-model="message" placeholder="메시지를 입력하세요" /><button type="submit">전송</button></form></section></template>
  </main>
</template>

<style scoped>
.chat-page{display:grid;gap:20px}.booking-summary{display:grid;gap:7px}.booking-summary h1,.booking-summary p{margin:0}.booking-summary>a{justify-self:start;margin-top:4px;font-weight:700;text-decoration:underline}.booking-chat{display:grid;grid-template-rows:auto minmax(320px,1fr) auto;min-height:540px;padding:0;overflow:hidden}.chat-notice{padding:12px 18px;background:var(--tinted);color:var(--muted);font-size:12px;text-align:center}.chat-messages{display:flex;flex-direction:column;gap:10px;padding:20px;overflow:auto}.empty-message{margin:auto;color:var(--muted)}.bubble{align-self:flex-start;max-width:min(75%,520px);padding:11px 14px;border-radius:4px 14px 14px;background:var(--tinted)}.bubble.mine{align-self:flex-end;border-radius:14px 4px 14px 14px;background:var(--brand);color:white}.booking-chat form{display:grid;grid-template-columns:1fr auto;gap:8px;padding:14px;border-top:1px solid var(--border)}.booking-chat input{min-width:0;padding:0 14px;border:1px solid var(--border);border-radius:8px}.booking-chat button{min-height:44px;padding:0 18px;border:0;border-radius:8px;background:var(--brand);color:white;font-weight:700}
</style>
