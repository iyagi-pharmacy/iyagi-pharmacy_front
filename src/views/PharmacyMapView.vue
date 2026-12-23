<script setup lang="ts">
import HomePharmacyMap from '../components/HomePharmacyMap.vue'
import { useAuthStore } from '../stores/auth'
const auth = useAuthStore()
</script>

<template>
  <main class="page">
    <h1 class="page-title">약국 찾기</h1>
    <HomePharmacyMap
      v-if="auth.user"
      :key="`${auth.user.id}:${auth.user.regionCode}`"
      :region-code="auth.user.regionCode"
      full
    />
  </main>
</template>
