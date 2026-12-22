<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import IconPill from '../components/icons/IconPill.vue'
import { medications, takenRecords } from '../data/mockData'

import { createFamilyProfile, getMedicationProfiles } from '../lib/medicationProfiles'
import { useAuthStore } from '../stores/auth'
import type { FamilyRelationship, MedicationProfileSummary } from '../types/contracts'

const relationships: Record<FamilyRelationship, string> = {
  PARENT: '부모',
  SPOUSE: '배우자',
  CHILD: '자녀',
  SIBLING: '형제·자매',
  OTHER: '기타',
}
const auth = useAuthStore()
const request = new AbortController()
const profiles = ref<MedicationProfileSummary[]>([])
const selectedProfileId = ref<number | null>(null)
const selectedProfile = computed(() => profiles.value.find(({ profileId }) => profileId === selectedProfileId.value))
const profileLabel = (profile: MedicationProfileSummary) =>
  profile.relationship === 'SELF' ? auth.user?.nickname || profile.name : profile.name
const selectedName = computed(() => selectedProfile.value ? profileLabel(selectedProfile.value) : '')
const loading = ref(false)
const listError = ref('')
const familyOpen = ref(false)
const familyName = ref('')
const relationship = ref<FamilyRelationship | ''>('')
const saving = ref(false)
const familyError = ref('')
const reminderOpen = ref(false)
const profileMedications = computed(() => medications.filter((item) => item.profile === selectedProfile.value?.name))
const currentMedication = computed(() => profileMedications.value.find((item) => item.active))
const recordKey = computed(() => `${selectedProfileId.value}:${currentMedication.value?.id ?? 'none'}:2026-12-09`)
const taken = computed({ get: () => Boolean(takenRecords[recordKey.value]), set: (value) => { takenRecords[recordKey.value] = value } })

async function loadProfiles() {
  loading.value = true
  listError.value = ''
  try {
    profiles.value = await getMedicationProfiles(request.signal)
    if (!selectedProfile.value) selectedProfileId.value = profiles.value[0]?.profileId ?? null
  } catch (error) {
    if (!request.signal.aborted) {
      listError.value = error instanceof Error ? error.message : '복약 대상 목록을 불러오지 못했어요.'
    }
  } finally {
    loading.value = false
  }
}

async function saveFamily() {
  if (saving.value || loading.value) return
  const name = familyName.value.trim()
  if (!name || familyName.value.length > 100 || !relationship.value) {
    familyError.value = '이름을 100자 이내로 입력하고 관계를 선택해 주세요.'
    return
  }
  saving.value = true
  familyError.value = ''
  try {
    const created = await createFamilyProfile(name, relationship.value, request.signal)
    if (!profiles.value.some(({ profileId }) => profileId === created.profileId)) {
      profiles.value = [...profiles.value, created]
    }
    familyName.value = ''
    relationship.value = ''
    familyOpen.value = false
    await loadProfiles()
  } catch (error) {
    if (!request.signal.aborted) {
      familyError.value = error instanceof Error ? error.message : '가족을 추가하지 못했어요.'
    }
  } finally {
    saving.value = false
  }
}

onMounted(loadProfiles)
onUnmounted(() => request.abort())
</script>

<template>
  <main class="page">
    <div class="title-row"><div><p class="eyebrow">내 약과 복약 알림</p><h1 class="page-title">복용약을 한눈에 관리해요</h1><p class="page-lead">본인과 가족의 복용약, 반복 알림, 유통기한을 구분해 기록하세요.</p></div><RouterLink class="btn" :to="{ name: 'medication-new', query: selectedProfileId === null ? {} : { profileId: selectedProfileId } }">복용약 등록</RouterLink></div>
    <div class="profiles" role="group" aria-label="복약 대상">
      <button v-for="profile in profiles" :key="profile.profileId" type="button" :class="{ active: selectedProfileId === profile.profileId }" :aria-pressed="selectedProfileId === profile.profileId" @click="selectedProfileId = profile.profileId">
        {{ profileLabel(profile) }}
      </button>
      <button type="button" :aria-expanded="familyOpen" :disabled="saving" @click="familyOpen = !familyOpen">+ 가족 추가</button>
    </div>
    <p v-if="loading" role="status">복약 대상 목록을 불러오는 중이에요.</p>
    <div v-if="listError" class="profile-list-error">
      <p role="alert">{{ listError }}</p>
      <button class="btn btn--secondary" type="button" @click="loadProfiles">다시 불러오기</button>
    </div>
    <form v-if="familyOpen" class="panel family-form" aria-labelledby="family-title" novalidate @submit.prevent="saveFamily">
      <h2 id="family-title">가족 추가</h2>
      <div class="grid-2">
        <div class="field">
          <label for="family-name">이름</label>
          <input id="family-name" v-model="familyName" class="input" maxlength="100" required :disabled="saving" />
        </div>
        <div class="field">
          <label for="family-relationship">관계</label>
          <select id="family-relationship" v-model="relationship" class="input" required :disabled="saving">
            <option value="" disabled>관계를 선택하세요</option>
            <option v-for="(label, value) in relationships" :key="value" :value="value">{{ label }}</option>
          </select>
        </div>
      </div>
      <p v-if="familyError" class="family-error" role="alert">{{ familyError }}</p>
      <div class="family-actions">
        <button class="btn btn--secondary" type="button" :disabled="saving" @click="familyOpen = false">취소</button>
        <button class="btn" type="submit" :disabled="saving || loading">{{ saving ? '저장 중…' : '가족 저장' }}</button>
      </div>
    </form>
    <section class="today-card">
      <div><p class="eyebrow">오늘의 복약 일정</p><h2>{{ selectedName ? `${selectedName}님의 다음 알림` : '다음 알림' }}</h2><p>{{ currentMedication ? `${currentMedication.name} · ${currentMedication.schedule}` : '예정된 복약 일정이 없어요' }}</p></div><button class="btn btn--accent" :disabled="!currentMedication" @click="taken = !taken">{{ taken ? '복용 기록 완료' : '복용했어요' }}</button>
    </section>
    <section class="medication-section"><div class="section-heading"><h2 class="section-title">복용 중인 약</h2><RouterLink class="text-button" to="/reminders">알림 관리</RouterLink></div>
      <div class="medication-grid"><RouterLink v-for="medicine in profileMedications" :key="medicine.id" :to="`/medications/${medicine.id}`" class="medication-card panel"><span class="pill"><IconPill /></span><div><h3>{{ medicine.name }}</h3><p>{{ medicine.schedule }}</p><small>사용자 보유 약 유통기한 {{ medicine.expiresOn }}</small></div><span :class="['active-label',{off:!medicine.active}]">{{ medicine.active?'알림 켜짐':'알림 꺼짐' }}</span></RouterLink></div>
    </section>
    <section class="license-note panel"><strong>허가 자료의 사용기간과 보유 약의 유통기한은 달라요</strong><p>제품 허가 자료는 공식 품목 정보에서, 실제 보유 제품의 유통기한은 포장에 표시된 날짜로 관리합니다.</p></section>
    <div v-if="reminderOpen" class="modal-backdrop" @click.self="reminderOpen=false"><section class="reminder-modal" role="dialog" aria-modal="true" aria-labelledby="reminder-title"><button class="close" @click="reminderOpen=false">닫기</button><p class="eyebrow">복약 알림</p><h2 id="reminder-title">알림 시간과 대상을 정하세요</h2><div class="field"><label>복용 대상</label><select v-model="selectedProfileId" class="select"><option v-for="profile in profiles" :key="profile.profileId" :value="profile.profileId">{{ profileLabel(profile) }}</option></select></div><div class="field"><label>알림 시각</label><input class="input" type="time" value="20:00" /></div><div class="weekdays"><button v-for="day in ['월','화','수','목','금','토','일']" :key="day">{{ day }}</button></div><button class="btn btn--wide" @click="reminderOpen=false">알림 저장</button></section></div>
  </main>
</template>

<style scoped>
.title-row,.section-heading { display:flex; align-items:end; justify-content:space-between; gap:24px; }.title-row .btn { flex:none; }
.profiles { display:flex; flex-wrap:wrap; gap:8px; margin:36px 0 18px; }.profiles button { min-height:40px; padding:0 16px; border:1px solid var(--border); border-radius:999px; background:var(--raised); font-weight:700; }.profiles button.active { border-color:var(--brand); background:var(--brand); color:white; }
.family-form { display:grid; gap:14px; margin-bottom:18px; }
.family-form h2,.family-error,.profile-list-error p { margin:0; }
.family-error,.profile-list-error p { color:var(--error-text); }
.family-actions { display:flex; justify-content:flex-end; gap:8px; }
.profile-list-error { display:flex; flex-wrap:wrap; align-items:center; gap:8px; margin-bottom:18px; }
.today-card { display:flex; align-items:center; justify-content:space-between; gap:24px; padding:28px; border-radius:18px; background:var(--brand); color:white; }.today-card h2 { margin-bottom:8px; }.today-card p { margin:0; color:#dccfbe; }
.btn--accent:hover { background:#f6d788; color:#30221c; }.btn--accent:disabled { background:var(--disabled); color:var(--muted); }
.medication-section { margin-top:40px; }.text-button { border:0; background:transparent; font-weight:700; text-decoration:underline; }
.medication-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:16px; }.medication-card { display:grid; grid-template-columns:auto minmax(0,1fr) auto; align-items:center; gap:16px; }.medication-card h3 { margin:0 0 4px; }.medication-card p { margin:0; color:var(--muted); }.medication-card small { color:var(--muted); overflow-wrap:anywhere; }.pill { display:grid; width:52px; height:52px; place-items:center; border-radius:12px; background:var(--tinted); font-size:25px; }.pill svg { width:34px; height:34px; }.active-label { color:var(--success-text); font-size:12px; font-weight:700; }.active-label.off { color:var(--muted); }
.license-note { margin-top:24px; border-left:4px solid var(--accent); }.license-note p { margin:5px 0 0; color:var(--muted); }
.modal-backdrop { position:fixed; z-index:80; inset:0; display:grid; place-items:center; padding:20px; background:rgb(48 34 28 / 55%); }.reminder-modal { width:min(480px,100%); padding:28px; border-radius:22px; background:var(--raised); box-shadow:var(--shadow); }.reminder-modal h2 { margin-bottom:24px; }.reminder-modal .field { margin-top:14px; }.close { float:right; border:0; background:transparent; font-weight:700; }.weekdays { display:grid; grid-template-columns:repeat(7,1fr); gap:6px; margin:18px 0; }.weekdays button { aspect-ratio:1; border:1px solid var(--border); border-radius:8px; background:var(--tinted); }
@media (max-width:720px) { .title-row { align-items:start; flex-direction:column; }.medication-grid { grid-template-columns:1fr; }.today-card { align-items:stretch; flex-direction:column; }.medication-card { grid-template-columns:auto 1fr; }.active-label { grid-column:2; } }
</style>
