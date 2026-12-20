<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import KakaoMap from '../components/KakaoMap.vue'
import { openingStatusLabels, type MapPharmacy } from '../lib/pharmacySearch'
import { usePharmacyDetail } from '../lib/usePharmacyDetail'
import { useAuthStore } from '../stores/auth'

const route = useRoute()
const auth = useAuthStore()
const { pharmacy, loading, failed, retry, pickupId } = usePharmacyDetail(
  () => String(route.params.id),
  () => route.query.regionCode,
)
const days = ['월요일', '화요일', '수요일', '목요일', '금요일', '토요일', '일요일']
function hoursText(hours: MapPharmacy['todayOpeningHours'] | undefined, missingText = '운영시간 정보 없음') {
  return hours ? `${hours.opensAt}–${hours.closesAt}` : missingText
}
const todayHoursText = computed(() => {
  const item = pharmacy.value
  if (!item) return '운영시간 정보 없음'
  if (item.todayOpeningHours) return hoursText(item.todayOpeningHours)
  if (!item.openingHours) return '운영시간 정보 없음'
  const day = new Date().getDay()
  const weekdayKey = day === 0 ? 7 : day
  return hoursText(item.openingHours[weekdayKey], '휴무')
})
const holidayHoursText = computed(() => {
  const item = pharmacy.value
  if (!item?.openingHours) return '운영시간 정보 없음'
  if (Object.prototype.hasOwnProperty.call(item, 'holidayOpeningHours')) {
    return hoursText(item.holidayOpeningHours, '휴무')
  }
  if (Object.prototype.hasOwnProperty.call(item.openingHours, 8)) {
    return hoursText(item.openingHours[8], '휴무')
  }
  return '휴무'
})
const isOwnPharmacy = computed(() =>
  auth.user?.pharmacyId != null && pharmacy.value?.pharmacyId === auth.user.pharmacyId,
)
const marker = computed<MapPharmacy | null>(() => {
  const item = pharmacy.value
  if (!item || item.latitude == null || item.longitude == null) return null
  return {
    ...item,
    latitude: item.latitude,
    longitude: item.longitude,
    externalId: item.externalId ?? String(route.params.id),
  }
})
</script>

<template>
  <main class="page">
    <section v-if="loading" class="empty-state" role="status">
      약국 정보를 불러오는 중이에요.
    </section>
    <section v-else-if="!pharmacy" class="empty-state">
      <h1 role="alert">
        {{ failed ? '약국 정보를 불러오지 못했어요' : '약국 정보를 찾을 수 없어요' }}
      </h1>
      <button v-if="failed" type="button" class="btn btn--secondary" @click="retry++">
        다시 시도
      </button>
      <RouterLink class="btn" to="/pharmacies">약국 목록으로</RouterLink>
    </section>
    <template v-else>
      <p class="eyebrow">{{ pharmacy.partnershipApproved ? '승인된 제휴 약국' : '일반 약국' }}</p>
      <h1 class="page-title">{{ pharmacy.name }}</h1>
      <p class="page-lead">{{ pharmacy.address || '주소 정보 없음' }}</p>
      <div class="detail-layout">
        <section class="stack">
          <article class="panel">
            <h2>운영 정보</h2>
            <dl>
              <div>
                <dt>전화번호</dt>
                <dd>
                  <a v-if="pharmacy.phone" :href="`tel:${pharmacy.phone}`">{{ pharmacy.phone }}</a
                  ><template v-else>전화번호 정보 없음</template>
                </dd>
              </div>
              <div>
                <dt>영업 상태</dt>
                <dd>{{ openingStatusLabels[pharmacy.openingStatus] }}</dd>
              </div>
              <div>
                <dt>오늘</dt>
                <dd>{{ todayHoursText }}</dd>
              </div>
              <div>
                <dt>픽업</dt>
                <dd>{{ isOwnPharmacy ? '소속 약국 예약 불가' : pickupId ? '전자처방전 픽업 가능' : '현재 예약 불가' }}</dd>
              </div>
            </dl>
          </article>
          <article class="panel">
            <h2>요일별 운영시간</h2>
            <dl v-if="pharmacy.openingHours">
              <div v-for="(day, index) in days" :key="day">
                <dt>{{ day }}</dt>
                <dd>{{ hoursText(pharmacy.openingHours[index + 1], '휴무') }}</dd>
              </div>
              <div>
                <dt>공휴일</dt>
                <dd>{{ holidayHoursText }}</dd>
              </div>
            </dl>
            <p v-else>운영시간 정보 없음</p>
          </article>
          <div class="actions">
            <RouterLink
              v-if="pickupId && !isOwnPharmacy"
              class="btn"
              :to="{ name: 'pickup', params: { pharmacyId: pickupId } }"
              >처방약 픽업 예약</RouterLink
            >
            <RouterLink class="btn btn--secondary" to="/pharmacies">다른 약국 보기</RouterLink>
          </div>
          <p v-if="isOwnPharmacy" class="own-pharmacy-notice">
            본인 소속 약국에는 처방약 픽업을 신청할 수 없어요.
          </p>
        </section>
        <KakaoMap v-if="marker" compact :pharmacies="[marker]" />
        <p v-else class="empty-state">지도 위치 정보가 없어요.</p>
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
.own-pharmacy-notice {
  margin: 0;
  padding: 13px 15px;
  border-radius: 10px;
  background: var(--tinted);
  color: var(--muted);
  font-size: 13px;
  font-weight: 700;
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
