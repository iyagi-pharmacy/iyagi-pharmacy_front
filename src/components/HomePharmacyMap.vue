<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import PharmacyResults from './PharmacyResults.vue'
import KakaoMap from './KakaoMap.vue'
import MapDropdown from './MapDropdown.vue'
import { getDistricts, getProvinces, type RegionOption } from '../lib/regions'
import {
  getPharmacyMarkerStyle,
  getEffectiveOpeningStatus,
  lastPharmacyPage,
  openingStatusLabels,
  pharmacyMarkerStyles,
  pharmacyDetailRoute,
  searchPharmacies,
  type MapPharmacy,
} from '../lib/pharmacySearch'
import { useAuthStore } from '../stores/auth'

const props = defineProps<{ full?: boolean; regionCode: string }>()
const auth = useAuthStore()
const provinceRequest = new AbortController()
let pharmacyRequest = new AbortController()
const activeRegionCode = ref(props.regionCode)
const provinceCode = ref(props.regionCode?.slice(0, 2) ?? '')
const districtCode = ref(props.regionCode)
const provinces = ref<RegionOption[]>([])
const districts = ref<RegionOption[]>([])
const loadingProvinces = ref(false)
const loadingDistricts = ref(false)
const provinceError = ref(false)
const districtError = ref(false)
const districtRetry = ref(0)
const regionName = ref('')
const pharmacies = ref<MapPharmacy[]>([])
const page = ref(0)
const isEnd = ref(false)
const loading = ref(false)
const error = ref('')
const selectedId = ref('')
const query = ref('')
const onlyPartner = ref(false)
const visiblePharmacies = computed(() =>
  pharmacies.value.filter(
    (item) =>
      (!onlyPartner.value || item.partnershipApproved) && item.name.includes(query.value.trim()),
  ),
)
const listPage = ref(1)
const pageSize = 5
const pageCount = computed(() => Math.ceil(visiblePharmacies.value.length / pageSize))
const pageItems = computed(() => {
  const start = (listPage.value - 1) * pageSize
  return visiblePharmacies.value.slice(start, start + pageSize)
})

// 서버는 15개씩 반환한다. 마지막 목록 페이지에 도달하면 다음 결과를 미리 받는다.
watch([listPage, pageCount, loading, query, onlyPartner], () => {
  if (!props.full || !page.value || loading.value || error.value) return
  if (listPage.value >= pageCount.value || query.value.trim() || onlyPartner.value) {
    void loadNextPage()
  }
})
watch([query, onlyPartner, activeRegionCode], () => {
  listPage.value = 1
  selectedId.value = ''
})
const selectedPharmacy = computed(() =>
  visiblePharmacies.value.find(({ externalId }) => externalId === selectedId.value),
)
const selectedOwnPharmacy = computed(() =>
  auth.user?.pharmacyId != null &&
  selectedPharmacy.value?.pharmacyId === auth.user.pharmacyId,
)

const pharmacyOptions = computed(() =>
  visiblePharmacies.value.map((pharmacy) => ({
    code: pharmacy.externalId,
    name: pharmacy.name,
    detail: pharmacy.partnershipApproved ? '승인된 제휴 약국' : '일반 약국',
    status: openingStatusLabels[getEffectiveOpeningStatus(pharmacy)],
    color: getPharmacyMarkerStyle(pharmacy).color,
  })),
)

function updateRegionName() {
  const province = provinces.value.find(({ code }) => code === activeRegionCode.value?.slice(0, 2))
  const district = districts.value.find(({ code }) => code === activeRegionCode.value)
  if (!province || !district) return
  regionName.value =
    province.name === district.name ? province.name : `${province.name} ${district.name}`
}

async function loadProvinces() {
  const { signal } = provinceRequest
  loadingProvinces.value = true
  provinceError.value = false
  try {
    const options = await getProvinces(signal)
    if (signal.aborted) return
    provinces.value = options
    updateRegionName()
  } catch {
    if (!signal.aborted) provinceError.value = true
  } finally {
    if (!signal.aborted) loadingProvinces.value = false
  }
}

watch(
  [provinceCode, districtRetry],
  async ([code], _previous, onCleanup) => {
    districts.value = []
    districtError.value = false
    loadingDistricts.value = Boolean(code)
    if (!code) return

    const request = new AbortController()
    onCleanup(() => request.abort())
    try {
      const options = await getDistricts(code, request.signal)
      if (request.signal.aborted) return
      districts.value = options
      updateRegionName()
    } catch {
      if (!request.signal.aborted) districtError.value = true
    } finally {
      if (!request.signal.aborted) loadingDistricts.value = false
    }
  },
  { immediate: true },
)

function retryRegionOptions() {
  if (provinceError.value) void loadProvinces()
  if (districtError.value) districtRetry.value++
}

function changeRegion() {
  if (!districtCode.value || districtCode.value === activeRegionCode.value) return
  pharmacyRequest.abort()
  pharmacyRequest = new AbortController()
  activeRegionCode.value = districtCode.value
  regionName.value = ''
  pharmacies.value = []
  selectedId.value = ''
  page.value = 0
  isEnd.value = false
  loading.value = false
  updateRegionName()
  void loadNextPage()
}

async function loadNextPage() {
  if (loading.value || isEnd.value || page.value >= lastPharmacyPage) return
  if (!activeRegionCode.value) {
    error.value = '약국을 조회할 지역을 선택해 주세요.'
    return
  }

  const nextPage = page.value + 1
  loading.value = true
  error.value = ''
  const { signal } = pharmacyRequest

  try {
    const result = await searchPharmacies(activeRegionCode.value, nextPage, signal)
    if (signal.aborted) return
    if (!regionName.value && result.regionName) regionName.value = result.regionName
    const unique = new Map(pharmacies.value.map((pharmacy) => [pharmacy.externalId, pharmacy]))
    for (const pharmacy of result.pharmacies) {
      if (!unique.has(pharmacy.externalId)) unique.set(pharmacy.externalId, pharmacy)
    }
    pharmacies.value = [...unique.values()]
    page.value = nextPage
    isEnd.value = result.isEnd
  } catch (cause) {
    if (!signal.aborted) {
      error.value = cause instanceof Error ? cause.message : '약국을 불러오지 못했어요.'
    }
  } finally {
    if (!signal.aborted) loading.value = false
  }
}

onMounted(() => {
  void loadProvinces()
  void loadNextPage()
})
onUnmounted(() => {
  provinceRequest.abort()
  pharmacyRequest.abort()
})
</script>

<template>
  <section class="hero-map" aria-labelledby="nearby-title">
    <div class="map-heading">
      <div>
        <p v-if="regionName" class="eyebrow">{{ regionName }}</p>
        <h2 id="nearby-title">가까운 약국</h2>
      </div>
      <div class="map-heading-actions">
        <div class="region-pickers">
          <MapDropdown
            id="home-map-province"
            v-model="provinceCode"
            class="region-picker"
            label="시·도 선택"
            :options="provinces"
            :disabled="loadingProvinces || !provinces.length"
            @update:model-value="districtCode = ''"
          />
          <MapDropdown
            id="home-map-district"
            v-model="districtCode"
            class="region-picker"
            label="시·군·구 선택"
            :options="districts"
            :disabled="loadingDistricts || !districts.length"
            @update:model-value="changeRegion"
          />
        </div>

        <button
          v-if="!full && page && !isEnd && page < lastPharmacyPage && !loading && !error"
          type="button"
          class="btn btn--secondary map-more"
          @click="loadNextPage"
        >
          약국 더 보기
        </button>
        <RouterLink v-if="!full" to="/pharmacies">전체 지도</RouterLink>
      </div>
    </div>
    <div v-if="provinceError || districtError" class="map-message region-error" role="status">
      <span>지역 목록을 불러오지 못했어요.</span>
      <button type="button" class="btn btn--secondary map-more" @click="retryRegionOptions">
        지역 목록 다시 시도
      </button>
    </div>
    <div v-if="full" class="filters">
      <input
        v-model="query"
        type="search"
        class="input"
        aria-label="조회한 약국 이름 검색"
        placeholder="조회한 약국 이름 검색"
      />
      <label><input v-model="onlyPartner" type="checkbox" /> 제휴 약국만 보기</label>
    </div>
    <KakaoMap
      v-if="regionName"
      :key="`${activeRegionCode}:${regionName}`"
      :region-name="regionName"
      :pharmacies="visiblePharmacies"
      :selected-pharmacy="selectedPharmacy"
      @select="selectedId = $event"
    >
      <MapDropdown
        v-if="visiblePharmacies.length"
        id="home-map-pharmacy"
        v-model="selectedId"
        class="map-picker"
        label="약국 선택"
        :options="pharmacyOptions"
      />
      <section
        v-if="selectedPharmacy"
        id="home-map-pharmacy-detail"
        class="panel map-pharmacy"
        aria-label="선택한 약국"
        @keydown.esc="selectedId = ''"
      >
        <div class="map-pharmacy-heading">
          <h3>{{ selectedPharmacy.name }}</h3>
          <button type="button" aria-label="약국 상세 닫기" @click="selectedId = ''">×</button>
        </div>
        <div class="map-badges">
          <span :class="{ partnered: selectedPharmacy.partnershipApproved }">
            {{ selectedPharmacy.partnershipApproved ? '승인된 제휴 약국' : '일반 약국' }}
          </span>
          <span :data-opening-status="getEffectiveOpeningStatus(selectedPharmacy)">
            {{ openingStatusLabels[getEffectiveOpeningStatus(selectedPharmacy)] }}
          </span>
        </div>
        <p v-if="selectedPharmacy.todayOpeningHours">
          오늘 {{ selectedPharmacy.todayOpeningHours.opensAt }}–{{
            selectedPharmacy.todayOpeningHours.closesAt
          }}
        </p>
        <p v-else-if="getEffectiveOpeningStatus(selectedPharmacy) === 'CLOSED'">오늘 휴무</p>
        <p v-else>운영시간 정보 없음</p>
        <small>영업 상태는 등록된 운영시간 기준이에요.</small>
        <div class="map-pharmacy-actions">
          <RouterLink
            class="btn btn--secondary"
            :to="pharmacyDetailRoute(selectedPharmacy, activeRegionCode)"
            >상세 보기</RouterLink
          >
          <RouterLink
            v-if="selectedPharmacy.partnershipApproved && selectedPharmacy.pharmacyId !== null && !selectedOwnPharmacy"
            class="btn"
            :to="{
              name: 'pickup',
              params: { pharmacyId: selectedPharmacy.pharmacyId },
            }"
            >픽업 예약</RouterLink
          >
        </div>
        <p v-if="selectedOwnPharmacy" class="own-pharmacy-notice">
          소속 약국에는 픽업을 신청할 수 없어요.
        </p>
      </section>
    </KakaoMap>
    <div class="map-controls">
      <p v-if="loading" role="status">약국을 불러오는 중이에요.</p>
      <div v-else-if="error" class="map-message">
        <p role="alert">{{ error }}</p>
        <button
          v-if="activeRegionCode"
          type="button"
          class="btn btn--secondary"
          @click="loadNextPage"
        >
          다시 시도
        </button>
      </div>
      <p v-else-if="page && !pharmacies.length" role="status">
        선택한 지역에서 조회된 약국이 없어요.
      </p>

      <p v-else-if="page && !visiblePharmacies.length" role="status">조건에 맞는 약국이 없어요.</p>
      <ul v-if="pharmacies.length" class="map-legend" aria-label="약국 마커 범례">
        <li v-for="style in pharmacyMarkerStyles" :key="style.label">
          <img :src="style.image" alt="" width="22" height="24" />
          {{ style.label }}
        </li>
        <li>
          <img :src="pharmacyMarkerStyles.open.partnerImage" alt="" width="22" height="24" />
          별 표시 · 승인된 제휴 약국
        </li>
      </ul>
    </div>
    <PharmacyResults
      v-if="full && pageItems.length"
      v-model="listPage"
      :items="pageItems"
      :region-code="activeRegionCode"
      :count="visiblePharmacies.length"
      :page-count="pageCount"
    />
  </section>
</template>

<style scoped>
.filters {
  display: flex;
  gap: 16px;
  align-items: center;
  flex-wrap: wrap;
  margin-bottom: 16px;
}
.filters input[type='search'] {
  max-width: 320px;
}

.map-heading {
  display: flex;
  align-items: end;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 18px;
}
.map-heading h2 {
  margin: 0;
  font-size: 23px;
}
.map-heading-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  min-width: 0;
}
.region-pickers {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.region-picker {
  width: clamp(108px, 10vw, 144px);
}
.map-dropdown.map-picker {
  position: absolute;
  z-index: 2;
  inset-block-start: 12px;
  inset-inline-start: 12px;
  width: min(200px, calc(100% - 24px));
  --dropdown-width: min(300px, calc(100cqw - 24px));
  --dropdown-height: 174px;
}
.map-picker :deep(.dropdown-trigger) {
  box-shadow: var(--shadow);
}
.region-error {
  margin-bottom: 12px;
  font-size: 13px;
}
.map-more {
  min-height: 42px;
  padding-inline: 12px;
  font-size: 13px;
}
.map-heading a {
  white-space: nowrap;
  font-size: 13px;
  font-weight: 700;
}
.map-controls {
  display: grid;
  justify-items: start;
  gap: 12px;
  margin-top: 12px;
}
.map-pharmacy {
  position: absolute;
  z-index: 1;
  inset-block-start: 12px;
  inset-inline-end: 12px;
  width: min(280px, calc(100% - 24px));
  max-height: calc(100% - 40px);
  overflow: auto;
  display: grid;
  gap: 8px;
  padding: 14px;
  box-shadow: var(--shadow);
  font-size: 14px;
}
@container pharmacy-map (min-width: 517px) {
  .map-picker {
    --dropdown-height: 240px;
  }
}
@container pharmacy-map (max-width: 516px) {
  .map-pharmacy {
    inset-block-start: 66px;
    max-height: calc(100% - 92px);
  }
}
.map-pharmacy-heading {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 8px;
}
.map-pharmacy-heading h3 {
  overflow-wrap: anywhere;
}
.map-pharmacy-heading button {
  flex: 0 0 32px;
  width: 32px;
  min-height: 32px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--raised);
  color: var(--text);
  font-size: 20px;
}
.map-pharmacy small {
  color: var(--muted);
}
.map-pharmacy-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.map-pharmacy .btn {
  padding-inline: 12px;
  min-height: 38px;
}
.map-pharmacy .own-pharmacy-notice {
  padding: 9px 10px;
  border-radius: 8px;
  background: var(--tinted);
  color: var(--muted);
  font-size: 12px;
  font-weight: 700;
}
.map-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 12px;
  margin: 0;
  padding: 0;
  list-style: none;
  color: var(--muted);
  font-size: 12px;
}
.map-legend li {
  display: flex;
  align-items: center;
  gap: 4px;
}
.map-controls p,
.map-pharmacy p,
.map-pharmacy h3 {
  margin: 0;
}
.map-message,
.map-badges {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.map-badges span {
  border-radius: 999px;
  padding: 4px 10px;
  background: var(--tinted);
  border: 1px solid var(--border);
  font-size: 13px;
}
.map-badges .partnered {
  background: var(--pending);
  color: var(--pending-text);
}
.map-badges [data-opening-status='OPEN'] {
  background: var(--success);
  color: var(--success-text);
}
.map-badges [data-opening-status='CLOSED'] {
  background: var(--error);
  color: var(--error-text);
}
</style>
