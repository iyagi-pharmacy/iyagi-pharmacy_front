<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { RouterLink } from 'vue-router'
import { useAuthStore } from '../stores/auth'

const { isLoggedIn, isStaff } = storeToRefs(useAuthStore())
const items = [
  { to: '/', icon: '⌂', label: '홈' },
  { to: '/medications', icon: '◒', label: '내 약' },
  { to: '/pharmacies', icon: '⊕', label: '약국' },
  { to: '/reservations', icon: '▤', label: '내 예약' },
]
</script>

<template>
  <nav v-if="isLoggedIn && !isStaff" class="mobile-nav" aria-label="모바일 주요 메뉴">
    <RouterLink v-for="item in items" :key="item.to" :to="item.to">
      <span class="nav-icon" aria-hidden="true">{{ item.icon }}</span><span>{{ item.label }}</span>
    </RouterLink>
  </nav>
</template>

<style scoped>
.mobile-nav { position: fixed; z-index: 40; right: 0; bottom: 0; left: 0; display: none; grid-template-columns: repeat(4,1fr); padding: 8px max(14px,env(safe-area-inset-right)) calc(8px + env(safe-area-inset-bottom)) max(14px,env(safe-area-inset-left)); border-top: 1px solid var(--border); background: var(--raised); }
.mobile-nav a { display: grid; min-height: 52px; place-items: center; align-content: center; gap: 2px; border-radius: 9px; color: var(--muted); font-size: 11px; font-weight: 600; }
.mobile-nav a.router-link-exact-active { background: var(--tinted); color: var(--text); }
.nav-icon { font-size: 21px; line-height: 1; }
@media (max-width: 720px) { .mobile-nav { display: grid; } }
</style>
