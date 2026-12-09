<script setup lang="ts">
defineProps<{ status: 'pending' | 'confirmed' | 'completed' | 'failed'; label?: string }>()
const labels = { pending: '확인 대기', confirmed: '예약 확정', completed: '수령 완료', failed: '처리 실패' }
</script>

<template>
  <span class="status" :class="`status--${status}`"><span class="dot" aria-hidden="true"></span>{{ label ?? labels[status] }}</span>
</template>

<style scoped>
.status { display: inline-flex; align-items: center; gap: 6px; width: max-content; padding: 5px 10px; border-radius: 999px; font-size: 12px; font-weight: 700; }
.dot { width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
.status--pending { color: var(--pending-text); background: var(--pending); }
.status--confirmed, .status--completed { color: var(--success-text); background: var(--success); }
.status--failed { color: var(--error-text); background: var(--error); }
</style>
