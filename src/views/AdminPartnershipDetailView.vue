<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { approveAdminPartnership, getAdminPartnership, getAdminPartnershipDocument, rejectAdminPartnership } from '../lib/adminPartnership'
import type { WeekdayKey } from '../lib/partnershipApplication'
import { validateRejectionReason, type AdminPartnershipDetail } from '../types/adminPartnership'

const route = useRoute()
const application = ref<AdminPartnershipDetail | null>(null)
const loading = ref(true)
const error = ref('')
const actionError = ref('')
const processing = ref(false)
const rejectionReason = ref('')
const rejectionOpen = ref(false)
const documentLoading = ref<string | null>(null)
let request: AbortController | null = null
const id = computed(() => Number(route.params.id))
const rejectionError = computed(() => validateRejectionReason(rejectionReason.value))
const statusLabel = computed(() => ({ PENDING:'심사 대기', APPROVED:'승인', REJECTED:'반려' })[application.value?.status ?? 'PENDING'])
const weekdayLabels: Record<string,string> = { '1':'월', '2':'화', '3':'수', '4':'목', '5':'금', '6':'토', '7':'일' }
const weekdays = Object.keys(weekdayLabels) as WeekdayKey[]
const formatDate = (value?: string|null) => value ? new Intl.DateTimeFormat('ko-KR',{dateStyle:'long',timeStyle:'short'}).format(new Date(value)) : '-'

async function load() {
  if (!Number.isInteger(id.value) || id.value<1) { error.value='잘못된 신청 번호예요.'; loading.value=false; return }
  request?.abort(); request=new AbortController(); loading.value=true; error.value=''
  try { application.value=await getAdminPartnership(id.value,request.signal); rejectionReason.value=application.value.rejectionReason ?? '' }
  catch(caught){ if((caught as DOMException).name!=='AbortError') error.value=(caught as Error).message }
  finally{ loading.value=false }
}
async function approve(){ if(!application.value||application.value.status!=='PENDING'||processing.value)return; if(!window.confirm('이 제휴 신청을 승인할까요?'))return; processing.value=true;actionError.value='';try{await approveAdminPartnership(id.value);await load()}catch(caught){actionError.value=(caught as Error).message}finally{processing.value=false} }
async function reject(){ if(!application.value||application.value.status!=='PENDING'||rejectionError.value||processing.value)return;processing.value=true;actionError.value='';try{await rejectAdminPartnership(id.value,rejectionReason.value.trim());rejectionOpen.value=false;await load()}catch(caught){actionError.value=(caught as Error).message}finally{processing.value=false} }
async function openDocument(type:'pharmacist-license'|'pharmacy-registration') { documentLoading.value=type;actionError.value='';try{const blob=await getAdminPartnershipDocument(id.value,type);const url=URL.createObjectURL(blob);window.open(url,'_blank','noopener,noreferrer');window.setTimeout(()=>URL.revokeObjectURL(url),60_000)}catch(caught){actionError.value=(caught as Error).message}finally{documentLoading.value=null} }
onMounted(load);onUnmounted(()=>request?.abort())
</script>

<template>
  <main class="page detail-page"><RouterLink class="back-link" :to="{name:'admin-partnerships'}">← 제휴 신청 목록</RouterLink>
    <section v-if="loading" class="empty-state" role="status">신청 상세를 불러오고 있어요.</section>
    <section v-else-if="error||!application" class="empty-state"><h1>신청 정보를 확인할 수 없어요</h1><p>{{ error }}</p><button class="btn btn--secondary" @click="load">다시 시도</button></section>
    <template v-else><div class="detail-heading"><div><p class="eyebrow">제휴 신청 #{{ application.id }}</p><h1 class="page-title">{{ application.pharmacyName }}</h1><p class="page-lead">{{ application.pharmacyAddress }}</p></div><span class="status" :class="`status--${application.status.toLowerCase()}`">{{ statusLabel }}</span></div>
      <div class="detail-grid"><div class="detail-main">
        <section class="panel"><h2>약국·개설자 정보</h2><dl><div><dt>카카오 장소 ID</dt><dd>{{ application.externalCode }}</dd></div><div><dt>전화번호</dt><dd>{{ application.pharmacyPhone }}</dd></div><div><dt>개설자</dt><dd>{{ application.ownerName }}</dd></div><div><dt>약사 면허번호</dt><dd>{{ application.pharmacistLicenseNumber }}</dd></div><div><dt>신청 시각</dt><dd>{{ formatDate(application.submittedAt) }}</dd></div><div><dt>심사 시각</dt><dd>{{ formatDate(application.reviewedAt) }}</dd></div></dl></section>
        <section class="panel"><h2>요일별 운영시간</h2><div class="hours"><div v-for="day in weekdays" :key="day"><strong>{{ weekdayLabels[day] }}</strong><span>{{ application.openingHours[day] ? `${application.openingHours[day]?.opensAt}–${application.openingHours[day]?.closesAt}` : '휴무' }}</span></div><div><strong>공휴일</strong><span>{{ application.holidayOpeningHours ? `${application.holidayOpeningHours.opensAt}–${application.holidayOpeningHours.closesAt}` : '휴무' }}</span></div></div></section>
        <section v-if="application.rejectionReason" class="panel rejection"><h2>반려 사유</h2><p>{{ application.rejectionReason }}</p></section>
      </div><aside class="panel action-panel"><h2>증빙 서류</h2><button class="btn btn--secondary" :disabled="documentLoading!==null" @click="openDocument('pharmacist-license')">{{ documentLoading==='pharmacist-license'?'불러오는 중':'약사 면허증 보기' }}</button><button class="btn btn--secondary" :disabled="documentLoading!==null" @click="openDocument('pharmacy-registration')">{{ documentLoading==='pharmacy-registration'?'불러오는 중':'약국개설등록증 보기' }}</button><hr /><template v-if="application.status==='PENDING'"><h2>심사 처리</h2><button class="btn" :disabled="processing" @click="approve">승인하기</button><button class="btn reject-button" :disabled="processing" @click="rejectionOpen=true">반려하기</button><div v-if="rejectionOpen" class="reject-form"><label for="rejection-reason">반려 사유</label><textarea id="rejection-reason" v-model="rejectionReason" class="textarea" maxlength="500" placeholder="반려 사유를 입력하세요"></textarea><small>{{ rejectionReason.length }}/500</small><p v-if="rejectionError" class="error">{{ rejectionError }}</p><div><button type="button" @click="rejectionOpen=false">취소</button><button type="button" :disabled="Boolean(rejectionError)||processing" @click="reject">반려 확정</button></div></div></template><p v-else class="helper">심사가 완료된 신청은 다시 처리할 수 없어요.</p><p v-if="actionError" class="error" role="alert">{{ actionError }}</p></aside></div>
    </template>
  </main>
</template>

<style scoped>
.detail-page{width:min(1050px,calc(100% - 48px))}.back-link{display:inline-block;margin-bottom:26px;color:var(--muted);font-weight:700}.detail-heading{display:flex;align-items:start;justify-content:space-between;gap:24px;margin-bottom:24px}.status{padding:7px 11px;border-radius:999px;background:var(--warning);color:var(--warning-text);font-size:12px;font-weight:800}.status--approved{background:#dff5e9;color:#187d60}.status--rejected{background:#fde8e6;color:var(--error-text)}.detail-grid{display:grid;grid-template-columns:minmax(0,1fr) 300px;align-items:start;gap:20px}.detail-main{display:grid;gap:20px}.panel h2{margin:0 0 18px;font-size:18px}.panel dl{display:grid;grid-template-columns:1fr 1fr;gap:18px;margin:0}.panel dl div{display:grid;gap:5px}.panel dt{color:var(--muted);font-size:12px;font-weight:700}.panel dd{margin:0;font-weight:700}.hours{display:grid;grid-template-columns:repeat(2,1fr);gap:9px}.hours div{display:flex;justify-content:space-between;padding:10px 12px;border-radius:8px;background:var(--tinted)}.action-panel{display:grid;gap:10px;position:sticky;top:94px}.action-panel h2{margin:0 0 4px}.action-panel hr{width:100%;margin:10px 0;border:0;border-top:1px solid var(--border)}.reject-button{border-color:#d58076;background:white;color:var(--error-text)}.reject-form{display:grid;gap:7px;margin-top:6px;padding:12px;border-radius:10px;background:#fff5f3}.reject-form label{font-size:13px;font-weight:800}.reject-form small{text-align:right;color:var(--muted)}.reject-form>div{display:flex;justify-content:flex-end;gap:8px}.reject-form>div button{padding:7px 10px;border:1px solid var(--border);border-radius:7px;background:white;font-weight:700}.reject-form>div button:last-child{border-color:var(--error-text);background:var(--error-text);color:white}.error{margin:0;color:var(--error-text);font-size:12px}.rejection{border-color:#ecc8c3;background:#fff9f7}.rejection p{margin:0;line-height:1.7}@media(max-width:760px){.detail-page{width:min(100% - 32px,560px)}.detail-grid{grid-template-columns:1fr}.action-panel{position:static}.panel dl,.hours{grid-template-columns:1fr}.detail-heading{display:grid}}
</style>
