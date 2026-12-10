<script setup lang="ts">
import { computed, ref } from 'vue'
import KakaoMap from '../components/KakaoMap.vue'
import { pharmacies } from '../data/mockData'

const query = ref('')
const selectedId = ref('1')
const onlyPartner = ref(false)
const filtered = computed(() =>
  pharmacies.filter(
    (item) =>
      (!onlyPartner.value || item.partner) &&
      `${item.name} ${item.region} ${item.address}`.includes(query.value.trim()),
  ),
)
const selected = computed(
  () => pharmacies.find((item) => item.id === selectedId.value) ?? pharmacies[0]!,
)
</script>

<template>
  <main class="page">
    <p class="eyebrow">약국 찾기</p>
    <h1 class="page-title">가까운 약국을 찾아보세요</h1>
    <p class="page-lead">동네나 약국 이름으로 검색하고 제휴 여부를 확인할 수 있어요.</p>
    <div class="pharmacy-layout">
      <aside class="search-panel">
        <div class="field">
          <label for="pharmacy-search">동네 또는 약국 검색</label
          ><input
            id="pharmacy-search"
            v-model="query"
            class="input"
            placeholder="대림동 또는 약국명"
          />
        </div>
        <label class="check"
          ><input v-model="onlyPartner" type="checkbox" /> 픽업 가능한 제휴 약국만 보기</label
        >
        <div class="result-list">
          <button
            v-for="item in filtered"
            :key="item.id"
            :class="{ selected: selectedId === item.id }"
            @click="selectedId = item.id"
          >
            <strong>{{ item.name }}</strong
            ><span>{{ item.distance }} · {{ item.hours }}</span
            ><em>{{ item.partner ? '픽업 가능' : '제휴 준비 중' }}</em>
          </button>
        </div>
      </aside>
      <section class="map-area">
        <KakaoMap />
        <div class="selected-card card">
          <div>
            <p class="eyebrow">선택한 약국</p>
            <h2>{{ selected.name }}</h2>
            <p>{{ selected.address }} · {{ selected.hours }}</p>
          </div>
          <div class="selected-actions">
            <RouterLink class="btn btn--secondary" :to="`/pharmacies/${selected.id}`"
              >상세보기</RouterLink
            ><RouterLink v-if="selected.partner" class="btn" :to="`/pickup/${selected.id}`"
              >픽업 예약</RouterLink
            ><span v-else class="unavailable">제휴 준비 중</span>
          </div>
        </div>
      </section>
    </div>
  </main>
</template>

<style scoped>
.pharmacy-layout {
  display: grid;
  grid-template-columns: 360px 1fr;
  gap: 28px;
  margin-top: 40px;
}
.search-panel {
  display: grid;
  align-content: start;
  gap: 20px;
}
.check {
  display: flex;
  gap: 9px;
  align-items: center;
  font-size: 14px;
}
.result-list {
  display: grid;
  border-top: 1px solid var(--border);
}
.result-list button {
  display: grid;
  gap: 3px;
  padding: 18px 14px;
  border: 0;
  border-bottom: 1px solid var(--border);
  background: transparent;
  text-align: left;
}
.result-list button.selected {
  background: var(--tinted);
}
.result-list span {
  color: var(--muted);
  font-size: 13px;
}
.result-list em {
  color: var(--success-text);
  font-size: 12px;
  font-style: normal;
  font-weight: 700;
}
.selected-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  margin-top: 16px;
  padding: 20px;
}
.selected-card h2 {
  margin-bottom: 4px;
  font-size: 20px;
}
.selected-card p {
  margin-bottom: 0;
  color: var(--muted);
}
.selected-actions {
  display: flex;
  gap: 8px;
}
.selected-actions a {
  display: grid;
  place-items: center;
}
.unavailable {
  align-self: center;
  color: var(--muted);
  font-weight: 700;
}
@media (max-width: 800px) {
  .pharmacy-layout {
    grid-template-columns: 1fr;
  }
  .map-area {
    display: flex;
    flex-direction: column;
  }
  .map-area :deep(.map) {
    order: -1;
  }
  .result-list {
    max-height: 310px;
    overflow: auto;
  }
}
@media (max-width: 480px) {
  .selected-card {
    align-items: stretch;
    flex-direction: column;
  }
  .selected-actions {
    flex-direction: column;
  }
  .selected-card .btn {
    display: grid;
    place-items: center;
  }
}
</style>
