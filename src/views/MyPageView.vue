<script setup lang="ts">
import { ref } from 'vue'
import FilePicker from '../components/FilePicker.vue'
const edit = ref(false)
const partnership = ref(false)
const partnershipSubmitted = ref(false)

const submitPartnership = () => {
  partnershipSubmitted.value = true
}
</script>

<template>
  <main class="page page--narrow">
    <p class="eyebrow">마이페이지</p><h1 class="page-title">김하늘님, 안녕하세요</h1><p class="page-lead">계정 정보와 약국 제휴 신청을 관리할 수 있어요.</p>
    <section class="profile-card card"><div class="avatar">김<span>✎</span></div><div><h2>김하늘</h2><p>haneul@example.com · 서울 영등포구</p></div><button class="btn btn--secondary" @click="edit=!edit">프로필 수정</button></section>
    <form v-if="edit" class="panel edit-form" @submit.prevent="edit=false"><div class="field"><label for="profile-nickname">닉네임</label><input id="profile-nickname" class="input" value="하늘" /></div><div class="field"><label for="profile-phone">전화번호</label><input id="profile-phone" class="input" value="010-1234-5678" /></div><div class="field profile-file"><label for="profile-image">프로필 사진</label><FilePicker id="profile-image" accept="image/*" hint="JPG 또는 PNG 파일 한 개" /></div><button class="btn" type="submit">변경 저장</button></form>
    <div class="mypage-grid"><section class="panel"><h2 class="section-title">계정 관리</h2><RouterLink to="/medications">가족 복약 프로필 관리</RouterLink><RouterLink to="/reservations">내 예약 기록</RouterLink><RouterLink to="/login">로그아웃</RouterLink></section><section class="panel partner"><h2 class="section-title">약국 관계자이신가요?</h2><template v-if="partnershipSubmitted"><span class="review-badge">심사 대기</span><p>제휴 신청이 접수됐어요. 심사 결과는 등록한 연락처로 안내할 예정입니다.</p></template><template v-else><p>약사 자격증, 약국 위치와 운영시간을 제출해 제휴를 신청할 수 있어요.</p><button class="btn btn--secondary" @click="partnership=true">약국 제휴 신청</button></template><RouterLink class="staff-link" to="/staff">약국 담당자 목업 보기</RouterLink></section></div>
    <form v-if="partnership && !partnershipSubmitted" class="panel partnership" @submit.prevent="submitPartnership"><div class="section-heading"><h2>약국 제휴 신청</h2><button type="button" @click="partnership=false">닫기</button></div><div class="grid-2"><div class="field"><label for="partner-name">약국명</label><input id="partner-name" class="input" placeholder="약국명을 입력하세요" required /></div><div class="field"><label for="partner-phone">연락처</label><input id="partner-phone" class="input" placeholder="02-000-0000" required /></div></div><div class="field"><label for="pharmacist-license">약사 자격증</label><FilePicker id="pharmacist-license" accept="image/*,.pdf" hint="자격증 이미지 또는 PDF 파일 한 개" /></div><div class="field"><label for="partner-address">약국 주소</label><input id="partner-address" class="input" placeholder="도로명 주소를 입력하세요" required /></div><div class="field"><label for="partner-hours">운영시간</label><input id="partner-hours" class="input" placeholder="평일 09:00~20:00" required /></div><button class="btn" type="submit">신청서 제출</button></form>
  </main>
</template>

<style scoped>
.profile-card { display:grid; grid-template-columns:auto minmax(0,1fr) auto; align-items:center; gap:18px; margin-top:36px; padding:24px; }.avatar { position:relative; display:grid; width:70px; height:70px; place-items:center; border-radius:50%; background:#f6e1a8; font-size:26px; font-weight:800; }.avatar span { position:absolute; right:-2px; bottom:0; display:grid; width:24px; height:24px; place-items:center; border:1px solid var(--border); border-radius:50%; background:white; font-size:12px; }.profile-card h2 { margin:0 0 4px; }.profile-card p { margin:0; color:var(--muted); overflow-wrap:anywhere; }
.edit-form { display:grid; grid-template-columns:1fr 1fr; align-items:end; gap:14px; margin-top:16px; }.edit-form .profile-file { grid-column:1/-1; }.edit-form>.btn { justify-self:start; }.mypage-grid { display:grid; grid-template-columns:1fr 1fr; gap:20px; margin-top:24px; }.mypage-grid section { display:grid; align-content:start; gap:14px; }.mypage-grid a { padding-bottom:12px; border-bottom:1px solid var(--border); font-weight:600; }.partner p { color:var(--muted); }.partner .staff-link { padding:0; border:0; color:var(--muted); font-size:13px; text-decoration:underline; }.review-badge { width:max-content; padding:6px 10px; border-radius:999px; background:var(--warning); color:var(--warning-text); font-size:13px; font-weight:800; }.partnership { display:grid; gap:18px; margin-top:24px; }.section-heading { display:flex; justify-content:space-between; }.section-heading button { border:0; background:transparent; font-weight:700; }
@media (max-width:680px) { .profile-card { grid-template-columns:auto 1fr; }.profile-card .btn { grid-column:1/-1; }.edit-form,.mypage-grid { grid-template-columns:1fr; } }
</style>
