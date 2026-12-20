<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue'
import {
  loadKakaoMaps,
  type MapInstance,
  type MapsSdk,
  type MarkerInstance,
} from '../lib/kakaoMaps'
import { getPharmacyMarkerStyle, type MapPharmacy } from '../lib/pharmacySearch'

const props = defineProps<{
  compact?: boolean
  regionName?: string
  pharmacies?: MapPharmacy[]
  selectedPharmacy?: MapPharmacy
}>()
const emit = defineEmits<{ select: [externalId: string] }>()

const container = ref<HTMLDivElement | null>(null)
const error = ref('')
const centerNotice = ref('')
const loading = ref(true)
interface MapOverlay {
  marker: MarkerInstance
  button: HTMLButtonElement
  onClick: () => void
}

const individualLevel = 4
const clusterRadius = 46
const markers = new Map<string, MapOverlay & { position: object; visible: boolean }>()
const clusters = new Map<string, MapOverlay>()

let observer: ResizeObserver | undefined
let maps: MapsSdk | undefined
let map: MapInstance | undefined
let disposed = false
let needsFallbackCenter = false

function updateMarkers() {
  if (!maps || !map) return
  const firstPharmacy = props.pharmacies?.[0]
  const visibleIds = new Set(props.pharmacies?.map(item => item.externalId))
  for (const [id, overlay] of markers) {
    if (!visibleIds.has(id)) {
      removeOverlay(overlay)
      markers.delete(id)
    }
  }
  if (needsFallbackCenter && firstPharmacy) {
    map.panTo(new maps.LatLng(firstPharmacy.latitude, firstPharmacy.longitude))
    centerNotice.value = '가입 지역의 중심을 찾지 못해 조회된 약국 위치를 표시해요.'
    needsFallbackCenter = false
  }
  for (const pharmacy of props.pharmacies ?? []) {
    const style = getPharmacyMarkerStyle(pharmacy)
    const partnership = pharmacy.partnershipApproved ? '승인된 제휴 약국' : '일반 약국'
    const title = `${pharmacy.name} · ${style.label} · ${partnership}`
    const imageSource = pharmacy.partnershipApproved ? style.partnerImage : style.image
    const existing = markers.get(pharmacy.externalId)
    if (existing) {
      existing.button.title = title
      existing.button.setAttribute('aria-label', title)
      existing.button.setAttribute(
        'aria-pressed',
        String(props.selectedPharmacy?.externalId === pharmacy.externalId),
      )
      const image = existing.button.querySelector('img')
      if (image && image.src !== new URL(imageSource, window.location.href).href) image.src = imageSource
      continue
    }
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'pharmacy-pin'
    button.title = title
    button.setAttribute('aria-label', button.title)
    button.setAttribute(
      'aria-pressed',
      String(props.selectedPharmacy?.externalId === pharmacy.externalId),
    )
    const image = document.createElement('img')
    image.src = imageSource
    image.alt = ''
    image.draggable = false
    button.append(image)
    const onClick = () => emit('select', pharmacy.externalId)
    button.addEventListener('click', onClick)
    const position = new maps.LatLng(pharmacy.latitude, pharmacy.longitude)
    const marker = new maps.CustomOverlay({
      map,
      position,
      content: button,
      clickable: true,
      yAnchor: 1,
    })
    markers.set(pharmacy.externalId, { marker, button, onClick, position, visible: true })
  }
  updateClusters()
}

function removeOverlay({ marker, button, onClick }: MapOverlay) {
  button.removeEventListener('click', onClick)
  marker.setMap(null)
}

function updateClusters() {
  if (!maps || !map) return
  const sdk = maps
  const currentMap = map
  const groups: Array<{ position: object; x: number; y: number; members: string[] }> = []
  if (currentMap.getLevel() > individualLevel) {
    const projection = currentMap.getProjection()
    for (const [id, { position }] of markers) {
      if (id === props.selectedPharmacy?.externalId) continue
      const { x, y } = projection.containerPointFromCoords(position)
      const nearby = groups.find((group) => Math.hypot(group.x - x, group.y - y) < clusterRadius)
      if (nearby) nearby.members.push(id)
      else groups.push({ position, x, y, members: [id] })
    }
  }

  const activeClusters = new Set<string>()
  const clusteredIds = new Set<string>()
  for (const { position, members } of groups) {
    if (members.length < 2) continue
    const key = JSON.stringify(members)
    activeClusters.add(key)
    for (const id of members) clusteredIds.add(id)
    if (clusters.has(key)) continue

    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'pharmacy-cluster'
    button.textContent = String(members.length)
    button.setAttribute('aria-label', `약국 ${members.length}개 지도 확대`)
    const onClick = () => {
      currentMap.setCenter(position)
      currentMap.setLevel(Math.max(individualLevel, currentMap.getLevel() - 2), {
        anchor: position,
        animate: true,
      })
    }
    button.addEventListener('click', onClick)
    const marker = new sdk.CustomOverlay({
      map: currentMap,
      position,
      content: button,
      clickable: true,
      yAnchor: 0.5,
      zIndex: 1,
    })
    clusters.set(key, { marker, button, onClick })
  }

  for (const [key, overlay] of clusters) {
    if (activeClusters.has(key)) continue
    removeOverlay(overlay)
    clusters.delete(key)
  }
  for (const [id, overlay] of markers) {
    const visible = !clusteredIds.has(id)
    if (overlay.visible === visible) continue
    overlay.marker.setMap(visible ? currentMap : null)
    overlay.visible = visible
  }
}

function updateSelection() {
  const pharmacy = props.selectedPharmacy
  for (const [id, { button, marker }] of markers) {
    const selected = id === pharmacy?.externalId
    button.setAttribute('aria-pressed', String(selected))
    marker.setZIndex(selected ? 2 : 0)
  }
  updateClusters()
  if (maps && map && pharmacy) {
    map.panTo(new maps.LatLng(pharmacy.latitude, pharmacy.longitude))
  }
}

function findRegionCenter(sdk: MapsSdk, name: string) {
  return new Promise<object | undefined>((resolve) => {
    const geocoder = new sdk.services.Geocoder()
    const timeout = window.setTimeout(() => resolve(undefined), 5000)
    geocoder.addressSearch(name, ([result], status) => {
      window.clearTimeout(timeout)
      if (status !== sdk.services.Status.OK || !result) return resolve(undefined)
      const latitude = Number(result.y)
      const longitude = Number(result.x)
      resolve(
        Number.isFinite(latitude) && Number.isFinite(longitude)
          ? new sdk.LatLng(latitude, longitude)
          : undefined,
      )
    })
  })
}

watch(() => props.pharmacies, updateMarkers)
watch(() => props.selectedPharmacy, updateSelection)

onMounted(async () => {
  try {
    const sdk = await loadKakaoMaps()
    if (disposed) return
    const regionCenter = props.regionName
      ? await findRegionCenter(sdk, props.regionName)
      : undefined
    if (disposed || !container.value) return

    const firstPharmacy = props.pharmacies?.[0]
    if (props.regionName && !regionCenter) {
      needsFallbackCenter = !firstPharmacy
      centerNotice.value = firstPharmacy
        ? '가입 지역의 중심을 찾지 못해 조회된 약국 위치를 표시해요.'
        : '가입 지역의 지도 중심을 찾지 못했어요.'
    }
    maps = sdk
    map = new sdk.Map(container.value, {
      center:
        regionCenter ??
        new sdk.LatLng(firstPharmacy?.latitude ?? 37.5558, firstPharmacy?.longitude ?? 126.972),
      level: props.regionName ? 7 : 4,
    })
    if (props.pharmacies) sdk.event.addListener(map, 'idle', updateClusters)
    updateMarkers()
    updateSelection()

    observer = new ResizeObserver(() => map?.relayout())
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
  if (map && props.pharmacies) maps?.event.removeListener(map, 'idle', updateClusters)
  for (const overlay of markers.values()) removeOverlay(overlay)
  for (const overlay of clusters.values()) removeOverlay(overlay)
  markers.clear()
  clusters.clear()
  map = undefined
})
</script>

<template>
  <section
    class="map"
    :class="{ 'map--compact': compact }"
    aria-label="카카오 지도"
    :aria-busy="loading"
  >
    <div ref="container" class="map-canvas"></div>
    <p v-if="error" class="map-error" role="status">{{ error }}</p>
    <p v-else-if="loading" class="map-error" role="status">지도를 불러오는 중이에요.</p>
    <slot />
  </section>
  <p v-if="centerNotice && !error" role="status">{{ centerNotice }}</p>
</template>

<style scoped>
.map {
  position: relative;
  isolation: isolate;
  container: pharmacy-map / inline-size;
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
  z-index: 0;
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

.map-canvas :deep(.pharmacy-pin) {
  position: relative;
  isolation: isolate;
  display: grid;
  place-items: center;
  width: 42px;
  height: 46px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--raised);
  cursor: pointer;
  font-size: 16px;
  font-weight: 800;
  line-height: 1;
}

.map-canvas :deep(.pharmacy-pin img) {
  display: block;
  width: 100%;
  height: 100%;
  pointer-events: none;
  transform-origin: center bottom;
}

.map-canvas :deep(.pharmacy-pin:hover img) {
  transform: scale(1.06);
}

.map-canvas :deep(.pharmacy-pin[aria-pressed='true'] img) {
  filter: drop-shadow(0 0 1px #ba8823) drop-shadow(0 0 1px #ba8823);
  transform: scale(1.12);
}

.map-canvas :deep(.pharmacy-pin:focus-visible) {
  outline: 2px solid var(--brand);
  outline-offset: 2px;
  border-radius: 6px;
}

.map-canvas :deep(.pharmacy-cluster) {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  padding: 0;
  border: 2px solid var(--raised);
  border-radius: 50%;
  background: var(--brand);
  color: var(--raised);
  box-shadow:
    0 0 0 3px rgb(232 185 67 / 45%),
    var(--shadow);
  font-size: 15px;
  font-weight: 800;
  cursor: zoom-in;
}

.map-canvas :deep(.pharmacy-cluster:hover) {
  background: var(--brand-strong);
}

@media (max-width: 720px) {
  .map,
  .map--compact {
    min-height: 270px;
    border-radius: 12px;
  }
}
</style>
