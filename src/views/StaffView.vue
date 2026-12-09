<script setup lang="ts">
import { computed, ref } from 'vue'
import StatusBadge from '../components/StatusBadge.vue'
import { reservations } from '../data/mockData'
const selectedId = ref(reservations[0]!.id)
const selected = computed(() => reservations.find((item) => item.id === selectedId.value)!)
const confirmSelected = () => { if (selected.value.status === 'pending') selected.value.status = 'confirmed' }
</script>

<template>
  <main class="page">
    <p class="eyebrow">한빛약국 담당자</p><h1 class="page-title">예약 업무</h1><p class="page-lead">소속 약국에 접수된 처방전을 확인하고 픽업 가능 여부를 처리하세요.</p>
    <div class="staff-layout"><section class="panel reservation-table"><div class="table-head"><strong>예약번호</strong><strong>신청자</strong><strong>방문 시간</strong><strong>상태</strong></div><button v-for="item in reservations" :key="item.id" :class="{selected:selectedId===item.id}" @click="selectedId=item.id"><strong>{{ item.id }}</strong><span>{{ item.consumer }}</span><span>{{ item.date }}</span><StatusBadge :status="item.status" /></button></section>
      <aside class="panel staff-detail"><StatusBadge :status="selected.status" /><h2>{{ selected.consumer }} · {{ selected.id }}</h2><p>{{ selected.date }}</p><dl><div><dt>처방전</dt><dd>{{selected.prescriptionName}}</dd></div><div><dt>테스트 결제</dt><dd>{{selected.depositAmount.toLocaleString()}}원 결제 완료</dd></div></dl><RouterLink class="prescription" :to="`/staff/reservations/${selected.id}`">처방전과 요청 메모 확인</RouterLink><button class="btn btn--wide" :disabled="selected.status!=='pending'" @click="confirmSelected">{{ selected.status==='pending' ? '조제 가능 · 예약 확정' : selected.status==='confirmed' ? '예약 확정 완료' : '수령 완료된 예약' }}</button><p class="helper">확정 시 예약 채팅방이 한 번만 생성되는 흐름을 가정한 목업입니다.</p></aside>
    </div>
  </main>
</template>

<style scoped>
.staff-layout { display:grid; grid-template-columns:minmax(0,1fr) minmax(300px,360px); align-items:start; gap:24px; margin-top:36px; }.reservation-table { padding:0; overflow:hidden; }.table-head,.reservation-table > button { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)) minmax(120px,1.2fr) minmax(90px,1fr); align-items:center; gap:12px; width:100%; padding:16px 18px; border:0; border-bottom:1px solid var(--border); background:transparent; text-align:left; }.table-head { background:var(--tinted); font-size:13px; }.reservation-table > button:hover { background:#faf4e6; }
.reservation-table>button.selected{background:#eee8dc;box-shadow:inset 3px 0 0 #b9aa94}
.staff-detail { position:sticky; top:96px; display:grid; gap:15px; }.staff-detail h2 { margin:0; }.staff-detail > p { color:var(--muted); }.staff-detail dl { display:grid; gap:12px; margin:0; }.staff-detail dl div { display:flex; justify-content:space-between; gap:15px; }.staff-detail dt { color:var(--muted); }.staff-detail dd { margin:0; font-weight:700; }.prescription { display:flex; align-items:center; justify-content:center; min-height:48px; text-align:center; padding:13px; border-radius:8px; background:var(--tinted); font-weight:700; }.staff-detail button:disabled { border-color:var(--disabled); background:var(--disabled); color:var(--muted); cursor:default; }
@media (max-width:850px) { .staff-layout { grid-template-columns:1fr; }.staff-detail { position:static; }.table-head { display:none; }.reservation-table > button { grid-template-columns:1fr 1fr; }.reservation-table > button :deep(.status) { justify-self:end; } }
</style>
