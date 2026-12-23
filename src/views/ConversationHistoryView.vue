<script setup lang="ts">
import ConversationList from '../components/ConversationList.vue'
</script>
<template>
  <main class="page page--narrow">
    <div class="title-row">
      <div>
        <p class="eyebrow">AI 약 상담</p>
        <h1 class="page-title">이전 대화</h1>
        <p class="page-lead">증상·사진 식별·병용 확인 상담을 다시 열 수 있어요.</p>
      </div>
      <!-- 사용자가 새 상담 시작을 눌렀을 때 생성 화면으로 이동한다. -->
      <RouterLink class="btn" :to="{ name: 'consult' }">새 상담 시작</RouterLink>
    </div>
    <!-- compact를 생략하면 전체 목록을 표시한다. -->
    <section class="history">
      <ConversationList />
    </section>
  </main>
</template>
<style scoped>
.title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
}
.title-row .btn {
  min-height: 40px;
  padding-inline: 16px;
  white-space: nowrap;
}
.history {
  display: grid;
  margin-top: 34px;
  border-top: 1px solid var(--border);
}
.history-row {
  display: grid;
  grid-template-columns: 120px minmax(0, 1fr) auto;
  gap: 15px;
  padding: 20px 4px;
  border-bottom: 1px solid var(--border);
}
.history-row span,
.history-row small {
  color: var(--muted);
}
@media (max-width: 560px) {
  .title-row {
    align-items: start;
    flex-direction: column;
  }
  .history-row {
    grid-template-columns: 1fr;
  }
  .history-row span,
  .history-row small {
    font-size: 13px;
  }
}
</style>
