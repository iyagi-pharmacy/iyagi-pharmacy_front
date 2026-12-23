<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import MedicationImage from '../components/MedicationImage.vue'
import {
  createFamilyProfile, deleteMedication, getMedicationProfiles, getNextDose, getProfileMedications,
  markDoseTaken, MedicationApiError,
} from '../lib/medicationProfiles'
import { hasMedicationEnded, koreanDateString } from '../lib/medicationDates'
import { useAuthStore } from '../stores/auth'
import type { FamilyRelationship, MedicationDose, MedicationProfileSummary, UserMedicationSummary } from '../types/contracts'

const relationships: Record<FamilyRelationship, string> = {
  PARENT: '부모',
  SPOUSE: '배우자',
  CHILD: '자녀',
  SIBLING: '형제·자매',
  OTHER: '기타',
}
const auth = useAuthStore()
const route = useRoute()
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
const profileMedications = ref<UserMedicationSummary[]>([])
const medicationLoading = ref(false)
const medicationError = ref('')
const medicationRetry = ref(0)
const deletingId = ref<number | null>(null)
const expandedMedicationIds = ref(new Set<number>())
const deletionError = ref('')
const nextDose = ref<MedicationDose | null>(null)
const doseLoading = ref(false)
const doseSaving = ref(false)
const doseError = ref('')
const doseRetry = ref(0)
const doseTime = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})

const doseDay = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', weekday: 'short',
})
const doseDate = computed(() => {
  if (!nextDose.value) return null
  const scheduled = new Date(nextDose.value.scheduledAt)
  const day = koreanDateString(scheduled)
  const now = new Date()
  if (day === koreanDateString(now)) return { label: '오늘', today: true }
  const tomorrow = koreanDateString(new Date(now.getTime() + 86_400_000))
  return { label: day === tomorrow ? '내일' : doseDay.format(scheduled), today: false }
})

function refreshDose() {
  if (!document.hidden && !doseSaving.value) doseRetry.value++
}

watch([selectedProfileId, medicationRetry, doseRetry], async ([profileId], _, onCleanup) => {
  nextDose.value = null
  doseError.value = ''
  doseLoading.value = profileId !== null
  if (profileId === null) return

  const controller = new AbortController()
  let timer: number | undefined
  onCleanup(() => {
    controller.abort()
    window.clearTimeout(timer)
  })
  try {
    const dose = await getNextDose(profileId, controller.signal)
    if (controller.signal.aborted) return
    nextDose.value = dose
    // 알림 시각의 다음 분 또는 한국 시간 자정에 카드를 갱신한다.
    const midnight = Date.parse(`${koreanDateString()}T00:00:00+09:00`) + 86_400_000
    const refreshAt = dose ? Math.min(Date.parse(dose.scheduledAt) + 60_000, midnight) : midnight
    timer = window.setTimeout(refreshDose, Math.max(1000, refreshAt - Date.now()))
  } catch {
    if (!controller.signal.aborted) doseError.value = '복약 일정을 불러오지 못했어요.'
  } finally {
    if (!controller.signal.aborted) doseLoading.value = false
  }
})

async function takeDose() {
  const profileId = selectedProfileId.value
  const dose = nextDose.value
  if (profileId === null || !dose || !doseDate.value?.today || doseSaving.value || doseLoading.value) return
  doseSaving.value = true
  doseError.value = ''
  try {
    await markDoseTaken(profileId, dose, request.signal)
    if (!request.signal.aborted && selectedProfileId.value === profileId) doseRetry.value++
  } catch (error) {
    if (request.signal.aborted || selectedProfileId.value !== profileId) return
    if (error instanceof MedicationApiError && error.code === 'STALE_DOSE') {
      nextDose.value = null
      doseError.value = error.message
    } else {
      doseError.value = '복용 기록을 저장하지 못했어요. 다시 시도해 주세요.'
    }
  } finally {
    doseSaving.value = false
  }
}

async function loadProfiles() {
  loading.value = true
  listError.value = ''
  try {
    profiles.value = await getMedicationProfiles(request.signal)
    if (!selectedProfile.value) {
      const requestedId = typeof route.query.profileId === 'string' ? Number(route.query.profileId) : null
      selectedProfileId.value = profiles.value.find(({ profileId }) => profileId === requestedId)?.profileId
        ?? profiles.value[0]?.profileId ?? null
    }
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

function toggleMedication(medicationId: number) {
  if (expandedMedicationIds.value.has(medicationId)) expandedMedicationIds.value.delete(medicationId)
  else expandedMedicationIds.value.add(medicationId)
}

async function removeMedication(medicine: UserMedicationSummary) {
  const profileId = selectedProfileId.value
  if (deletingId.value !== null || profileId === null) return
  const name = medicine.drugName || medicine.enteredName || '이 복용약'
  if (!window.confirm(`“${name}”을(를) 삭제할까요?`)) return

  deletingId.value = medicine.medicationId
  deletionError.value = ''
  try {
    await deleteMedication(medicine.medicationId, request.signal)
    if (request.signal.aborted || selectedProfileId.value !== profileId) return
    profileMedications.value = profileMedications.value.filter(({ medicationId }) => medicationId !== medicine.medicationId)
    expandedMedicationIds.value.delete(medicine.medicationId)
    medicationRetry.value++
  } catch (error) {
    if (!request.signal.aborted && selectedProfileId.value === profileId) {
      deletionError.value = error instanceof Error ? error.message : '복용약을 삭제하지 못했어요.'
    }
  } finally {
    deletingId.value = null
  }
}

watch([selectedProfileId, medicationRetry], async ([profileId], [previousProfileId], onCleanup) => {
  if (profileId !== previousProfileId) {
    profileMedications.value = []
    deletionError.value = ''
    expandedMedicationIds.value.clear()
  }
  medicationError.value = ''
  medicationLoading.value = profileId !== null
  if (profileId === null) return

  const controller = new AbortController()
  onCleanup(() => controller.abort())
  try {
    const result = await getProfileMedications(profileId, controller.signal)
    if (!controller.signal.aborted) profileMedications.value = result
  } catch (error) {
    if (!controller.signal.aborted) medicationError.value = error instanceof Error ? error.message : '복용약을 불러오지 못했어요.'
  } finally {
    if (!controller.signal.aborted) medicationLoading.value = false
  }
})

onMounted(() => {
  document.addEventListener('visibilitychange', refreshDose)
  void loadProfiles()
})
onUnmounted(() => {
  document.removeEventListener('visibilitychange', refreshDose)
  request.abort()
})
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
    <section class="medication-section">
      <div class="section-heading"><h2 class="section-title">등록한 복용약</h2><RouterLink :to="{ name: 'reminders' }">기기 알림 설정</RouterLink></div>
      <p v-if="deletionError" class="family-error" role="alert">{{ deletionError }}</p>
      <p v-if="medicationLoading" role="status">복용약을 불러오는 중이에요.</p>
      <div v-if="medicationError" class="profile-list-error">
        <p role="alert">{{ medicationError }}</p>
        <button class="btn btn--secondary" type="button" @click="medicationRetry++">다시 불러오기</button>
      </div>
      <p v-if="selectedProfile && !profileMedications.length && !medicationLoading && !medicationError">등록한 복용약이 없어요.</p>
      <div v-if="profileMedications.length" class="medication-grid">
        <article
          v-for="medicine in profileMedications"
          :key="medicine.medicationId"
          class="medication-card panel"
          :class="{ 'medication-card--ended': hasMedicationEnded(medicine.endedOn) }"
        >
          <div class="medication-card-row">
            <button
              class="medication-summary"
              type="button"
              :aria-expanded="expandedMedicationIds.has(medicine.medicationId)"
              :aria-controls="`medication-details-${medicine.medicationId}`"
              @click="toggleMedication(medicine.medicationId)"
            >
              <MedicationImage
                :key="medicine.imageUrl ?? undefined"
                :image-url="medicine.imageUrl ?? null"
                :name="medicine.drugName || medicine.enteredName || '복용약'"
              />
              <span class="medication-summary-text">
                <strong>{{ medicine.drugName || medicine.enteredName }}</strong>
                <span v-if="hasMedicationEnded(medicine.endedOn)" class="medication-ended-badge">복용 종료</span>
                <span v-else>{{ medicine.endedOn === null ? '장기 복용' : `복용 종료 예정일 ${medicine.endedOn}` }}</span>
              </span>
              <span class="medication-chevron" aria-hidden="true"></span>
            </button>
            <button class="btn btn--secondary medication-delete" type="button" :disabled="deletingId !== null || medicationLoading" @click="removeMedication(medicine)">
              {{ deletingId === medicine.medicationId ? '삭제 중…' : '삭제' }}
            </button>
          </div>
          <div v-show="expandedMedicationIds.has(medicine.medicationId)" :id="`medication-details-${medicine.medicationId}`" class="medication-details">
            <dl>
              <div><dt>복약 대상</dt><dd>{{ selectedName }}</dd></div>
              <div><dt>등록 방식</dt><dd>{{ medicine.drugId == null ? '직접 입력' : '공식 품목' }}</dd></div>
              <div><dt>복용 시작일</dt><dd>{{ medicine.startedOn }}</dd></div>
              <div><dt>{{ hasMedicationEnded(medicine.endedOn) ? '복용 종료일' : '복용 종료 예정일' }}</dt><dd>{{ medicine.endedOn ?? '장기 복용' }}</dd></div>
              <div><dt>처방 일수</dt><dd>{{ medicine.prescribedDays == null ? '미입력' : `${medicine.prescribedDays}일` }}</dd></div>
              <div><dt>보유 약 유통기한</dt><dd>{{ medicine.expiresOn ?? '미입력' }}</dd></div>
            </dl>
            <div class="medication-actions">
              <RouterLink class="btn btn--secondary" :to="{ name: 'medication-edit', params: { id: medicine.medicationId } }">수정</RouterLink>
              <RouterLink class="btn btn--secondary" :to="{ name: 'medication-detail', params: { id: medicine.medicationId } }">알림 관리</RouterLink>
            </div>
          </div>
        </article>
      </div>
    </section>
    <section class="today-card">
      <div aria-live="polite">
        <p class="eyebrow">다가오는 복약 일정</p>
        <h2>{{ selectedName ? `${selectedName}님의 다음 알림` : '다음 알림' }}</h2>
        <p v-if="doseLoading || loading">복약 일정을 불러오는 중이에요.</p>
        <p v-else-if="nextDose && doseDate">
          {{ nextDose.medicationName }} · {{ doseDate.label }} <time :datetime="nextDose.scheduledAt">{{ doseTime.format(new Date(nextDose.scheduledAt)) }}</time>
        </p>
        <p v-else-if="!doseError && !listError">예정된 복약 일정이 없어요</p>
        <p v-if="doseError" role="alert">{{ doseError }}</p>
      </div>
      <button v-if="doseError && !nextDose" class="btn btn--accent" type="button" @click="doseRetry++">다시 불러오기</button>
      <button v-else class="btn btn--accent" type="button" :disabled="!doseDate?.today || doseSaving || loading" @click="takeDose">
        {{ doseSaving ? '기록 중…' : '복용했어요' }}
      </button>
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
.today-card { display:flex; align-items:center; justify-content:space-between; gap:24px; padding:28px; border-radius:18px; background:var(--brand); color:white; }.today-card > div { min-width: 0; }.today-card .btn { flex-shrink: 0; }.today-card h2 { margin-bottom:8px; }.today-card p { margin:0; color:#dccfbe; }
.btn--accent:hover { background:#f6d788; color:#30221c; }.btn--accent:disabled { background:var(--disabled); color:var(--muted); }
.today-card { margin-top:40px; }
.medication-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); align-items:start; gap:12px; }
.medication-card { padding:12px; }
.medication-card--ended { background:#f2f0eb; border-color:#d6d0c6; }
.medication-card--ended .medication-summary:hover { background:#eae6de; }
.medication-card--ended .medication-image { filter:grayscale(1); }
.medication-card-row { display:flex; align-items:center; gap:12px; }
.medication-summary { display:grid; grid-template-columns:auto minmax(0,1fr) auto; align-items:center; gap:12px; flex:1; min-width:0; padding:4px; border:0; border-radius:8px; background:transparent; text-align:left; }
.medication-summary:hover { background:var(--tinted); }
.medication-summary-text { display:grid; gap:2px; overflow-wrap:anywhere; }
.medication-summary-text strong { font-size:16px; }
.medication-summary-text > span { color:var(--muted); font-size:13px; }
.medication-summary-text .medication-ended-badge { justify-self:start; padding:2px 8px; border-radius:999px; background:#e6e1d8; color:#50483f; font-size:12px; font-weight:700; }
.medication-chevron { width:8px; height:8px; margin:0 6px; border-right:1.5px solid currentColor; border-bottom:1.5px solid currentColor; transform:translateY(-2px) rotate(45deg); }
.medication-summary[aria-expanded='true'] .medication-chevron { transform:translateY(2px) rotate(225deg); }
.medication-delete { min-height:40px; padding:0 12px; white-space:nowrap; }
.medication-details { margin:10px 4px 4px; padding-top:12px; border-top:1px solid var(--border); }
.medication-actions { display:flex; flex-wrap:wrap; gap:8px; }
.medication-details dl { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px; margin:0 0 12px; }
.medication-details dt { color:var(--muted); font-size:13px; }
.medication-details dd { margin:2px 0 0; font-size:14px; overflow-wrap:anywhere; }
.license-note { margin-top:24px; border-left:4px solid var(--accent); }.license-note p { margin:5px 0 0; color:var(--muted); }
.modal-backdrop { position:fixed; z-index:80; inset:0; display:grid; place-items:center; padding:20px; background:rgb(48 34 28 / 55%); }.reminder-modal { width:min(480px,100%); padding:28px; border-radius:22px; background:var(--raised); box-shadow:var(--shadow); }.reminder-modal h2 { margin-bottom:24px; }.reminder-modal .field { margin-top:14px; }.close { float:right; border:0; background:transparent; font-weight:700; }.weekdays { display:grid; grid-template-columns:repeat(7,1fr); gap:6px; margin:18px 0; }.weekdays button { aspect-ratio:1; border:1px solid var(--border); border-radius:8px; background:var(--tinted); }
@media (max-width:720px) { .title-row { align-items:start; flex-direction:column; }.medication-grid { grid-template-columns:1fr; }.today-card { align-items:stretch; flex-direction:column; } }
</style>
