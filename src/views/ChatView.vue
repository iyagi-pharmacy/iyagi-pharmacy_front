<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { useRoute } from 'vue-router'
import { chatMessages, reservations } from '../data/mockData'

const route=useRoute()
const reservation=computed(()=>reservations.find((item)=>item.id===String(route.params.id)))
const isStaff=computed(()=>route.path.startsWith('/staff/'))
const messages=computed(()=>{const id=reservation.value?.id;if(!id)return [];return chatMessages[id]??(chatMessages[id]=[])})
const detailLink=computed(()=>reservation.value?(isStaff.value?`/staff/reservations/${reservation.value.id}`:`/reservations/${reservation.value.id}`):'/reservations')
const message=ref('')
const end=ref<HTMLElement|null>(null)
const send=async()=>{if(!message.value.trim()||!reservation.value)return;messages.value.push({mine:true,text:message.value.trim()});message.value='';await nextTick();end.value?.scrollIntoView({behavior:'smooth'})}
</script>

<template><main class="page chat-page"><section v-if="!reservation" class="empty-state"><h1>채팅 예약을 찾을 수 없어요</h1><p>예약 목록에서 다시 채팅에 입장해 주세요.</p><RouterLink class="btn" :to="isStaff?'/staff':'/reservations'">예약 목록으로</RouterLink></section><template v-else><section class="booking-summary panel"><p class="eyebrow">{{reservation.status==='confirmed'?'예약 확정':'예약 채팅'}}</p><h1>{{reservation.pharmacy}} 채팅</h1><p>{{reservation.id}} · {{reservation.date}}</p><RouterLink :to="detailLink">예약 정보 보기</RouterLink></section><section class="booking-chat card"><div class="chat-notice">개인정보와 결제 정보는 채팅에 남기지 마세요.</div><div class="chat-messages"><div v-if="messages.length===0" class="empty-message">아직 주고받은 메시지가 없어요.</div><div v-for="(item,index) in messages" :key="index" :class="['bubble',{mine:item.mine}]">{{item.text}}</div><div ref="end"></div></div><form @submit.prevent="send"><label class="sr-only" for="chat-message">메시지</label><input id="chat-message" v-model="message" placeholder="메시지를 입력하세요" /><button type="submit">전송</button></form></section></template></main></template>

<style scoped>
.chat-page { display:grid; grid-template-columns:minmax(240px,300px) minmax(0,1fr); gap:24px; min-height:calc(100vh - 72px); padding-top:32px; }.chat-page>.empty-state{grid-column:1/-1}.booking-summary { align-self:start; position:sticky; top:96px; }.booking-summary h1 { font-size:24px; }.booking-summary p { color:var(--muted); }.booking-summary a { font-weight:700; text-decoration:underline; }.booking-chat { display:grid; grid-template-rows:auto minmax(0,1fr) auto; min-width:0; min-height:680px; overflow:hidden; }.chat-notice { padding:12px; background:var(--pending); color:var(--pending-text); font-size:12px; text-align:center; }.chat-messages { display:flex; min-width:0; flex-direction:column; gap:12px; padding:24px; overflow:auto; }.empty-message{margin:auto;color:var(--muted)}.bubble { max-width:min(70%,620px); padding:13px 15px; border-radius:12px; background:var(--tinted); overflow-wrap:anywhere; }.bubble.mine { align-self:flex-end; background:var(--brand); color:white; }.booking-chat form { display:grid; grid-template-columns:minmax(0,1fr) auto; gap:8px; padding:12px; border-top:1px solid var(--border); }.booking-chat input { min-width:0; border:0; background:transparent; outline:0; }.booking-chat button { min-height:44px; padding:0 18px; border:0; border-radius:8px; background:var(--brand); color:white; font-weight:700; }.sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0)}
@media(max-width:720px){.chat-page{display:block;width:100%;padding:0 0 76px}.booking-summary{position:static;border-width:0 0 1px;border-radius:0;box-shadow:none}.booking-chat{min-height:calc(100vh - 290px);border:0;border-radius:0}.bubble{max-width:85%}}
</style>
