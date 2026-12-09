<script setup lang="ts">
import { RouterView } from 'vue-router'
import AppHeader from './components/AppHeader.vue'
import MobileNav from './components/MobileNav.vue'
</script>

<template>
  <div class="app-shell">
    <AppHeader />
    <RouterView />
    <MobileNav />
  </div>
</template>
