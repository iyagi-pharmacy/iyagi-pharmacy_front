<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { RouterView } from 'vue-router'
import AppHeader from './components/AppHeader.vue'
import MobileNav from './components/MobileNav.vue'
import { useAuthStore } from './stores/auth'

const { initialized } = storeToRefs(useAuthStore())
</script>

<template>
  <div v-if="!initialized" class="auth-loading" role="status" aria-live="polite">
    로그인 상태를 확인하고 있어요.
  </div>
  <div v-else class="app-shell">
    <AppHeader />
    <RouterView v-slot="{ Component, route }">
      <component
        :is="Component"
        :key="route.name === 'social-signup' ? 'social-signup' + route.hash : undefined"
      />
    </RouterView>
    <MobileNav />
  </div>
</template>

<style scoped>
.auth-loading {
  display: grid;
  min-height: 100vh;
  place-items: center;
  padding: 24px;
  color: var(--muted);
  font-weight: 700;
}
</style>
