<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'

interface DrugDetail {
  productId: number
  name: string
  category?: string | null
  manufacturer?: string | null
  strength?: string | null
  indications?: string | null
  directions?: string | null
  doseFrequency?: string | null
  precautions?: string | null
  adverseEffects?: string | null
  imprintFront?: string | null
  imprintBack?: string | null
  shelfLifeText?: string | null
  sourceUrl?: string | null
  itemCode?: string | null
}

const route = useRoute()
const drug = ref<DrugDetail>()
const state = ref<'loading' | 'ready' | 'unauthorized' | 'missing' | 'error'>('loading')
const consultLink = computed(() => ({
  path: '/consult',
  query:
    typeof route.query.conversationId === 'string'
      ? { conversationId: route.query.conversationId }
      : {},
}))
const sections = computed(() => {
  const d = drug.value
  if (!d) return []
  return [
    ['효능·효과', d.indications],
    ['용법·용량', d.directions],
    ['복용 횟수', d.doseFrequency],
    ['주의사항', d.precautions],
    ['부작용', d.adverseEffects],
    ['앞면 식별 표시', d.imprintFront],
    ['뒷면 식별 표시', d.imprintBack],
  ].filter((entry): entry is [string, string] => Boolean(entry[1]?.trim()))
})

watch(
  () => route.params.id,
  async (id, _, onCleanup) => {
    drug.value = undefined
    if (typeof id !== 'string' || !/^[1-9]\d*$/.test(id)) {
      state.value = 'missing'
      return
    }
    state.value = 'loading'
    // 다른 품목으로 이동하면 이전 조회 결과가 새 화면에 표시되지 않게 한다.
    const controller = new AbortController()
    onCleanup(() => controller.abort())
    try {
      const response = await fetch('/api/v1/drugs/' + id, {
        credentials: 'include',
        signal: controller.signal,
      })
      if (controller.signal.aborted) return
      if (!response.ok) {
        state.value =
          response.status === 401 ? 'unauthorized' : response.status === 404 ? 'missing' : 'error'
        return
      }
      const { data } = await response.json()
      if (controller.signal.aborted) return
      if (!data || String(data.productId) !== id) {
        state.value = 'error'
        return
      }
      drug.value = data
      state.value = 'ready'
    } catch {
      if (!controller.signal.aborted) state.value = 'error'
    }
  },
  { immediate: true },
)
</script>

<template>
  <main class="page page--narrow">
    <p class="eyebrow">공식 의약품 정보</p>
    <h1 class="page-title">{{ drug?.name || '품목 상세' }}</h1>
    <p v-if="state === 'loading'" role="status">품목 정보를 불러오는 중이에요.</p>
    <div v-else-if="state === 'unauthorized'" role="alert">
      <p>품목 정보를 확인하려면 로그인해 주세요.</p>
      <RouterLink :to="{ path: '/login', query: { redirect: route.fullPath } }">로그인</RouterLink>
    </div>
    <p v-else-if="state === 'missing'" role="alert">해당 품목을 찾을 수 없어요.</p>
    <p v-else-if="state === 'error'" role="alert">품목 정보를 불러오지 못했어요.</p>
    <template v-else-if="drug">
      <p class="page-lead">
        {{ [drug.strength, drug.category, drug.manufacturer].filter(Boolean).join(' · ') }}
      </p>
      <div class="drug-layout">
        <section v-if="sections.length" class="panel drug-sections">
          <details v-for="([label, value], index) in sections" :key="label" :open="index < 2">
            <summary>{{ label }}</summary>
            <p>{{ value }}</p>
          </details>
        </section>
        <aside v-if="drug.itemCode || drug.shelfLifeText || drug.sourceUrl" class="panel source">
          <h2>품목 허가 정보</h2>
          <p v-if="drug.itemCode">품목 코드 {{ drug.itemCode }}</p>
          <p v-if="drug.shelfLifeText">허가 자료 사용기간: {{ drug.shelfLifeText }}</p>
          <a v-if="drug.sourceUrl && /^https?:\/\//i.test(drug.sourceUrl)" :href="drug.sourceUrl"
            >공식 출처 확인</a
          >
        </aside>
      </div>
    </template>
    <div class="actions">
      <RouterLink class="btn" :to="consultLink">상담에서 더 물어보기</RouterLink>
      <RouterLink v-if="drug" class="btn btn--secondary" to="/medications/new"
        >내 약에 등록</RouterLink
      >
    </div>
  </main>
</template>
<style scoped>
.drug-layout {
  display: grid;
  grid-template-columns: minmax(0, 1.4fr) minmax(260px, 0.6fr);
  gap: 20px;
  margin-top: 34px;
}
.drug-sections details {
  padding: 15px 0;
  border-bottom: 1px solid var(--border);
}
.drug-sections summary {
  font-weight: 800;
  cursor: pointer;
}
.drug-sections p,
.source p {
  color: var(--muted);
  white-space: pre-line;
}
.actions {
  display: flex;
  gap: 8px;
  margin-top: 20px;
}
.actions a {
  display: grid;
  place-items: center;
}
@media (max-width: 720px) {
  .drug-layout {
    grid-template-columns: 1fr;
  }
  .actions {
    flex-direction: column;
  }
}
</style>
