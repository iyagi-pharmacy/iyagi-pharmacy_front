<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import KakaoMap from '../components/KakaoMap.vue'
import StatusBadge from '../components/StatusBadge.vue'
import IconPill from '../components/icons/IconPill.vue'
import { pharmacies } from '../data/mockData'

const router = useRouter()
const query = ref('')
const submitSearch = () => router.push({ path: '/consult', query: { q: query.value } })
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

    <section class="hero-map" aria-labelledby="nearby-title">
      <div class="map-heading">
        <div>
          <p class="eyebrow">대림역 주변</p>
          <h2 id="nearby-title">가까운 제휴 약국</h2>
        </div>
        <RouterLink to="/pharmacies">전체 지도</RouterLink>
      </div>
      <KakaoMap />
    </section>

    <section class="home-section pharmacy-section">
      <div class="section-heading">
        <div>
          <p class="eyebrow">오늘 바로 예약</p>
          <h2 class="section-title">가까운 약국</h2>
        </div>
        <RouterLink to="/pharmacies">더 찾아보기</RouterLink>
      </div>
      <div class="pharmacy-list">
        <RouterLink
          v-for="pharmacy in pharmacies.slice(0, 2)"
          :key="pharmacy.name"
          to="/pharmacies"
          class="pharmacy-row"
        >
          <span class="pharmacy-icon"><IconPill /></span
          ><span
            ><strong>{{ pharmacy.name }}</strong
            ><small>{{ pharmacy.distance }} · {{ pharmacy.hours }} · 제휴 약국</small></span
          ><span class="details">상세보기</span>
        </RouterLink>
      </div>
    </section>

    <section class="home-section reservation-section">
      <div class="section-heading">
        <div>
          <p class="eyebrow">진행 중인 예약</p>
          <h2 class="section-title">지금 확인할 일</h2>
        </div>
        <RouterLink to="/reservations">내 예약</RouterLink>
      </div>
      <RouterLink class="reservation-card card" to="/reservations/DL-1203">
        <div>
          <StatusBadge status="pending" />
          <h3>한빛약국에서 확인 중이에요</h3>
          <p>12월 9일 오후 5:30 · 예약번호 DL-1203</p>
        </div>
        <div class="progress">
          <span class="active">요청</span><span>약국 확정</span><span>수령 완료</span>
        </div>
      </RouterLink>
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
  align-self: center;
  padding: 30px 0;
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
.map-heading,
.section-heading {
  display: flex;
  align-items: end;
  justify-content: space-between;
  gap: 16px;
}
.map-heading h2 {
  margin-bottom: 18px;
  font-size: 23px;
}
.map-heading a,
.section-heading a {
  margin-bottom: 18px;
  font-size: 13px;
  font-weight: 700;
}
.home-section {
  grid-column: 1/-1;
}
.pharmacy-list {
  border-top: 1px solid var(--border);
}
.pharmacy-row {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 14px;
  padding: 20px 4px;
  border-bottom: 1px solid var(--border);
}
.pharmacy-row small {
  display: block;
  margin-top: 4px;
  color: var(--muted);
  overflow-wrap: anywhere;
}
.pharmacy-icon {
  display: grid;
  width: 44px;
  height: 44px;
  place-items: center;
  border-radius: 12px;
  background: var(--tinted);
}
.pharmacy-icon svg {
  width: 32px;
  height: 32px;
}
.details {
  font-size: 13px;
  font-weight: 700;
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
  right: 16%;
  left: 16%;
  height: 2px;
  background: var(--border);
}
.progress span {
  position: relative;
  z-index: 1;
  padding-top: 24px;
}
.progress span::before {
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
.progress .active {
  color: var(--text);
}
.progress .active::before {
  background: var(--brand);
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
  .pharmacy-section {
    order: 3;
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
  .pharmacy-row {
    grid-template-columns: auto minmax(0, 1fr);
  }
  .pharmacy-row .details {
    grid-column: 2;
  }
}
</style>
