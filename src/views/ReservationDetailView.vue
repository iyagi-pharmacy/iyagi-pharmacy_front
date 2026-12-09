<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import StatusBadge from '../components/StatusBadge.vue'
import { reservations } from '../data/mockData'

const route = useRoute()
const saved = ref(false)
const memo = ref('덴탈 마스크 1개 추가 요청')
const reservation = computed(() => reservations.find((item) => item.id === route.params.id))
</script>

<template>
  <main class="page page--narrow">
    <section v-if="!reservation" class="empty-state"><h1>예약 정보를 찾을 수 없어요</h1><p>요청한 예약 번호가 존재하지 않거나 접근할 수 없습니다.</p><RouterLink class="btn" to="/reservations">예약 목록으로</RouterLink></section>
    <template v-else>
    <div class="detail-heading"><div><p class="eyebrow">예약 상세</p><h1 class="page-title">{{ reservation.pharmacy }}</h1><p class="page-lead">{{ reservation.date }} · {{ reservation.id }}</p></div><StatusBadge :status="reservation.status" /></div>
    <section class="progress-panel panel">
      <div class="step done"><span>1</span><strong>요청</strong></div><div class="line" :class="{ done: reservation.status !== 'pending' }"></div>
      <div class="step" :class="{ done: reservation.status !== 'pending' }"><span>2</span><strong>약국 확정</strong></div><div class="line" :class="{ done: reservation.status === 'completed' }"></div>
      <div class="step" :class="{ done: reservation.status === 'completed' }"><span>3</span><strong>수령 완료</strong></div>
    </section>
    <div class="detail-grid">
      <section class="panel stack"><h2 class="section-title">예약 정보</h2><dl><div><dt>예약자</dt><dd>{{ reservation.consumer }}</dd></div><div><dt>처방전</dt><dd>전자처방전_예시.pdf</dd></div><div><dt>픽업 시각</dt><dd>{{ reservation.date }}</dd></div><div><dt>예약금</dt><dd>5,000원 · 결제 완료</dd></div></dl></section>
      <section class="panel stack"><h2 class="section-title">추가 요청 메모</h2><textarea v-model="memo" class="textarea"></textarea><p v-if="saved" class="saved">저장되었습니다.</p><button class="btn" @click="saved = true">메모 저장</button></section>
    </div>
    <section class="source-note"><strong>공식 출처와 주의사항</strong><p>처방약 정보는 제품별 공식 허가 자료에서 확인할 수 있어요.</p></section>
    <div v-if="reservation.status === 'confirmed'" class="detail-actions"><RouterLink class="btn btn--secondary" :to="`/chat/${reservation.id}`">약국과 채팅</RouterLink><button class="btn">픽업 안내 확인</button></div>
    </template>
  </main>
</template>

<style scoped>
.detail-heading { display:flex; align-items:start; justify-content:space-between; gap:24px; }
.progress-panel { display:flex; align-items:center; margin:36px 0 24px; }
.step { display:grid; justify-items:center; gap:7px; color:var(--muted); font-size:12px; text-align:center; }
.step span { display:grid; width:26px; height:26px; place-items:center; border-radius:50%; background:var(--disabled); }
.step.done { color:var(--text); }.step.done span { background:var(--brand); color:white; }
.line { flex:1; height:2px; margin:0 8px 24px; background:var(--border); }.line.done { background:var(--brand); }
.detail-grid { display:grid; grid-template-columns:1fr 1fr; gap:24px; }
dl { display:grid; gap:14px; margin:0; } dl div { display:grid; grid-template-columns:90px minmax(0,1fr); gap:14px; } dt { color:var(--muted); } dd { min-width:0; margin:0; font-weight:700; overflow-wrap:anywhere; }
.saved { margin:0; color:var(--success-text); font-size:13px; }
.source-note { margin-top:24px; padding:18px 20px; border-left:4px solid var(--accent); border-radius:0 10px 10px 0; background:var(--tinted); }.source-note p { margin:5px 0 0; color:var(--muted); }
.detail-actions { display:flex; justify-content:flex-end; gap:10px; margin-top:24px; }
@media (max-width:650px) { .detail-grid { grid-template-columns:1fr; } .detail-heading { align-items:start; flex-direction:column; } dl div { grid-template-columns:80px 1fr; } }
</style>
