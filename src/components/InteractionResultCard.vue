<script setup lang="ts">
import { computed } from 'vue'
import type { InteractionCard } from '../lib/consultationStream'

const props = defineProps<{ card: InteractionCard; names: Map<number, string>; answer?: string }>()

// 이력에 이전 카드가 있거나 비교 자료가 잘못 연결되면 기존 DUR 판정만 표시한다.
const review = computed(() => {
  const value = props.card.review
  if (!value || !Array.isArray(value.drugs) || value.drugs.length !== 2 ||
    !Array.isArray(value.sharedIngredients) || !value.sharedIngredients.every(item => typeof item === 'string')) return
  if (value.drugs.every((drug, index) => drug && drug.productId === props.card.productIds[index] &&
    typeof drug.name === 'string' && Array.isArray(drug.ingredients) && Array.isArray(drug.notices) &&
    [...drug.ingredients, ...drug.notices].every(item => typeof item === 'string'))) return value
})
const labels = computed(() => review.value?.drugs.filter(drug => drug.notices.length) ?? [])
const incomplete = computed(() => review.value?.drugs.some(drug => !drug.ingredients.length))
const summarized = computed(() => props.card.result === 'NO_RULE_FOUND' && !!review.value && !!props.answer)
const showReason = computed(() => !summarized.value && !props.answer?.includes(props.card.reason))

// 규칙이 검색되지 않은 경우와 자료 부족으로 판정할 수 없는 경우를 구분한다.
const titles = {
  RULE_MATCHED: '병용금기 규칙 확인',
  NO_RULE_FOUND: '조회 범위 내 병용금기 규칙 없음',
  UNDETERMINED: '병용 판정 불가',
}
</script>

<template>
  <section class="dur-card" :class="card.result" aria-label="DUR 병용 판정">
    <strong v-if="!summarized">{{ titles[card.result] }}</strong>
    <strong v-else-if="!review?.sharedIngredients.length && !labels.length && !incomplete">두 약의 주성분 비교</strong>
    <strong v-if="review?.sharedIngredients.length" class="notice">주성분 중복 · {{ review.sharedIngredients.join(', ') }}</strong>
    <strong v-if="labels.length" class="notice">허가사항에 상대 약 또는 성분 언급</strong>
    <strong v-if="incomplete" class="notice">성분 자료 부족 · 추가 확인 필요</strong>
    <p v-if="!review">{{ card.productIds.map((id) => names.get(id) || '품목 #' + id).join(' + ') }}</p>
    <p v-if="showReason" class="reason">{{ card.reason }}</p>
    <small v-if="card.result === 'NO_RULE_FOUND' && !summarized && !card.reason.includes('안전')">
      조회된 규칙이 없다는 결과만으로 병용이 안전하다고 판단할 수 없어요.
    </small>
    <template v-if="review">
      <div v-for="drug in labels" :key="drug.productId" class="label-note">
        <b>{{ drug.name }} 허가사항</b>
        <p v-for="notice in drug.notices.filter(line => !answer?.includes(line))" :key="notice">{{ notice }}</p>
      </div>
      <small v-if="labels.length">허가사항의 적용 조건을 약사와 확인해 주세요. 품목별 DUR 판정은 아래에 따로 표시합니다.</small>
      <details>
        <summary>품목별 전체 주성분과 허가 원문</summary>
        <div v-for="drug in review.drugs" :key="drug.productId" class="drug-detail">
          <b>{{ drug.name }}</b>
          <p v-if="!drug.ingredients.length">주성분 자료 미확인</p>
          <ul v-else>
            <li v-for="(ingredient, index) in drug.ingredients" :key="index">{{ ingredient }}</li>
          </ul>
          <a v-if="typeof drug.sourceUrl === 'string' && drug.sourceUrl.startsWith('https://nedrug.mfds.go.kr/')"
             :href="drug.sourceUrl" target="_blank" rel="noopener noreferrer">식약처 품목 허가 원문</a>
        </div>
      </details>
    </template>
    <footer>
      <span v-if="summarized">DUR · 조회 범위에서 해당 품목 조합의 금기가 확인되지 않았어요.</span>
      <span>자료 기준일 · {{ card.dataAsOf || '정보 없음' }}</span>
      <span v-if="!card.sources.length">출처 정보 없음</span>
      <div v-for="(source, index) in card.sources" :key="index">
        출처 ·
        <a
          v-if="/^https?:\/\//i.test(source.url)"
          :href="source.url"
          target="_blank"
          rel="noopener noreferrer"
        >
          {{ source.name }}
        </a>
        <span v-else>{{ source.name }}</span>
      </div>
    </footer>
  </section>
</template>

<style scoped>
.dur-card {
  --accent: #76500e;
  display: grid;
  gap: 8px;
  margin-top: 12px;
  padding: 16px;
  background: var(--raised);
  border: 1px solid var(--border);
  border-left: 4px solid var(--accent);
  border-radius: 12px;
  overflow-wrap: anywhere;
}
.RULE_MATCHED {
  --accent: #ad302c;
}
.NO_RULE_FOUND {
  --accent: #315e83;
}
strong {
  color: var(--accent);
  font-size: 17px;
}
.notice { color: #92510d; }
summary { cursor: pointer; font-weight: 600; }
.drug-detail, .label-note {
  display: grid;
  gap: 5px;
  padding: 10px 0;
  line-height: 1.55;
}
.drug-detail ul { padding-left: 18px; margin: 0; }
.label-note p, .drug-detail p { margin: 0; }
.reason {
  white-space: pre-line;
  line-height: 1.65;
}
footer {
  display: grid;
  gap: 4px;
  border-top: 1px solid var(--border);
  padding-top: 10px;
}
footer,
small {
  color: var(--muted);
  font-size: 13px;
}
a {
  color: var(--brand);
  text-decoration: underline;
}
</style>
