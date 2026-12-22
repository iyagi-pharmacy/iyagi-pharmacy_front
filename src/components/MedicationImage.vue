<script setup lang="ts">
import { ref } from 'vue'
import { getMedicationImageUrl } from '../lib/medicationProfiles'
import IconPill from './icons/IconPill.vue'

defineProps<{ imageUrl: string | null; name: string }>()
const failed = ref(false)
</script>

<template>
  <span class="medication-image">
    <img v-if="imageUrl && !failed" :src="getMedicationImageUrl(imageUrl) ?? undefined" :alt="`${name} 사진`" @error="failed = true" />
    <span v-else class="default-image" aria-hidden="true"><IconPill /></span>
  </span>
</template>

<style scoped>
.medication-image, .default-image { display: grid; width: 52px; height: 52px; place-items: center; border-radius: 12px; background: var(--tinted); overflow: hidden; }
.medication-image img { width: 100%; height: 100%; object-fit: cover; }
.default-image svg { width: 34px; height: 34px; }
</style>
