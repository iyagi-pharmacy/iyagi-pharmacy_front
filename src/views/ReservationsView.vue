<script setup lang="ts">
import { computed, ref } from 'vue'
import StatusBadge from '../components/StatusBadge.vue'
import { reservations, type ReservationStatus } from '../data/mockData'

const filter = ref<'all' | ReservationStatus>('all')
const visible = computed(() => filter.value === 'all' ? reservations : reservations.filter((item) => item.status === filter.value))
</script>

<template>
  <main class="page page--narrow">
    <p class="eyebrow">내 예약</p><h1 class="page-title">내 약국 예약</h1><p class="page-lead">신청한 픽업 예약의 진행 상태와 지난 기록을 확인하세요.</p>
    <div class="filters" role="group" aria-label="예약 상태 필터">
      <button v-for="item in [{v:'all',l:'전체'},{v:'pending',l:'확인 대기'},{v:'confirmed',l:'예약 확정'},{v:'completed',l:'수령 완료'}]" :key="item.v" :class="{ active: filter === item.v }" @click="filter = item.v as typeof filter">{{ item.l }}</button>
    </div>
    <section class="reservation-list">
      <RouterLink v-for="item in visible" :key="item.id" class="reservation-row" :to="`/reservations/${item.id}`">
        <span class="document" aria-hidden="true">▤</span><span class="main"><strong>{{ item.pharmacy }}</strong><small>{{ item.date }} · {{ item.id }}</small></span><StatusBadge :status="item.status" />
      </RouterLink>
    </section>
  </main>
</template>

<style scoped>
.filters { display:flex; flex-wrap:wrap; gap:8px; margin:34px 0 18px; }
.filters button { min-height:38px; padding:0 15px; border:1px solid var(--border); border-radius:8px; background:var(--raised); font-weight:700; }
.filters button.active { border-color:var(--brand); background:var(--brand); color:white; }
.reservation-list { border-top:1px solid var(--border); }
.reservation-row { display:grid; grid-template-columns:auto minmax(0,1fr) auto; align-items:center; gap:15px; padding:22px 8px; border-bottom:1px solid var(--border); }
.reservation-row:hover { background:rgb(244 236 216 / 45%); }
.document { font-size:22px; }.main { display:grid; min-width:0; gap:4px; }.main small { color:var(--muted); overflow-wrap:anywhere; }
@media (max-width:480px) { .reservation-row { grid-template-columns:auto 1fr; } .reservation-row :deep(.status) { grid-column:2; } }
</style>
