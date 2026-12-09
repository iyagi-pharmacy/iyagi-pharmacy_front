<script setup lang="ts">
import { RouterLink } from 'vue-router'
import BrandLogo from './BrandLogo.vue'
</script>

<template>
  <header class="site-header">
    <div class="header-inner">
      <RouterLink class="brand" to="/" aria-label="AI약이 홈"><BrandLogo size="small" /></RouterLink>
      <nav class="desktop-nav" aria-label="주요 메뉴">
        <RouterLink to="/consult">AI 상담</RouterLink>
        <RouterLink to="/medications">내 약</RouterLink>
        <RouterLink to="/pharmacies">약국 지도</RouterLink>
        <RouterLink to="/reservations">내 예약</RouterLink>
      </nav>
      <RouterLink class="profile-link" to="/mypage" aria-label="마이페이지">김</RouterLink>
    </div>
  </header>
</template>

<style scoped>
.site-header { position: sticky; z-index: 30; top: 0; border-bottom: 1px solid rgb(217 199 162 / 70%); background: rgb(252 248 236 / 94%); backdrop-filter: blur(14px); }
.header-inner { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; width: min(var(--content), calc(100% - 48px)); height: 72px; margin: 0 auto; }
.brand { display: inline-flex; align-items: center; justify-self: start; }
.desktop-nav { display: flex; gap: 34px; font-size: 14px; font-weight: 600; }
.desktop-nav a { padding: 24px 2px 21px; border-bottom: 3px solid transparent; }
.desktop-nav a:hover, .desktop-nav a.router-link-active { border-bottom-color: var(--accent); }
.profile-link { display: grid; width: 34px; height: 34px; place-items: center; justify-self: end; border-radius: 50%; background: #f4e3b7; font-weight: 800; }
@media (max-width: 720px) {
  .header-inner { display: flex; width: min(100% - 32px, 560px); height: 60px; justify-content: space-between; }
  .desktop-nav { display: none; }
}
</style>
