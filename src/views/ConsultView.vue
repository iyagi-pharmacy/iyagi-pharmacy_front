<script setup lang="ts">
import { nextTick, ref } from 'vue'
import { useRoute } from 'vue-router'
import FilePicker from '../components/FilePicker.vue'

interface Message { from: 'user' | 'ai'; text: string; card?: boolean }
const route = useRoute()
const input = ref(typeof route.query.q === 'string' ? route.query.q : '')
const mode = ref(typeof route.query.mode === 'string' ? route.query.mode : 'symptom')
const messages = ref<Message[]>([
  { from: 'ai', text: mode.value === 'interaction' ? '함께 복용하려는 두 의약품의 정확한 제품명을 알려주세요.' : '안녕하세요. 어떤 증상이 가장 불편한가요? 증상이 시작된 시점도 함께 알려주세요.' },
])
const chatEnd = ref<HTMLElement | null>(null)
const send = async () => {
  if (!input.value.trim()) return
  messages.value.push({ from: 'user', text: input.value })
  input.value = ''
  messages.value.push({ from: 'ai', text: mode.value === 'interaction' ? '입력한 품목을 기준으로 DUR 정보를 확인했어요. 두 제품 사이에 확인된 병용 금기 정보는 없지만, 개인 상태에 따라 약사와 상담해 주세요.' : '말씀하신 증상에는 아세트아미노펜 계열 일반의약품을 고려할 수 있어요. 아래 공식 정보를 확인하고, 증상이 지속되면 의료기관을 방문하세요.', card: true })
  await nextTick(); chatEnd.value?.scrollIntoView({ behavior: 'smooth' })
}
</script>

<template>
  <main class="page consult-page">
    <aside class="consult-sidebar">
      <p class="eyebrow">AI 약 상담</p><h1>상담 유형</h1>
      <button :class="{ active: mode === 'symptom' }" @click="mode = 'symptom'">증상 상담</button>
      <button :class="{ active: mode === 'photo' }" @click="mode = 'photo'">사진으로 약 찾기</button>
      <button :class="{ active: mode === 'interaction' }" @click="mode = 'interaction'">병용 확인</button>
      <div class="history"><strong>이전 대화</strong><span>감기약 복용 문의</span><span>비타민 D 함께 먹기</span><RouterLink to="/consult/history">전체 대화 보기</RouterLink></div>
    </aside>
    <section class="chat-panel">
      <header><div><p class="eyebrow">대화가 이어서 저장돼요</p><h2>{{ mode === 'interaction' ? '의약품 병용 확인' : mode === 'photo' ? '사진으로 약 식별' : '증상 상담' }}</h2></div><span class="online">AI 상담 중</span></header>
      <div class="messages" aria-live="polite">
        <div v-if="mode==='photo'" class="photo-request"><strong>약 사진을 올려주세요</strong><p>낱알, 포장 또는 처방전 사진에서 식별 후보를 찾아요.</p><FilePicker id="consult-photo" accept="image/*" hint="선명한 사진 한 개" /></div>
        <article v-for="(message, index) in messages" :key="index" class="message" :class="message.from">
          <p>{{ message.text }}</p>
          <div v-if="message.card" class="result-card"><strong>타이레놀정 500mg</strong><span>해열·진통에 사용하는 일반의약품</span><dl><div><dt>복용법</dt><dd>성인 1회 1~2정, 1일 3~4회</dd></div><div><dt>주의</dt><dd>다른 아세트아미노펜 제품과 중복 복용하지 마세요.</dd></div></dl><RouterLink to="/drugs/1">공식 품목 정보 확인</RouterLink></div>
        </article>
        <div ref="chatEnd"></div>
      </div>
      <form class="chat-input" @submit.prevent="send"><button type="button" aria-label="사진 첨부">사진</button><input v-model="input" :placeholder="mode === 'interaction' ? '두 의약품 이름을 입력하세요' : '증상이나 약 이름을 입력하세요'" /><button class="send" type="submit">전송</button></form>
    </section>
  </main>
</template>

<style scoped>
.consult-page { display:grid; grid-template-columns:240px minmax(0,1fr); gap:28px; min-height:calc(100vh - 72px); padding-top:32px; }
.consult-sidebar { display:grid; align-content:start; gap:8px; }.consult-sidebar h1 { margin-bottom:16px; font-size:22px; }
.consult-sidebar button { min-height:46px; padding:0 14px; border:0; border-radius:8px; background:transparent; text-align:left; font-weight:700; }.consult-sidebar button.active { background:var(--brand); color:white; }
.history { display:grid; gap:10px; margin-top:28px; padding-top:20px; border-top:1px solid var(--border); }.history span { color:var(--muted); font-size:13px; }
.history a { font-size:13px; font-weight:700; text-decoration:underline; }
.chat-panel { display:grid; grid-template-rows:auto minmax(0,1fr) auto; min-width:0; min-height:680px; overflow:hidden; border:1px solid var(--border); border-radius:16px; background:var(--raised); }
.chat-panel > header { display:flex; align-items:center; justify-content:space-between; gap:20px; padding:20px 24px; border-bottom:1px solid var(--border); }.chat-panel h2 { margin:0; font-size:21px; }.online { padding:6px 10px; border-radius:999px; background:var(--success); color:var(--success-text); font-size:12px; font-weight:700; }
.messages { display:flex; flex-direction:column; gap:16px; padding:24px; overflow:auto; background:#faf4e6; }
.photo-request { display:grid; gap:8px; padding:18px; border:1px solid var(--border); border-radius:12px; background:var(--raised); }.photo-request p { margin:0; color:var(--muted); }
.message { display:flex; min-width:0; flex-direction:column; max-width:min(72%,680px); }.message p { margin:0; padding:14px 16px; border-radius:12px; background:white; overflow-wrap:anywhere; box-shadow:0 4px 18px rgb(64 48 37 / 7%); }.message.user { align-self:flex-end; }.message.user p { background:var(--pending); }.message.ai { align-self:flex-start; }
.result-card { display:grid; gap:8px; margin-top:8px; padding:18px; border:1px solid var(--border); border-radius:12px; background:white; }.result-card > span { color:var(--muted); font-size:13px; }.result-card dl { display:grid; gap:8px; margin:8px 0; }.result-card dl div { display:grid; grid-template-columns:60px 1fr; gap:8px; }.result-card dt { color:var(--muted); }.result-card dd { margin:0; }.result-card a { font-weight:700; text-decoration:underline; }
.chat-input { display:grid; grid-template-columns:auto 1fr auto; gap:8px; padding:14px; border-top:1px solid var(--border); }.chat-input input { min-width:0; border:0; background:transparent; outline:0; }.chat-input button { min-height:42px; padding:0 15px; border:1px solid var(--border); border-radius:8px; background:var(--tinted); font-weight:700; }.chat-input .send { border-color:var(--brand); background:var(--brand); color:white; }
@media (max-width:720px) { .consult-page { display:block; width:100%; padding:0 0 78px; }.consult-sidebar { display:none; }.chat-panel { min-height:calc(100vh - 138px); border:0; border-radius:0; }.message { max-width:88%; }.chat-panel > header { padding:16px; }.messages { padding:16px; } }
</style>
