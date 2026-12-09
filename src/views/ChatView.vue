<script setup lang="ts">
import { nextTick, ref } from 'vue'
const message = ref('')
const messages = ref([{mine:false,text:'안녕하세요, 한빛약국입니다. 처방전 확인 후 예약을 확정했습니다.'},{mine:true,text:'감사합니다. 덴탈 마스크도 한 개 구매할 수 있을까요?'},{mine:false,text:'네, 방문 결제로 준비해 두겠습니다.'}])
const end = ref<HTMLElement|null>(null)
const send = async () => { if(!message.value.trim()) return; messages.value.push({mine:true,text:message.value}); message.value=''; await nextTick(); end.value?.scrollIntoView({behavior:'smooth'}) }
</script>

<template><main class="page chat-page"><section class="booking-summary panel"><p class="eyebrow">예약 확정</p><h1>한빛약국 채팅</h1><p>DL-1202 · 12월 4일 오후 5:00</p><RouterLink to="/reservations/DL-1202">예약 정보 보기</RouterLink></section><section class="booking-chat card"><div class="chat-notice">개인정보와 결제 정보는 채팅에 남기지 마세요.</div><div class="chat-messages"><div v-for="(item,index) in messages" :key="index" :class="['bubble',{mine:item.mine}]">{{ item.text }}</div><div ref="end"></div></div><form @submit.prevent="send"><input v-model="message" placeholder="메시지를 입력하세요" /><button type="submit">전송</button></form></section></main></template>

<style scoped>
.chat-page { display:grid; grid-template-columns:minmax(240px,300px) minmax(0,1fr); gap:24px; min-height:calc(100vh - 72px); padding-top:32px; }.booking-summary { align-self:start; position:sticky; top:96px; }.booking-summary h1 { font-size:24px; }.booking-summary p { color:var(--muted); }.booking-summary a { font-weight:700; text-decoration:underline; }.booking-chat { display:grid; grid-template-rows:auto minmax(0,1fr) auto; min-width:0; min-height:680px; overflow:hidden; }.chat-notice { padding:12px; background:var(--pending); color:var(--pending-text); font-size:12px; text-align:center; }.chat-messages { display:flex; min-width:0; flex-direction:column; gap:12px; padding:24px; overflow:auto; }.bubble { max-width:min(70%,620px); padding:13px 15px; border-radius:12px; background:var(--tinted); overflow-wrap:anywhere; }.bubble.mine { align-self:flex-end; background:var(--brand); color:white; }.booking-chat form { display:grid; grid-template-columns:minmax(0,1fr) auto; gap:8px; padding:12px; border-top:1px solid var(--border); }.booking-chat input { min-width:0; border:0; background:transparent; outline:0; }.booking-chat button { min-height:44px; padding:0 18px; border:0; border-radius:8px; background:var(--brand); color:white; font-weight:700; }
@media(max-width:720px){.chat-page{display:block;width:100%;padding:0 0 76px}.booking-summary{position:static;border-width:0 0 1px;border-radius:0;box-shadow:none}.booking-chat{min-height:calc(100vh - 290px);border:0;border-radius:0}.bubble{max-width:85%}}
</style>
