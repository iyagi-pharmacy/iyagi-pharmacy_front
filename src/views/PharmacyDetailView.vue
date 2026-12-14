<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import KakaoMap from '../components/KakaoMap.vue'
import { pharmacies } from '../data/mockData'
import {
  lastPharmacyPage,
  openingStatusLabels,
  searchPharmacies,
  type MapPharmacy,
} from '../lib/pharmacySearch'
import { useAuthStore } from '../stores/auth'

const route = useRoute()
const auth = useAuthStore()
const routeId = computed(() => String(route.params.id))
const livePharmacy = ref<MapPharmacy>()
const mockPharmacy = computed(() => pharmacies.find((item) => item.id === routeId.value))
const loading = ref(false)
const error = ref('')
const retry = ref(0)

watch(
  [routeId, () => route.query.regionCode, retry],
  async ([id, regionCode], _previous, onCleanup) => {
    livePharmacy.value = undefined
    loading.value = false
    error.value = ''
    if (!id.startsWith('kakao-') || typeof regionCode !== 'string' || !/^\d{5}$/.test(regionCode))
      return

    const externalId = id.slice('kakao-'.length)
    const request = new AbortController()
    const { signal } = request
    onCleanup(() => request.abort())
    loading.value = true
    try {
      for (let page = 1; page <= lastPharmacyPage; page++) {
        const result = await searchPharmacies(regionCode, page, signal)
        if (signal.aborted) return
        livePharmacy.value = result.pharmacies.find((item) => item.externalId === externalId)
        if (livePharmacy.value || result.isEnd) break
      }
    } catch (cause) {
      if (!signal.aborted) {
        error.value = cause instanceof Error ? cause.message : '약국 정보를 불러오지 못했어요.'
      }
    } finally {
      if (!signal.aborted) loading.value = false
    }
  },
  { immediate: true },
)

const name = computed(() => livePharmacy.value?.name ?? mockPharmacy.value?.name)
const partner = computed(
  () => livePharmacy.value?.partnershipApproved ?? mockPharmacy.value?.partner,
)
const openingHours = computed(() => {
  if (mockPharmacy.value) return mockPharmacy.value.openingHours
  const hours = livePharmacy.value?.todayOpeningHours
  return hours ? `오늘 ${hours.opensAt}–${hours.closesAt}` : '운영시간 정보 없음'
})
const pickupRoute = computed(() => {
  if (!partner.value) return undefined
  const pharmacy = livePharmacy.value
  if (!pharmacy) return { name: 'pickup', params: { pharmacyId: mockPharmacy.value?.id } }
  if (pharmacy.pharmacyId === null || !auth.user) return undefined
  return {
    name: 'pickup',
    params: { pharmacyId: pharmacy.pharmacyId },
    state: { mapPickup: { id: pharmacy.pharmacyId, name: pharmacy.name, userId: auth.user.id } },
  }
})
</script>

<template>
  <main class="page">
    <section v-if="loading" class="empty-state" role="status">
      약국 정보를 불러오는 중이에요.
    </section>
    <section v-else-if="!name" class="empty-state">
      <h1>약국 정보를 찾을 수 없어요</h1>
      <p v-if="error" role="alert">{{ error }}</p>
      <p v-else>목록에서 다시 약국을 선택해 주세요.</p>
      <button v-if="error" type="button" class="btn btn--secondary" @click="retry++">
        다시 시도
      </button>
      <RouterLink class="btn" to="/pharmacies">약국 목록으로</RouterLink>
    </section>
    <template v-else>
      <p class="eyebrow">약국 상세</p>
      <h1 class="page-title">{{ name }}</h1>
      <p v-if="mockPharmacy" class="page-lead">
        {{ mockPharmacy.address }} · {{ mockPharmacy.distance }}
      </p>
      <div class="detail-layout">
        <section class="stack">
          <article class="panel">
            <h2>운영 정보</h2>
            <dl>
              <div>
                <dt>운영시간</dt>
                <dd>{{ openingHours }}</dd>
              </div>
              <div v-if="livePharmacy">
                <dt>영업 상태</dt>
                <dd>
                  {{ openingStatusLabels[livePharmacy.openingStatus] }} · 등록된 운영시간 기준
                </dd>
              </div>
              <div v-if="mockPharmacy">
                <dt>전화번호</dt>
                <dd>{{ mockPharmacy.phone }}</dd>
              </div>
              <div>
                <dt>제휴 상태</dt>
                <dd>
                  {{ partner ? '승인된 제휴 약국' : livePharmacy ? '일반 약국' : '제휴 준비 중' }}
                </dd>
              </div>
              <div>
                <dt>픽업</dt>
                <dd>{{ pickupRoute ? '전자처방전 픽업 가능' : '현재 예약 불가' }}</dd>
              </div>
            </dl>
          </article>
          <div class="actions">
            <RouterLink v-if="pickupRoute" class="btn" :to="pickupRoute"
              >처방약 픽업 예약</RouterLink
            >
            <RouterLink class="btn btn--secondary" to="/pharmacies">다른 약국 보기</RouterLink>
          </div>
        </section>
        <KakaoMap :key="routeId" compact :pharmacies="livePharmacy ? [livePharmacy] : undefined" />
      </div>
    </template>
  </main>
</template>

<style scoped>
.detail-layout {
  display: grid;
  grid-template-columns: minmax(0, 0.8fr) minmax(0, 1.2fr);
  gap: 24px;
  margin-top: 36px;
}
.panel dl {
  display: grid;
  gap: 14px;
}
.panel dl div {
  display: grid;
  grid-template-columns: 110px 1fr;
}
.panel dt {
  color: var(--muted);
}
.panel dd {
  margin: 0;
  font-weight: 700;
}
.actions {
  display: flex;
  gap: 8px;
}
.actions a {
  display: grid;
  place-items: center;
}
@media (max-width: 760px) {
  .detail-layout {
    grid-template-columns: 1fr;
  }
  .actions {
    flex-direction: column;
  }
}
</style>
