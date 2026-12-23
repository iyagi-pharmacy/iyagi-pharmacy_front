<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import MedicationReminders from '../components/MedicationReminders.vue'
import MedicationImage from '../components/MedicationImage.vue'
import { getMedication, getMedicationProfiles } from '../lib/medicationProfiles'
import { hasMedicationEnded } from '../lib/medicationDates'
import { useAuthStore } from '../stores/auth'
import type { UserMedicationSummary } from '../types/contracts'

const route = useRoute()
const auth = useAuthStore()
const medication = ref<UserMedicationSummary | null>(null)
const profileName = ref('')
const loading = ref(false)
const error = ref('')
const retry = ref(0)
const name = computed(() => medication.value?.drugName || medication.value?.enteredName || '복용약')

watch([() => route.params.id, retry], async ([id], _previous, onCleanup) => {
  const request = new AbortController()
  onCleanup(() => request.abort())
  loading.value = true
  medication.value = null
  profileName.value = ''
  error.value = ''
  try {
    const [detail, profiles] = await Promise.all([
      getMedication(Number(id), request.signal),
      getMedicationProfiles(request.signal),
    ])
    if (request.signal.aborted) return
    medication.value = detail
    const profile = profiles.find(({ profileId }) => profileId === detail.profileId)
    profileName.value = profile?.relationship === 'SELF' ? auth.user?.nickname || profile.name : profile?.name ?? ''
  } catch (cause) {
    if (!request.signal.aborted) error.value = cause instanceof Error ? cause.message : '복용약을 불러오지 못했어요.'
  } finally {
    if (!request.signal.aborted) loading.value = false
  }
}, { immediate: true })
</script>

<template>
  <main class="page page--narrow">
    <RouterLink :to="{ name: 'medications', query: medication ? { profileId: medication.profileId } : {} }">← 복용약 목록</RouterLink>
    <p v-if="loading" role="status">복용약을 불러오는 중이에요.</p>
    <section v-else-if="error" class="panel details">
      <p role="alert">{{ error }}</p>
      <button class="btn btn--secondary" type="button" @click="retry++">다시 불러오기</button>
    </section>
    <section v-else-if="medication" class="panel details">
      <header>
        <MedicationImage :key="medication.imageUrl ?? undefined" :image-url="medication.imageUrl" :name="name" />
        <h1 class="page-title">{{ name }}</h1>
      </header>
      <dl>
        <div><dt>복약 대상</dt><dd>{{ profileName }}</dd></div>
        <div><dt>등록 방식</dt><dd>{{ medication.drugId === null ? '직접 입력' : '공식 품목' }}</dd></div>
        <div><dt>복용 시작일</dt><dd>{{ medication.startedOn }}</dd></div>
        <div><dt>{{ hasMedicationEnded(medication.endedOn) ? '복용 종료일' : '복용 종료 예정일' }}</dt><dd>{{ medication.endedOn ?? '장기 복용' }}</dd></div>
        <div><dt>처방 일수</dt><dd>{{ medication.prescribedDays === null ? '미입력' : `${medication.prescribedDays}일` }}</dd></div>
        <div><dt>보유 약 유통기한</dt><dd>{{ medication.expiresOn ?? '미입력' }}</dd></div>
      </dl>
      <div class="actions">
        <RouterLink v-if="medication.drugId !== null" class="btn btn--secondary" :to="`/drugs/${medication.drugId}`">공식 품목 정보</RouterLink>
        <RouterLink class="btn" :to="{ name: 'medication-edit', params: { id: medication.medicationId } }">정보 수정</RouterLink>
      </div>
    </section>
    <MedicationReminders v-if="medication" :key="medication.medicationId" :medication-id="medication.medicationId" />
  </main>
</template>

<style scoped>
.details { margin-top: 20px; }
.details header, .actions { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.details h1 {
  flex: 1;
  min-width: 0;
  margin: 0;
  font-size: clamp(22px, 3vw, 30px);
  line-height: 1.3;
  overflow-wrap: anywhere;
}
.details dl { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; margin: 20px 0; }
.details dt { color: var(--muted); }
.details dd { margin: 3px 0 0; font-weight: 700; overflow-wrap: anywhere; }
.actions { justify-content: flex-end; }
</style>
