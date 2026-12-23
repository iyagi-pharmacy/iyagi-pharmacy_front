<script setup lang="ts">
import { computed } from 'vue'
import { getEffectiveOpeningStatus, openingStatusLabels, pharmacyDetailRoute, type MapPharmacy } from '../lib/pharmacySearch'

const props = defineProps<{
  items: MapPharmacy[]
  regionCode: string
  count: number
  pageCount: number
}>()
const current = defineModel<number>({ required: true })
const numbers = computed(() => {
  const length = Math.min(5, props.pageCount)
  const first = Math.max(1, Math.min(current.value - 2, props.pageCount - length + 1))
  return Array.from({ length }, (_, i) => first + i)
})
</script>

<template>
  <section class="pharmacy-results" aria-label="약국 검색 결과">
    <h2>
      주변 약국 <span>조회된 약국 {{ count }}곳</span>
    </h2>
    <ul class="results">
      <li v-for="item in items" :key="item.externalId">
        <RouterLink :to="pharmacyDetailRoute(item, regionCode)">
          <img src="../assets/map/pharmacy-store.svg" alt="" width="64" height="64" />
          <div>
            <div class="title">
              <strong>{{ item.name }}</strong
              ><span v-if="item.partnershipApproved" class="badge">제휴 약국</span>
            </div>
            <div class="hours">
              <span class="status" :data-status="getEffectiveOpeningStatus(item)">{{
                openingStatusLabels[getEffectiveOpeningStatus(item)]
              }}</span>
              <span v-if="item.todayOpeningHours"
                >오늘 {{ item.todayOpeningHours.opensAt }}–{{
                  item.todayOpeningHours.closesAt
                }}</span
              >
              <span v-else-if="getEffectiveOpeningStatus(item) === 'CLOSED'">오늘 휴무</span>
              <span v-else>운영시간 정보 없음</span>
            </div>
          </div>
          <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
            <path
              d="m7 4 6 6-6 6"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </RouterLink>
      </li>
    </ul>
    <nav v-if="pageCount > 1" aria-label="약국 목록 페이지">
      <button type="button" aria-label="이전 페이지" :disabled="current === 1" @click="current--">
        ‹
      </button>
      <button
        type="button"
        v-for="n in numbers"
        :key="n"
        :aria-current="current === n ? 'page' : undefined"
        @click="current = n"
      >
        {{ n }}
      </button>
      <button
        type="button"
        aria-label="다음 페이지"
        :disabled="current === pageCount"
        @click="current++"
      >
        ›
      </button>
    </nav>
  </section>
</template>

<style scoped>
.pharmacy-results {
  margin-top: 32px;
}
h2 {
  font-size: 21px;
  margin: 0 0 16px;
}
h2 span {
  font-size: 14px;
  color: var(--muted);
  font-weight: 500;
  margin-left: 8px;
}
.results {
  display: grid;
  gap: 10px;
  list-style: none;
  padding: 0;
  margin: 0;
}
.results a {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 20px;
  padding: 16px 22px;
  border-radius: 18px;
  background: var(--raised);
  border: 1px solid var(--border);
  color: var(--text);
}
.results a:is(:hover, :focus-visible) {
  border-color: var(--brand);
  box-shadow: var(--shadow);
}
.title,
.hours,
nav {
  display: flex;
  align-items: center;
  gap: 6px 12px;
  flex-wrap: wrap;
}
strong {
  font-size: 18px;
  overflow-wrap: anywhere;
}
.badge {
  background: var(--success);
  color: var(--success-text);
  border-radius: 20px;
  font-weight: 700;
  font-size: 12px;
  padding: 3px 9px;
}
.hours {
  margin-top: 5px;
  font-size: 14px;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}
.status {
  font-weight: 600;
}
.status::before {
  content: '';
  display: inline-block;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  margin: 0 6px 2px 0;
  background: #918a83;
}
.status[data-status='OPEN'] {
  color: var(--success-text);
}
.status[data-status='OPEN']::before {
  background: #36705b;
}
.status[data-status='UNKNOWN']::before {
  background: var(--accent);
}
nav {
  justify-content: center;
  margin-top: 24px;
  gap: 6px;
}
button {
  width: 40px;
  height: 40px;
  background: transparent;
  border: 0;
  border-radius: 12px;
  color: var(--brand);
  font-weight: 600;
}
button[aria-label] {
  font-size: 24px;
}
button:disabled {
  opacity: 0.35;
  cursor: default;
}
button:enabled:hover {
  background: var(--tinted);
}
button[aria-current],
button[aria-current]:hover {
  background: var(--brand);
  color: var(--raised);
}
@media (max-width: 560px) {
  .results a {
    gap: 10px;
    padding: 14px 12px;
  }
  img {
    width: 46px;
    height: 46px;
  }
  strong {
    font-size: 16px;
  }
  .hours {
    font-size: 13px;
    gap: 4px 10px;
  }
  nav {
    gap: 2px;
  }
  button {
    width: min(11vw, 36px);
  }
}
</style>
