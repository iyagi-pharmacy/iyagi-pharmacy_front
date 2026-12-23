<script setup lang="ts">
import { ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import HomePharmacyMap from '../components/HomePharmacyMap.vue'
import StatusBadge from '../components/StatusBadge.vue'
import { getActivePickupReservation, getPickupReservations, type PickupReservationListItem } from '../lib/pickupReservations'
import { useAuthStore } from '../stores/auth'

const router = useRouter()
const auth = useAuthStore()
const query = ref('')
const activeReservation = ref<PickupReservationListItem | null>(null)
const reservationLoading = ref(false)
const reservationError = ref('')
const reservationRetry = ref(0)
const submitSearch = () => router.push({ path: '/consult', query: { q: query.value } })

function formatDateTime(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat('ko-KR', {
    month:'long', day:'numeric', weekday:'short', hour:'numeric', minute:'2-digit',
  }).format(date)
}

function nearestActiveReservation(items: PickupReservationListItem[]) {
  return items
    .filter(({ status }) => status === 'PENDING_CONFIRMATION' || status === 'CONFIRMED')
    .sort((first, second) => {
      const firstTime = new Date(first.pickupAt).getTime()
      const secondTime = new Date(second.pickupAt).getTime()
      if (Number.isNaN(firstTime)) return 1
      if (Number.isNaN(secondTime)) return -1
      return firstTime - secondTime
    })[0] ?? null
}

watch([() => auth.user?.id, reservationRetry], async ([userId], _previous, onCleanup) => {
  activeReservation.value = null
  reservationError.value = ''
  if (!userId) return
  const request = new AbortController()
  onCleanup(() => request.abort())
  reservationLoading.value = true
  try {
    let item: PickupReservationListItem | null = null
    try {
      const active = await getActivePickupReservation(request.signal)
      if (active) item = nearestActiveReservation([active])
    } catch {
      // 전용 진행 예약 API가 아직 제공되지 않으면 목록 조회로 대체한다.
    }
    if (!item && !request.signal.aborted) {
      const page = await getPickupReservations({ page:0, size:50 }, request.signal)
      item = nearestActiveReservation(page.content)
    }
    if (!request.signal.aborted) activeReservation.value = item
  } catch (caught) {
    if (!request.signal.aborted) reservationError.value = caught instanceof Error ? caught.message : '진행 중인 예약을 불러오지 못했어요.'
  } finally {
    if (!request.signal.aborted) reservationLoading.value = false
  }
}, { immediate:true })
</script>

<template>
  <main class="page home-page">
    <section class="hero-copy">
      <p class="eyebrow">우리 동네 건강 파트너</p>
      <h1>약이 필요할 때,<br />우리 동네에서.</h1>
      <p>증상을 상담하고 가까운 제휴 약국에서 처방약을 예약해 보세요.</p>
      <form class="ai-search" @submit.prevent="submitSearch">
        <span class="camera" aria-hidden="true">▣</span>
        <label class="sr-only" for="home-search">증상이나 약 이름</label>
        <input id="home-search" v-model="query" placeholder="증상이나 약 이름을 입력하세요" />
        <button type="submit" aria-label="AI 상담 시작">전송</button>
      </form>
      <div class="quick-actions">
        <RouterLink to="/consult?mode=symptom"
          ><strong>증상 상담</strong><span>아픈 곳과 증상을 알려주세요</span></RouterLink
        >
        <RouterLink to="/consult?mode=interaction"
          ><strong>병용 확인</strong><span>함께 먹어도 되는지 확인해요</span></RouterLink
        >
      </div>
    </section>

    <HomePharmacyMap
      v-if="auth.initialized && auth.user"
      :key="`${auth.user.id}:${auth.user.regionCode}`"
      :region-code="auth.user.regionCode"
    />

    <section class="home-section reservation-section">
      <div class="section-heading">
        <div>
          <p class="eyebrow">진행 중인 예약</p>
          <h2 class="section-title">지금 확인할 일</h2>
        </div>
        <RouterLink to="/reservations">내 예약</RouterLink>
      </div>
      <section v-if="reservationLoading" class="reservation-card card reservation-state" role="status">진행 중인 예약을 확인하고 있어요.</section>
      <section v-else-if="reservationError" class="reservation-card card reservation-state">
        <p role="alert">{{ reservationError }}</p><button class="btn btn--secondary" type="button" @click="reservationRetry++">다시 시도</button>
      </section>
      <RouterLink v-else-if="activeReservation" class="reservation-card card" :to="`/reservations/${activeReservation.reservationId}`">
        <div>
          <StatusBadge :status="activeReservation.status === 'CONFIRMED' ? 'confirmed' : 'pending'" />
          <h3>{{ activeReservation.pharmacyName }}{{ activeReservation.status === 'CONFIRMED' ? ' 예약이 확정됐어요' : '에서 확인 중이에요' }}</h3>
          <p>{{ formatDateTime(activeReservation.pickupAt) }} · 예약번호 {{ activeReservation.reservationNumber }}</p>
        </div>
        <div class="progress" :class="{ 'progress--confirmed': activeReservation.status === 'CONFIRMED' }">
          <span class="progress-step" :aria-current="activeReservation.status === 'PENDING_CONFIRMATION' ? 'step' : undefined">요청</span>
          <span class="progress-step progress-step--confirmation" :aria-current="activeReservation.status === 'CONFIRMED' ? 'step' : undefined">
            <span class="progress-label"><span v-if="activeReservation.status === 'CONFIRMED'" aria-hidden="true">✓</span>약국 확정</span>
          </span>
          <span class="progress-step">수령 완료</span>
        </div>
      </RouterLink>
      <section v-else class="reservation-card card reservation-state">
        <div><h3>진행 중인 예약이 없어요</h3><p>가까운 제휴 약국에서 처방약 픽업을 신청해 보세요.</p></div>
        <RouterLink class="btn" to="/pharmacies">약국 찾기</RouterLink>
      </section>
    </section>
  </main>
</template>

<style scoped>
.home-page {
  display: grid;
  grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.25fr);
  gap: 54px 64px;
}
.hero-copy {
  align-self: start;
  padding: clamp(32px, 5vw, 64px) 0 0;
}
.hero-copy h1 {
  margin-bottom: 18px;
  font-size: clamp(38px, 4vw, 58px);
  line-height: 1.12;
  letter-spacing: -0.055em;
}
.hero-copy > p:not(.eyebrow) {
  max-width: 440px;
  color: var(--muted);
  font-size: 16px;
}
.ai-search {
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: center;
  min-height: 58px;
  margin: 32px 0 16px;
  padding: 5px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--raised);
}
.ai-search input {
  min-width: 0;
  height: 46px;
  border: 0;
  outline: 0;
  background: transparent;
}
.ai-search button {
  height: 46px;
  padding: 0 17px;
  border: 0;
  border-radius: 9px;
  background: var(--brand);
  color: white;
  font-weight: 700;
}
.camera {
  padding: 0 14px;
  color: var(--muted);
}
.quick-actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}
.quick-actions a {
  display: grid;
  gap: 3px;
  padding: 14px;
  border-radius: 10px;
  background: var(--tinted);
}
.quick-actions strong {
  font-size: 14px;
}
.quick-actions span {
  color: var(--muted);
  font-size: 12px;
}
.section-heading {
  display: flex;
  align-items: end;
  justify-content: space-between;
  gap: 16px;
}
.section-heading a {
  margin-bottom: 18px;
  font-size: 13px;
  font-weight: 700;
}
.home-section {
  grid-column: 1/-1;
}
.reservation-card {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(280px, 360px);
  align-items: center;
  gap: 40px;
  padding: 26px;
}
.reservation-card h3 {
  margin: 14px 0 5px;
}
.reservation-card p {
  margin: 0;
  color: var(--muted);
}
.reservation-state { justify-items:start; }
.reservation-state > p { margin:0; }
.progress {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  position: relative;
  gap: 6px;
  color: var(--muted);
  font-size: 12px;
  font-weight: 700;
  text-align: center;
}
.progress::before {
  content: '';
  position: absolute;
  z-index: 0;
  top: 8px;
  right: calc((100% - 12px) / 6);
  left: calc((100% - 12px) / 6);
  height: 2px;
  background: var(--border);
}
.progress--confirmed::before {
  background: linear-gradient(to right, var(--brand) 50%, var(--border) 50%);
}
.progress-step {
  position: relative;
  z-index: 1;
  padding-top: 24px;
}
.progress-step::before {
  content: '';
  position: absolute;
  top: 3px;
  left: calc(50% - 5px);
  width: 10px;
  height: 10px;
  border: 3px solid var(--page);
  border-radius: 50%;
  background: var(--border);
}
.progress-step[aria-current='step'] {
  color: var(--text);
}
.progress-step[aria-current='step']::before,
.progress--confirmed .progress-step:first-child::before {
  background: var(--brand);
}
.progress-step--confirmation[aria-current='step'] .progress-label {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 8px;
  border-radius: 999px;
  background: var(--brand);
  color: var(--page);
}
@media (max-width: 800px) {
  .home-page {
    display: flex;
    flex-direction: column;
    gap: 44px;
  }
  .hero-copy {
    padding: 4px 0 0;
  }
  .hero-copy h1 {
    font-size: 38px;
  }
  .hero-map {
    order: 2;
  }
  .reservation-section {
    order: 1;
  }
  .reservation-card {
    grid-template-columns: 1fr;
    gap: 26px;
  }
}
@media (max-width: 480px) {
  .quick-actions {
    grid-template-columns: 1fr;
  }
  .hero-copy h1 {
    font-size: 34px;
  }
}
</style>
