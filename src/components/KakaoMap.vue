<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { loadKakaoMaps } from '../lib/kakaoMaps'

withDefaults(defineProps<{ compact?: boolean }>(), {
  compact: false,
})

const container = ref<HTMLDivElement | null>(null)
const error = ref('')
const loading = ref(true)
let observer: ResizeObserver | undefined
let disposed = false

onMounted(async () => {
  try {
    const maps = await loadKakaoMaps()
    if (disposed || !container.value) return

    const map = new maps.Map(container.value, {
      // 약국 좌표 연결 전에는 서울역 주변을 표시합니다.
      center: new maps.LatLng(37.5558, 126.972),
      level: 4,
    })

    observer = new ResizeObserver(() => {
      map.relayout()
    })
    observer.observe(container.value)
  } catch {
    if (!disposed) error.value = '지도를 불러오지 못했어요. 지도 키와 도메인 설정을 확인해 주세요.'
  } finally {
    if (!disposed) loading.value = false
  }
})

onUnmounted(() => {
  disposed = true
  observer?.disconnect()
})
</script>

<template>
  <section class="map" :class="{ 'map--compact': compact }" aria-label="카카오 지도" :aria-busy="loading">
    <div ref="container" class="map-canvas"></div>
    <p v-if="error" class="map-error" role="status">{{ error }}</p>
    <p v-else-if="loading" class="map-error" role="status">지도를 불러오는 중이에요.</p>
  </section>
</template>

<style scoped>
.map {
  position: relative;
  min-height: 430px;
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: 16px;
  background: var(--tinted);
}

.map--compact {
  min-height: 300px;
}

.map-canvas {
  position: absolute;
  inset: 0;
}

.map-error {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  margin: 0;
  padding: 24px;
  background: var(--tinted);
  color: var(--muted);
  text-align: center;
}

@media (max-width: 720px) {
  .map,
  .map--compact {
    min-height: 270px;
    border-radius: 12px;
  }
}
</style>
