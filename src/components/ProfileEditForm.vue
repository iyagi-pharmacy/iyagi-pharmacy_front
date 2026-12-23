<script setup lang="ts">
import { computed, onMounted, reactive, ref, toRef } from 'vue'
import FilePicker from './FilePicker.vue'
import { getNicknameAvailability } from '../lib/nicknameAvailability'
import { useRegionSelection } from '../lib/useRegionSelection'
import { AuthApiError, useAuthStore, type AuthUser } from '../stores/auth'

const props = defineProps<{ user: AuthUser; photoUrl: string | null }>()
const emit = defineEmits<{ close: [] }>()
const auth = useAuthStore()
const form = reactive({
  nickname: props.user.nickname,
  phoneNumber: props.user.phoneNumber ?? '',
  regionCode: props.user.regionCode,
})
const nickname = computed(() => form.nickname.trim())
const nicknameValid = computed(() => Boolean(nickname.value) && !/\s/.test(nickname.value))
const nicknameChanged = computed(() => nickname.value !== props.user.nickname.trim())
const checkedNickname = ref('')
const checkingNickname = ref(false)
let nicknameRevision = 0
const photo = ref<File | null>(null)
const photoPicker = ref<InstanceType<typeof FilePicker> | null>(null)
const saving = ref(false)
const errors = reactive({ nickname: '', phoneNumber: '', region: '', photo: '', general: '' })
const {
  provinces, districts, selectedProvinceCode, isLoadingProvinces, isLoadingDistricts,
  provinceError, districtError, loadProvinces, loadDistricts, onProvinceChange,
} = useRegionSelection(toRef(form, 'regionCode'))
const regionValid = computed(() =>
  /^\d{5}$/.test(form.regionCode) && districts.value.some(({ code }) => code === form.regionCode),
)

onMounted(() => {
  void loadProvinces()
  void loadDistricts()
})

function selectPhoto(file: File | null) {
  if (file && !['image/jpeg', 'image/png'].includes(file.type)) {
    errors.photo = '프로필 사진은 JPEG 또는 PNG 파일만 선택할 수 있어요.'
    photoPicker.value?.restore(photo.value)
    return
  }
  errors.photo = ''
  photo.value = file
}

function onNicknameInput() {
  nicknameRevision += 1
  checkedNickname.value = ''
  errors.nickname = ''
}

async function checkNickname() {
  if (checkingNickname.value || saving.value || !nicknameValid.value || !nicknameChanged.value) return
  const candidate = nickname.value
  const revision = nicknameRevision
  checkingNickname.value = true
  checkedNickname.value = ''
  errors.nickname = ''
  try {
    const result = await getNicknameAvailability(candidate)
    if (revision !== nicknameRevision) return
    if (!result.success) errors.nickname = result.message || '닉네임 중복 확인에 실패했어요.'
    else if (result.available) checkedNickname.value = candidate
    else errors.nickname = '이미 사용 중인 닉네임이에요.'
  } catch {
    if (revision === nicknameRevision) errors.nickname = '닉네임 중복 확인 서버에 연결할 수 없어요.'
  } finally {
    checkingNickname.value = false
  }
}

async function save() {
  if (saving.value) return
  const phoneNumber = form.phoneNumber.trim()
  if (!nicknameValid.value) errors.nickname = '공백 없이 닉네임을 입력해 주세요.'
  else if (nicknameChanged.value && checkedNickname.value !== nickname.value) {
    errors.nickname ||= '닉네임 중복 확인을 완료해 주세요.'
  } else errors.nickname = ''
  errors.phoneNumber = /^(?:010(?:\d{8}|-\d{4}-\d{4})|01[16789](?:\d{7,8}|-\d{3,4}-\d{4}))$/.test(phoneNumber)
    ? '' : '휴대전화 번호 형식을 확인해 주세요.'
  errors.region = regionValid.value ? '' : '거주 지역의 시·군·구를 선택해 주세요.'
  errors.photo = ''
  errors.general = ''
  if (errors.nickname || errors.phoneNumber || errors.region) return

  saving.value = true
  try {
    await auth.updateProfile({ nickname: nickname.value, phoneNumber: phoneNumber.replace(/\D/g, ''), regionCode: form.regionCode }, photo.value)
    emit('close')
  } catch (error) {
    const code = error instanceof AuthApiError ? error.code : undefined
    if (code === 'AUTH_004') {
      checkedNickname.value = ''
      errors.nickname = '이미 사용 중인 닉네임이에요.'
    } else if (code === 'AUTH_011') errors.region = '거주 지역을 다시 선택해 주세요.'
    else if (code === 'AUTH_003' || code === 'COMMON_004') {
      errors.photo = '프로필 사진의 파일 형식과 용량을 확인해 주세요.'
    } else {
      errors.general = error instanceof AuthApiError ? error.message : '프로필을 저장하지 못했어요. 다시 시도해 주세요.'
    }
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <form class="panel profile-edit" aria-labelledby="profile-edit-title" novalidate @submit.prevent="save">
    <h2 id="profile-edit-title">프로필 수정</h2>
    <fieldset :disabled="saving">
      <div class="field">
        <label for="profile-nickname">닉네임</label>
        <div class="nickname-action">
          <input id="profile-nickname" v-model="form.nickname" class="input" required :aria-invalid="!!errors.nickname" aria-describedby="profile-nickname-status" @input="onNicknameInput" />
          <button class="btn btn--secondary" type="button" :disabled="!nicknameValid || !nicknameChanged || checkingNickname || checkedNickname === nickname" @click="checkNickname">
            {{ checkingNickname ? '확인 중…' : '중복 확인' }}
          </button>
        </div>
        <div id="profile-nickname-status" class="field-status" aria-live="polite">
          <p v-if="errors.nickname" id="profile-nickname-error" class="error" role="alert">{{ errors.nickname }}</p>
          <p v-else-if="checkedNickname === nickname && nicknameChanged" class="nickname-success">사용 가능한 닉네임이에요.</p>
        </div>
      </div>
      <div class="field">
        <label for="profile-phone">휴대전화 번호</label>
        <input id="profile-phone" v-model="form.phoneNumber" class="input" type="tel" autocomplete="tel" required :aria-invalid="!!errors.phoneNumber" aria-describedby="profile-phone-error" @input="errors.phoneNumber = ''" />
        <div id="profile-phone-error" class="field-status">
          <p v-if="errors.phoneNumber" class="error" role="alert">{{ errors.phoneNumber }}</p>
        </div>
      </div>
      <div class="field">
        <label for="profile-province">거주 지역 시·도</label>
        <div class="region-select">
          <select id="profile-province" v-model="selectedProvinceCode" class="input" autocomplete="address-level1" :disabled="isLoadingProvinces || !provinces.length" @change="errors.region = ''; onProvinceChange()">
            <option value="" disabled>{{ isLoadingProvinces ? '시·도 불러오는 중…' : '시·도를 선택하세요' }}</option>
            <option v-for="province in provinces" :key="province.code" :value="province.code">{{ province.name }}</option>
          </select>
        </div>
        <p v-if="provinceError" class="error" role="alert">{{ provinceError }} <button type="button" @click="loadProvinces">다시 불러오기</button></p>
      </div>
      <div class="field">
        <label for="profile-district">거주 지역 시·군·구</label>
        <div class="region-select">
          <select id="profile-district" v-model="form.regionCode" class="input" autocomplete="address-level2" :disabled="isLoadingDistricts || !districts.length" :aria-invalid="!!errors.region" aria-describedby="profile-region-error" @change="errors.region = ''">
            <option value="" disabled>{{ isLoadingDistricts ? '시·군·구 불러오는 중…' : '시·군·구를 선택하세요' }}</option>
            <option v-for="district in districts" :key="district.code" :value="district.code">{{ district.name }}</option>
          </select>
        </div>
        <p v-if="districtError" class="error" role="alert">{{ districtError }} <button type="button" @click="loadDistricts">다시 불러오기</button></p>
        <div id="profile-region-error" class="field-status">
          <p v-if="errors.region" class="error" role="alert">{{ errors.region }}</p>
        </div>
      </div>
      <div class="field photo-field">
        <label for="profile-image">프로필 사진</label>
        <img v-if="photoUrl" class="current-photo" :src="photoUrl" alt="현재 프로필 사진" />
        <FilePicker id="profile-image" ref="photoPicker" accept="image/jpeg,image/png" hint="JPEG 또는 PNG 파일 한 장" @change="selectPhoto" />
        <p v-if="errors.photo" class="error" role="alert">{{ errors.photo }}</p>
      </div>
      <p v-if="errors.general" class="error form-actions" role="alert">{{ errors.general }}</p>
      <div class="form-actions">
        <button class="btn btn--secondary" type="button" @click="emit('close')">취소</button>
        <button class="btn" type="submit">{{ saving ? '저장 중…' : '변경 저장' }}</button>
      </div>
    </fieldset>
  </form>
</template>

<style scoped>
.profile-edit { margin-top: 16px; }
.profile-edit h2 { margin: 0 0 16px; }
.profile-edit fieldset { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; align-items: start; border: 0; margin: 0; padding: 0; min-width: 0; }
.nickname-action { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px; }
.nickname-action .btn { min-inline-size: 7rem; white-space: nowrap; }
.field-status { min-block-size: 1.5em; font-size: 13px; line-height: 1.5; }
.nickname-action .btn:disabled { opacity: 0.55; cursor: not-allowed; pointer-events: none; }
.nickname-success { margin: 0; color: var(--success-text); font-size: 13px; }
.region-select { position: relative; }
.region-select select { appearance: none; width: 100%; padding-inline-end: 42px; }
.region-select::after {
  position: absolute;
  inset-inline-end: 19px;
  top: 50%;
  width: 8px;
  height: 8px;
  border-right: 1.5px solid currentColor;
  border-bottom: 1.5px solid currentColor;
  transform: translateY(-70%) rotate(45deg);
  pointer-events: none;
  content: '';
}
.photo-field, .form-actions { grid-column: 1 / -1; }
.current-photo { width: 56px; height: 56px; border-radius: 50%; object-fit: cover; }
.form-actions { display: flex; justify-content: flex-end; gap: 8px; }
.error { margin: 0; color: var(--error-text); font-size: 13px; }
@media (max-width: 680px) { .profile-edit fieldset { grid-template-columns: 1fr; } }
</style>
