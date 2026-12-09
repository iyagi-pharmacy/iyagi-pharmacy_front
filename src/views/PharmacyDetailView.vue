<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import KakaoMap from '../components/KakaoMap.vue'
import { pharmacies } from '../data/mockData'

const route = useRoute()
const pharmacy = computed(() => pharmacies.find((item) => item.id === String(route.params.id)))
</script>

<template>
  <main class="page">
    <section v-if="!pharmacy" class="empty-state">
      <h1>약국 정보를 찾을 수 없어요</h1>
      <p>목록에서 다시 약국을 선택해 주세요.</p>
      <RouterLink class="btn" to="/pharmacies">약국 목록으로</RouterLink>
    </section>
    <template v-else
      ><p class="eyebrow">약국 상세</p>
      <h1 class="page-title">{{ pharmacy.name }}</h1>
      <p class="page-lead">{{ pharmacy.address }} · {{ pharmacy.distance }}</p>
      <div class="detail-layout">
        <section class="stack">
          <article class="panel">
            <h2>운영 정보</h2>
            <dl>
              <div>
                <dt>운영시간</dt>
                <dd>{{ pharmacy.openingHours }}</dd>
              </div>
              <div>
                <dt>전화번호</dt>
                <dd>{{ pharmacy.phone }}</dd>
              </div>
              <div>
                <dt>제휴 상태</dt>
                <dd>{{ pharmacy.partner ? '승인된 제휴 약국' : '제휴 준비 중' }}</dd>
              </div>
              <div>
                <dt>픽업</dt>
                <dd>{{ pharmacy.partner ? '전자처방전 픽업 가능' : '현재 예약 불가' }}</dd>
              </div>
            </dl>
          </article>
          <div class="actions">
            <RouterLink v-if="pharmacy.partner" class="btn" :to="`/pickup/${pharmacy.id}`"
              >처방약 픽업 예약</RouterLink
            ><RouterLink class="btn btn--secondary" to="/pharmacies">다른 약국 보기</RouterLink>
          </div>
        </section>
        <KakaoMap compact /></div
    ></template>
  </main>
</template>

<style scoped>
.detail-layout {
  display: grid;
  grid-template-columns: minmax(0, 0.8fr) minmax(0, 1.2fr);
  gap: 24px;
  margin-top: 36px;
}
.panel dl {
  display: grid;
  gap: 14px;
}
.panel dl div {
  display: grid;
  grid-template-columns: 110px 1fr;
}
.panel dt {
  color: var(--muted);
}
.panel dd {
  margin: 0;
  font-weight: 700;
}
.actions {
  display: flex;
  gap: 8px;
}
.actions a {
  display: grid;
  place-items: center;
}
@media (max-width: 760px) {
  .detail-layout {
    grid-template-columns: 1fr;
  }
  .actions {
    flex-direction: column;
  }
}
</style>
