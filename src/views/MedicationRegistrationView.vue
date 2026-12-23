<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import FilePicker from '../components/FilePicker.vue'
import MedicationImage from '../components/MedicationImage.vue'
import { getMedication, getMedicationProfiles, MedicationApiError, registerMedication, searchMedicationDrugs, updateMedication, type DrugSearchItem } from '../lib/medicationProfiles'
import { useAuthStore } from '../stores/auth'
import type { MedicationProfileSummary } from '../types/contracts'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const editId = typeof route.params?.id === 'string' ? Number(route.params.id) : null
const editing = editId !== null
const existingImage = ref<string | null>(null)
const removeExistingImage = ref(false)
const request = new AbortController()
const profiles = ref<MedicationProfileSummary[]>([])
const profileError = ref('')
const loadingProfiles = ref(false)
const form = reactive({
  profileId: null as number | null,
  mode: 'official' as 'official' | 'manual',
  enteredName: '',
  startedOn: '',
  period: 'long' as 'long' | 'fixed',
  endedOn: '',
  prescribedDays: '' as number | '',
  expiresOn: '',
})
const profileName = computed(() => {
  const profile = profiles.value.find(({ profileId }) => profileId === form.profileId)
  return profile?.relationship === 'SELF' ? auth.user?.nickname || profile.name : profile?.name
})
const query = ref('')
const pickedDrug = ref<DrugSearchItem | null>(null)
const searchResults = ref<DrugSearchItem[]>([])
const searchPage = ref(0)
const hasMore = ref(false)
const searched = ref(false)
const searching = ref(false)
const searchError = ref('')
let searchRequest: AbortController | undefined
const saving = ref(false)
const saveError = ref('')
const imagePicker = ref<InstanceType<typeof FilePicker> | null>(null)
const image = ref<File | null>(null)
const imagePreview = ref('')
const imageError = ref('')
const MAX_IMAGE_SIZE = 5 * 1024 * 1024

function setImage(file: File | null) {
  imageError.value = ''
  if (file && !['image/jpeg', 'image/png'].includes(file.type)) {
    imageError.value = 'JPG 또는 PNG 사진을 선택해 주세요.'
  } else if (file && file.size > MAX_IMAGE_SIZE) {
    imageError.value = '사진은 최대 5MB까지 첨부할 수 있어요.'
  }
  if (imageError.value) {
    imagePicker.value?.restore(image.value)
    return
  }
  if (imagePreview.value) URL.revokeObjectURL(imagePreview.value)
  image.value = file
  if (file) removeExistingImage.value = false
  imagePreview.value = file ? URL.createObjectURL(file) : ''
}

async function loadProfiles() {
  loadingProfiles.value = true
  profileError.value = ''
  try {
    if (editId !== null) {
      const [medication, availableProfiles] = await Promise.all([
        getMedication(editId, request.signal), getMedicationProfiles(request.signal),
      ])
      profiles.value = availableProfiles
      form.profileId = medication.profileId
      form.mode = medication.drugId === null ? 'manual' : 'official'
      form.enteredName = medication.enteredName ?? ''
      form.startedOn = medication.startedOn
      form.period = medication.endedOn === null ? 'long' : 'fixed'
      form.endedOn = medication.endedOn ?? ''
      form.prescribedDays = medication.prescribedDays ?? ''
      form.expiresOn = medication.expiresOn ?? ''
      existingImage.value = medication.imageUrl
      pickedDrug.value = medication.drugId === null ? null : {
        productId: medication.drugId, name: medication.drugName ?? '', manufacturer: null, strength: null,
      }
    } else {
      profiles.value = await getMedicationProfiles(request.signal)
      const requestedId = typeof route.query.profileId === 'string' ? Number(route.query.profileId) : null
      form.profileId = profiles.value.find(({ profileId }) => profileId === requestedId)?.profileId
        ?? profiles.value[0]?.profileId ?? null
    }
  } catch (error) {
    if (!request.signal.aborted) profileError.value = error instanceof Error ? error.message : '복약 대상을 불러오지 못했어요.'
  } finally {
    loadingProfiles.value = false
  }
}

function resetSearch() {
  searchRequest?.abort()
  searching.value = false
  searched.value = false
  searchResults.value = []
  pickedDrug.value = null
  hasMore.value = false
  searchError.value = ''
}

async function search(page = 0) {
  const term = query.value.trim()
  if (!term) return
  if (page === 0) resetSearch()
  const controller = new AbortController()
  searchRequest = controller
  searching.value = true
  searchError.value = ''
  try {
    const result = await searchMedicationDrugs(term, page, controller.signal)
    if (controller.signal.aborted) return
    searchResults.value = page === 0 ? result.items : [...searchResults.value, ...result.items]
    searchPage.value = page
    hasMore.value = result.hasNext
    searched.value = true
  } catch (error) {
    if (!controller.signal.aborted) searchError.value = error instanceof Error ? error.message : '공식 품목을 검색하지 못했어요.'
  } finally {
    if (searchRequest === controller) searching.value = false
  }
}

async function save() {
  if (saving.value) return
  const profileId = form.profileId
  const enteredName = form.enteredName.trim()
  const drugId = pickedDrug.value?.productId
  if (profileId === null || !profiles.value.some((profile) => profile.profileId === profileId)) {
    saveError.value = '복약 대상을 선택해 주세요.'
    return
  }
  if (form.mode === 'official' ? !drugId : !enteredName || enteredName.length > 255) {
    saveError.value = form.mode === 'official' ? '검색 결과에서 공식 품목을 선택해 주세요.' : '약 이름을 255자 이내로 입력해 주세요.'
    return
  }
  if (!form.startedOn || (form.period === 'fixed' && (!form.endedOn || form.endedOn < form.startedOn))) {
    saveError.value = '복용 시작일을 입력하고, 종료 예정일은 시작일과 같거나 이후로 지정해 주세요.'
    return
  }
  const days = form.prescribedDays
  if (days !== '' && (!Number.isInteger(days) || days < 1 || days > 65535)) {
    saveError.value = '처방 일수는 1일부터 65535일 사이의 정수를 입력해 주세요.'
    return
  }

  saving.value = true
  saveError.value = ''
  imageError.value = ''
  try {
    const medication = {
      ...(form.mode === 'official' && drugId ? { drugId } : { enteredName }),
      startedOn: form.startedOn,
      endedOn: form.period === 'fixed' ? form.endedOn : null,
    }
    if (editId !== null) {
      await updateMedication(editId, {
        ...medication,
        prescribedDays: days === '' ? null : days,
        expiresOn: form.expiresOn || null,
        ...(removeExistingImage.value ? { removeImage: true as const } : {}),
      }, request.signal, image.value)
    } else {
      await registerMedication(profileId, {
        ...medication,
        ...(days !== '' ? { prescribedDays: days } : {}),
        ...(form.expiresOn ? { expiresOn: form.expiresOn } : {}),
      }, request.signal, image.value)
    }
    if (!request.signal.aborted) await router.push({ name: 'medications', query: { profileId } })
  } catch (error) {
    if (request.signal.aborted) return
    if (error instanceof MedicationApiError && ['INVALID_MEDICATION_IMAGE', 'COMMON_004'].includes(error.code ?? '')) {
      imageError.value = error.code === 'COMMON_004'
        ? '사진은 최대 5MB까지 첨부할 수 있어요.'
        : 'JPG 또는 PNG 사진 한 장인지 확인해 주세요.'
    } else {
      saveError.value = error instanceof Error ? error.message : '복용약을 저장하지 못했어요.'
    }
  } finally {
    saving.value = false
  }
}

onMounted(loadProfiles)
onUnmounted(() => {
  request.abort()
  searchRequest?.abort()
  if (imagePreview.value) URL.revokeObjectURL(imagePreview.value)
})
</script>

<template>
  <main class="page page--narrow registration-page">
    <h1 class="page-title">{{ editing ? '복용약 수정' : '복용약 등록' }}</h1>
    <p v-if="editing && loadingProfiles" role="status">복용약을 불러오는 중이에요.</p>
    <div v-else-if="editing && profileError" class="panel">
      <p role="alert">{{ profileError }}</p>
      <button class="btn btn--secondary" type="button" @click="loadProfiles">다시 불러오기</button>
    </div>
    <form v-if="!editing || (form.profileId !== null && !profileError)" class="panel med-form" @submit.prevent="save">
      <fieldset :disabled="saving">
        <div class="field">
          <p v-if="editing" class="edit-target">복약 대상 <strong>{{ profileName }}</strong></p>
          <label v-else for="med-profile">복약 대상</label>
          <select v-if="!editing" id="med-profile" v-model="form.profileId" class="select" :disabled="loadingProfiles || !profiles.length" required>
            <option :value="null" disabled>{{ loadingProfiles ? '불러오는 중…' : '복약 대상을 선택하세요' }}</option>
            <option v-for="profile in profiles" :key="profile.profileId" :value="profile.profileId">
              {{ profile.relationship === 'SELF' ? auth.user?.nickname || profile.name : profile.name }}
            </option>
          </select>
          <p v-if="profileError" class="error" role="alert">{{ profileError }} <button type="button" @click="loadProfiles">다시 불러오기</button></p>
        </div>
        <fieldset class="choice">
          <legend>약 입력 방법</legend>
          <label><input v-model="form.mode" type="radio" value="official" /> 공식 품목 검색</label>
          <label><input v-model="form.mode" type="radio" value="manual" /> 직접 입력</label>
        </fieldset>
        <div v-if="form.mode === 'official'" class="field">
          <label for="drug-query">공식 품목 검색</label>
          <div class="search-control">
            <input id="drug-query" v-model="query" class="input" type="search" @input="resetSearch" @keydown.enter.prevent="search()" />
            <button class="btn btn--secondary" type="button" :disabled="!query.trim() || searching" @click="search()">검색</button>
          </div>
          <p v-if="pickedDrug" class="helper">선택한 품목 · {{ pickedDrug.name }}</p>
          <p v-if="searching" role="status">검색 중이에요.</p>
          <p v-if="searchError" class="error" role="alert">{{ searchError }}</p>
          <p v-if="searched && !searchResults.length">검색 결과가 없어요.</p>
          <ul v-if="searchResults.length" class="drug-results">
            <li v-for="drug in searchResults" :key="drug.productId">
              <label>
                <input v-model="pickedDrug" type="radio" name="official-drug" :value="drug" />
                {{ drug.name }} <small v-if="drug.manufacturer || drug.strength">{{ [drug.manufacturer, drug.strength].filter(Boolean).join(' · ') }}</small>
              </label>
            </li>
          </ul>
          <button v-if="hasMore" class="btn btn--secondary" type="button" :disabled="searching" @click="search(searchPage + 1)">검색 결과 더 보기</button>
        </div>
        <div v-else class="field">
          <label for="med-name">약 이름</label>
          <input id="med-name" v-model="form.enteredName" class="input" maxlength="255" required />
        </div>
        <fieldset class="choice">
          <legend>복용 기간</legend>
          <label><input v-model="form.period" type="radio" value="long" /> 장기 복용</label>
          <label><input v-model="form.period" type="radio" value="fixed" /> 종료일 지정</label>
        </fieldset>
        <div class="grid-2 date-fields">
          <div class="field">
            <label for="med-start">복용 시작일</label>
            <input id="med-start" v-model="form.startedOn" class="input" type="date" required />
          </div>
          <div v-if="form.period === 'fixed'" class="field">
            <label for="med-end">복용 종료 예정일</label>
            <input id="med-end" v-model="form.endedOn" class="input" type="date" :min="form.startedOn || undefined" required />
          </div>
        </div>
        <div class="grid-2">
          <div class="field">
            <label for="med-days">처방 일수 (선택)</label>
            <input id="med-days" v-model.number="form.prescribedDays" class="input" type="number" min="1" max="65535" />
          </div>
          <div class="field">
            <label for="med-expiry">보유 약 유통기한 (선택)</label>
            <input id="med-expiry" v-model="form.expiresOn" class="input" type="date" />
          </div>
        </div>
        <div class="field">
          <label for="med-image">약 사진 (선택)</label>
          <img v-if="imagePreview" class="image-preview" :src="imagePreview" alt="선택한 약 사진 미리보기" />
          <div v-else-if="editing && existingImage" class="current-image">
            <MedicationImage v-if="!removeExistingImage" :image-url="existingImage" name="현재 복용약" />
            <button class="btn btn--secondary" type="button" @click="removeExistingImage = !removeExistingImage; imageError = ''">
              {{ removeExistingImage ? '사진 삭제 취소' : '기존 사진 삭제' }}
            </button>
          </div>
          <FilePicker id="med-image" ref="imagePicker" accept="image/jpeg,image/png" hint="JPG 또는 PNG 사진 한 장 · 최대 5MB" @change="setImage" />
          <p v-if="imageError" class="error" role="alert">{{ imageError }}</p>
        </div>
        <p v-if="saveError" class="error" role="alert">{{ saveError }}</p>
        <div class="actions">
          <button class="btn btn--secondary" type="button" @click="router.back()">취소</button>
          <button class="btn" type="submit" :disabled="loadingProfiles || !profiles.length">{{ saving ? '저장 중…' : editing ? '변경 저장' : '복용약 등록' }}</button>
        </div>
      </fieldset>
    </form>
  </main>
</template>

<style scoped>
.registration-page { max-width: 760px; }
.med-form { margin-top: 24px; }
.med-form .grid-2 { gap: 12px; }
.med-form fieldset { display: grid; gap: 18px; min-width: 0; margin: 0; padding: 0; border: 0; }
.med-form .choice { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.choice legend { margin-bottom: 8px; padding: 0; font-size: 14px; font-weight: 700; }
.choice label {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 48px;
  padding: 8px 12px;
  border: 1px solid var(--border);
  border-radius: 8px;
  font-size: 14px;
  cursor: pointer;
}
.choice label:has(input:checked) { border-color: var(--brand); background: var(--tinted); font-weight: 700; }
.med-form input[type='radio'] { flex: none; margin: 0; accent-color: var(--brand); }
.search-control { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px; }
.drug-results { display: grid; gap: 8px; margin: 0; padding: 0; list-style: none; }
.drug-results label { display: block; padding: 10px; border: 1px solid var(--border); border-radius: 8px; }
.drug-results small { color: var(--muted); }
.edit-target { margin: 0; }
.edit-target strong { margin-inline-start: 8px; }
.current-image { display: flex; align-items: center; gap: 10px; }
.image-preview { display: block; width: 96px; height: 96px; border-radius: 10px; object-fit: cover; }
.error { margin: 0; color: var(--error-text); }
.actions { display: flex; justify-content: flex-end; gap: 8px; padding-top: 16px; border-top: 1px solid var(--border); }
@media (max-width: 360px) {
  .med-form .choice { grid-template-columns: 1fr; }
}
</style>
