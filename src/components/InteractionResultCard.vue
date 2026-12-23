<script setup lang="ts">
import type { InteractionCard } from '../lib/consultationStream'

defineProps<{ card: InteractionCard; names: Map<number, string> }>()

// 규칙이 검색되지 않은 경우와 자료 부족으로 판정할 수 없는 경우를 구분한다.
const titles = {
  RULE_MATCHED: '병용금기 규칙 확인',
  NO_RULE_FOUND: '조회 범위 내 병용금기 규칙 없음',
  UNDETERMINED: '병용 판정 불가',
}
</script>

<template>
  <section class="dur-card" :class="card.result" aria-label="DUR 병용 판정">
    <small>DUR 병용 확인</small>
    <strong>{{ titles[card.result] }}</strong>
    <p>{{ card.productIds.map((id) => names.get(id) || '품목 #' + id).join(' + ') }}</p>
    <p class="reason">{{ card.reason }}</p>
    <small v-if="card.result === 'NO_RULE_FOUND'">
      조회된 규칙이 없다는 결과만으로 병용이 안전하다고 판단할 수 없어요.
    </small>
    <footer>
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
