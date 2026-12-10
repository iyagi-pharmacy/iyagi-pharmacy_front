<script setup lang="ts">
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const retrying = ref(false)

const getSafeRedirect = () => {
  const redirect = route.query.redirect
  return typeof redirect === 'string' && redirect.startsWith('/') && !redirect.startsWith('//')
    ? redirect
    : null
}

const retry = async () => {
  if (retrying.value) return
  retrying.value = true
  try {
    await auth.initialize(true)
    if (auth.initializationError) return

    const redirect = getSafeRedirect()
    await router.replace(redirect || (auth.isLoggedIn ? auth.homePath : '/login'))
  } catch {
    // 스토어의 최신 오류 메시지를 현재 화면에 유지한다.
  } finally {
    retrying.value = false
  }
}
</script>

<template>
  <main class="page page--narrow">
    <section class="session-error card" role="alert">
      <p class="eyebrow">연결 확인</p>
      <h1>로그인 상태를 확인하지 못했어요</h1>
      <p>{{ auth.initializationError || '잠시 후 다시 시도해주세요.' }}</p>
      <button class="btn" type="button" :disabled="retrying" @click="retry">
        {{ retrying ? '확인 중...' : '다시 시도' }}
      </button>
    </section>
  </main>
</template>

<style scoped>
.session-error {
  display: grid;
  justify-items: start;
  gap: 16px;
  padding: 40px;
}
.session-error h1,
.session-error p {
  margin: 0;
}
.session-error > p:not(.eyebrow) {
  color: var(--muted);
}
.session-error .btn:disabled {
  cursor: wait;
  opacity: 0.65;
}
</style>
