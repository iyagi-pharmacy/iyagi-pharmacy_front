<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import FilePicker from '../components/FilePicker.vue'
import { conversations, type ConsultationMessage, type ConsultationType } from '../data/mockData'

const route=useRoute();const router=useRouter()
const requestedId=typeof route.query.conversationId==='string'?route.query.conversationId:''
const existing=conversations.find((item)=>item.id===requestedId)
const initialMode=(existing?.type??(typeof route.query.mode==='string'?route.query.mode:'symptom')) as ConsultationType
const greeting=(type:ConsultationType):ConsultationMessage=>({from:'ai',text:type==='interaction'?'함께 복용하려는 두 의약품의 정확한 제품명을 알려주세요.':type==='photo'?'약 사진을 올려주세요. 낱알, 포장 또는 처방전 사진을 사용할 수 있어요.':'안녕하세요. 어떤 증상이 가장 불편한가요? 증상이 시작된 시점도 함께 알려주세요.'})
const mode=ref<ConsultationType>(initialMode)
const currentId=ref(existing?.id??'')
const messages=ref<ConsultationMessage[]>(existing?.messages??[greeting(initialMode)])
const input=ref(typeof route.query.q==='string'?route.query.q:'')
const selectedPhoto=ref<File|null>(null)
const chatEnd=ref<HTMLElement|null>(null)
const title=computed(()=>mode.value==='interaction'?'의약품 병용 확인':mode.value==='photo'?'사진으로 약 식별':'증상 상담')

watch(()=>route.query.conversationId,(id)=>{if(typeof id!=='string'||id===currentId.value)return;const conversation=conversations.find((item)=>item.id===id);if(!conversation)return;currentId.value=conversation.id;mode.value=conversation.type;messages.value=conversation.messages;selectedPhoto.value=null;input.value=''})

const selectMode=(type:ConsultationType)=>{mode.value=type;currentId.value='';messages.value=[greeting(type)];selectedPhoto.value=null;input.value='';router.replace({path:'/consult',query:{mode:type}})}
const persist=()=>{
  if(!currentId.value){currentId.value=String(Math.max(0,...conversations.map((item)=>Number(item.id)||0))+1);conversations.unshift({id:currentId.value,type:mode.value,title:mode.value==='photo'?'새 사진 식별 상담':mode.value==='interaction'?'새 병용 확인 상담':'새 증상 상담',date:'방금 전',messages:messages.value});router.replace({path:'/consult',query:{conversationId:currentId.value}})}
  const conversation=conversations.find((item)=>item.id===currentId.value);if(conversation){conversation.type=mode.value;conversation.messages=messages.value}
}
const onPhoto=(file:File|null)=>{selectedPhoto.value=file}
const openPhotoPicker=async()=>{if(mode.value!=='photo')selectMode('photo');await nextTick();document.getElementById('consult-photo')?.click()}
const send=async()=>{
  const text=input.value.trim()
  if(mode.value==='photo'&&!selectedPhoto.value)return
  if(mode.value!=='photo'&&!text)return
  messages.value.push({from:'user',text:mode.value==='photo'?`${selectedPhoto.value!.name} 사진을 첨부했어요.${text?` ${text}`:''}`:text})
  input.value=''
  if(mode.value==='photo')messages.value.push({from:'ai',text:'사진에서 흰색 정제를 확인했어요. 각인과 모양을 기준으로 식별 후보를 확인해 주세요.',card:'photo'})
  else if(mode.value==='interaction')messages.value.push({from:'ai',text:'입력한 품목을 기준으로 DUR 정보를 확인했어요. 성분 중복과 병용 주의 여부를 약사와 다시 확인해 주세요.'})
  else messages.value.push({from:'ai',text:'말씀하신 증상에는 아세트아미노펜 계열 일반의약품을 고려할 수 있어요. 공식 정보를 확인하고 증상이 지속되면 의료기관을 방문하세요.',card:'drug'})
  persist();await nextTick();chatEnd.value?.scrollIntoView({behavior:'smooth'})
}
</script>

<template><main class="page consult-page"><aside class="consult-sidebar"><p class="eyebrow">AI 약 상담</p><h1>상담 유형</h1><button :class="{active:mode==='symptom'}" @click="selectMode('symptom')">증상 상담</button><button :class="{active:mode==='photo'}" @click="selectMode('photo')">사진으로 약 찾기</button><button :class="{active:mode==='interaction'}" @click="selectMode('interaction')">병용 확인</button><div class="history"><strong>이전 대화</strong><RouterLink v-for="item in conversations.slice(0,2)" :key="item.id" :to="`/consult?conversationId=${item.id}`">{{item.title}}</RouterLink><RouterLink to="/consult/history">전체 대화 보기</RouterLink></div></aside><section class="chat-panel"><nav class="mobile-consult-tools" aria-label="상담 유형"><button :class="{active:mode==='symptom'}" @click="selectMode('symptom')">증상</button><button :class="{active:mode==='photo'}" @click="selectMode('photo')">사진 식별</button><button :class="{active:mode==='interaction'}" @click="selectMode('interaction')">병용 확인</button><RouterLink to="/consult/history">이전 대화</RouterLink></nav><header><div><p class="eyebrow">대화가 이어서 저장돼요</p><h2>{{title}}</h2></div><span class="online">AI 상담 중</span></header><div class="messages" aria-live="polite"><div v-if="mode==='photo'" class="photo-request"><strong>약 사진을 올려주세요</strong><p>낱알, 포장 또는 처방전 사진에서 식별 후보를 찾아요.</p><FilePicker id="consult-photo" accept="image/*" hint="선명한 사진 한 개" :initial-name="selectedPhoto?.name" @change="onPhoto" /></div><article v-for="(item,index) in messages" :key="index" class="message" :class="item.from"><p>{{item.text}}</p><div v-if="item.card" class="result-card"><strong>{{item.card==='photo'?'식별 후보 · 타이레놀정 500mg':'타이레놀정 500mg'}}</strong><span>{{item.card==='photo'?'흰색 장방형 정제 · 각인을 반드시 대조하세요.':'해열·진통에 사용하는 일반의약품'}}</span><dl><div><dt>복용법</dt><dd>성인 1회 1~2정, 1일 3~4회</dd></div><div><dt>주의</dt><dd>다른 아세트아미노펜 제품과 중복 복용하지 마세요.</dd></div></dl><RouterLink :to="{path:'/drugs/1',query:currentId?{conversationId:currentId}:{}}">공식 품목 정보 확인</RouterLink></div></article><div ref="chatEnd"></div></div><form class="chat-input" @submit.prevent="send"><button type="button" aria-label="사진 첨부" @click="openPhotoPicker">사진</button><label class="sr-only" for="consult-message">상담 메시지</label><input id="consult-message" v-model="input" :placeholder="mode==='interaction'?'두 의약품 이름을 입력하세요':mode==='photo'?'사진과 함께 질문을 추가할 수 있어요':'증상이나 약 이름을 입력하세요'" /><button class="send" type="submit">전송</button></form></section></main></template>

<style scoped>
.consult-page{display:grid;grid-template-columns:240px minmax(0,1fr);gap:28px;min-height:calc(100vh - 72px);padding-top:32px}.consult-sidebar{display:grid;align-content:start;gap:8px}.consult-sidebar h1{margin-bottom:16px;font-size:22px}.consult-sidebar button{min-height:46px;padding:0 14px;border:0;border-radius:8px;background:transparent;text-align:left;font-weight:700}.consult-sidebar button.active{background:var(--brand);color:white}.history{display:grid;gap:10px;margin-top:28px;padding-top:20px;border-top:1px solid var(--border)}.history a{color:var(--muted);font-size:13px}.history a:last-child{color:var(--text);font-weight:700;text-decoration:underline}.chat-panel{display:grid;grid-template-rows:auto minmax(0,1fr) auto;min-width:0;min-height:680px;overflow:hidden;border:1px solid var(--border);border-radius:16px;background:var(--raised)}.mobile-consult-tools{display:none}.chat-panel>header{display:flex;align-items:center;justify-content:space-between;gap:20px;padding:20px 24px;border-bottom:1px solid var(--border)}.chat-panel h2{margin:0;font-size:21px}.online{padding:6px 10px;border-radius:999px;background:var(--success);color:var(--success-text);font-size:12px;font-weight:700}.messages{display:flex;flex-direction:column;gap:16px;padding:24px;overflow:auto;background:#faf4e6}.photo-request{display:grid;gap:8px;padding:18px;border:1px solid var(--border);border-radius:12px;background:var(--raised)}.photo-request p{margin:0;color:var(--muted)}.message{display:flex;min-width:0;max-width:min(72%,680px);flex-direction:column}.message p{margin:0;padding:14px 16px;border-radius:12px;background:white;overflow-wrap:anywhere;box-shadow:0 4px 18px rgb(64 48 37/7%)}.message.user{align-self:flex-end}.message.user p{background:var(--pending)}.message.ai{align-self:flex-start}.result-card{display:grid;gap:8px;margin-top:8px;padding:18px;border:1px solid var(--border);border-radius:12px;background:white}.result-card>span{color:var(--muted);font-size:13px}.result-card dl{display:grid;gap:8px;margin:8px 0}.result-card dl div{display:grid;grid-template-columns:60px 1fr;gap:8px}.result-card dt{color:var(--muted)}.result-card dd{margin:0}.result-card a{font-weight:700;text-decoration:underline}.chat-input{display:grid;grid-template-columns:auto 1fr auto;gap:8px;padding:14px;border-top:1px solid var(--border)}.chat-input input{min-width:0;border:0;background:transparent;outline:0}.chat-input button{min-height:42px;padding:0 15px;border:1px solid var(--border);border-radius:8px;background:var(--tinted);font-weight:700}.chat-input .send{border-color:var(--brand);background:var(--brand);color:white}.sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0)}
@media(max-width:720px){.consult-page{display:block;width:100%;padding:0 0 78px}.consult-sidebar{display:none}.chat-panel{grid-template-rows:auto auto minmax(0,1fr) auto;min-height:calc(100vh - 138px);border:0;border-radius:0}.mobile-consult-tools{display:flex;gap:6px;padding:10px 12px;overflow-x:auto;border-bottom:1px solid var(--border)}.mobile-consult-tools button,.mobile-consult-tools a{flex:none;padding:9px 11px;border:1px solid var(--border);border-radius:999px;background:var(--raised);font-size:12px;font-weight:700}.mobile-consult-tools button.active{background:var(--brand);color:white}.message{max-width:88%}.chat-panel>header{padding:16px}.messages{padding:16px}}
</style>
