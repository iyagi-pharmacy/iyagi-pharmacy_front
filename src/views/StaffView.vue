<script setup lang="ts">
import { ref } from 'vue'
import StatusBadge from '../components/StatusBadge.vue'
import { reservations } from '../data/mockData'
const selected = ref(reservations[0]!)
const confirmed = ref(false)
</script>

<template>
  <main class="page">
    <p class="eyebrow">한빛약국 담당자</p><h1 class="page-title">예약 업무</h1><p class="page-lead">소속 약국에 접수된 처방전을 확인하고 픽업 가능 여부를 처리하세요.</p>
    <div class="staff-layout"><section class="panel reservation-table"><div class="table-head"><strong>예약번호</strong><strong>신청자</strong><strong>방문 시간</strong><strong>상태</strong></div><button v-for="item in reservations" :key="item.id" @click="selected=item"><strong>{{ item.id }}</strong><span>{{ item.consumer }}</span><span>{{ item.date.replace('12월 9일 ','') }}</span><StatusBadge :status="item.status" /></button></section>
      <aside class="panel staff-detail"><StatusBadge :status="confirmed ? 'confirmed' : selected.status" /><h2>{{ selected.consumer }} · {{ selected.id }}</h2><p>{{ selected.date }}</p><dl><div><dt>처방전</dt><dd>전자처방전_예시.pdf</dd></div><div><dt>테스트 결제</dt><dd>5,000원 결제 완료</dd></div></dl><RouterLink class="prescription" :to="`/staff/reservations/${selected.id}`">처방전과 요청 메모 확인</RouterLink><button class="btn btn--wide" :disabled="confirmed" @click="confirmed=true">{{ confirmed ? '예약 확정 완료' : '조제 가능 · 예약 확정' }}</button><p class="helper">확정 시 예약 채팅방이 한 번만 생성되는 흐름을 가정한 목업입니다.</p></aside>
    </div>
  </main>
</template>

<style scoped>
.staff-layout { display:grid; grid-template-columns:minmax(0,1fr) minmax(300px,360px); align-items:start; gap:24px; margin-top:36px; }.reservation-table { padding:0; overflow:hidden; }.table-head,.reservation-table > button { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)) minmax(120px,1.2fr) minmax(90px,1fr); align-items:center; gap:12px; width:100%; padding:16px 18px; border:0; border-bottom:1px solid var(--border); background:transparent; text-align:left; }.table-head { background:var(--tinted); font-size:13px; }.reservation-table > button:hover { background:#faf4e6; }
.staff-detail { position:sticky; top:96px; display:grid; gap:15px; }.staff-detail h2 { margin:0; }.staff-detail > p { color:var(--muted); }.staff-detail dl { display:grid; gap:12px; margin:0; }.staff-detail dl div { display:flex; justify-content:space-between; gap:15px; }.staff-detail dt { color:var(--muted); }.staff-detail dd { margin:0; font-weight:700; }.prescription { padding:13px; border-radius:8px; background:var(--tinted); font-weight:700; }.staff-detail button:disabled { border-color:var(--disabled); background:var(--disabled); color:var(--muted); cursor:default; }
@media (max-width:850px) { .staff-layout { grid-template-columns:1fr; }.staff-detail { position:static; }.table-head { display:none; }.reservation-table > button { grid-template-columns:1fr 1fr; }.reservation-table > button :deep(.status) { justify-self:end; } }
</style>
