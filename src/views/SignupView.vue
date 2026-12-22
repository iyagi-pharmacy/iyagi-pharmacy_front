<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import BrandLogo from '../components/BrandLogo.vue'
import FilePicker from '../components/FilePicker.vue'
import { getDistricts, getProvinces, type RegionOption } from '../lib/regions'

type Gender = 'MALE' | 'FEMALE' | 'OTHER'
type ErrorResponse = { code?: string; message?: string; success?: boolean; data?: { emailVerificationToken?: string; expiresInSeconds?: number; resendAfterSeconds?: number } }

const SIGNUP_URL = '/api/auth/signup'
const LOGIN_ID_AVAILABILITY_URL = '/api/auth/login-id-availability'
const EMAIL_VERIFICATIONS_URL = '/api/auth/email-verifications'
const EMAIL_VERIFICATION_CONFIRM_URL = '/api/auth/email-verifications/confirm'
const NICKNAME_AVAILABILITY_URL = '/api/auth/nickname-availability'
const MAX_PROFILE_IMAGE_SIZE = 5 * 1024 * 1024
const CONSENT_DOCUMENT_VERSION = '1.0'
const route = useRoute()
const router = useRouter()
// 폼을 열 때 받은 시도만 제출한다. 탭 사이에서 가입 정보를 공유하지 않는다.
const socialSignup = route.name === 'social-signup'
const signupAttempt = socialSignup ? route.hash.slice(1) : ''

const loginLocation = computed(() => ({
  name: 'login',
  query: socialSignup && typeof route.query.redirect === 'string' ? { redirect: route.query.redirect } : {},
}))
const step = ref(0)
const provider = computed(() => (typeof route.query.provider === 'string' ? route.query.provider : ''))
const form = reactive({ loginId: '', password: '', passwordConfirm: '', email: '', emailVerificationToken: '', fullName: '', nickname: '', birthDate: '', gender: '' as Gender | '', phone: '', regionCode: '', terms: false, privacy: false, profile: null as File | null })
const steps = ['계정 정보', '프로필', '연락처', '약관 확인']
const error = ref('')
const isSubmitting = ref(false)
const isCheckingLoginId = ref(false)
const checkedLoginId = ref('')
const loginIdAvailable = ref(false)
const loginIdMessage = ref('')
const isSendingEmailCode = ref(false)
const isConfirmingEmailCode = ref(false)
const emailCodeSentTo = ref('')
const emailVerifiedFor = ref('')
const emailVerificationCode = ref('')
const emailVerificationMessage = ref('')
const emailAlreadyRegistered = ref(false)
const codeExpiresAt = ref(0)
const resendAvailableAt = ref(0)
const codeRemainingSeconds = ref(0)
const resendRemainingSeconds = ref(0)
let emailTimer: number | undefined
let emailRequestGeneration = 0
const isCheckingNickname = ref(false)
const nicknameChecked = ref('')
const nicknameMessage = ref('')
const nicknameAvailable = ref(false)
const profilePreviewUrl = ref('')
const profilePicker = ref<{ restore: (file: File | null) => void } | null>(null)
const provinces = ref<RegionOption[]>([])
const districts = ref<RegionOption[]>([])
const selectedProvinceCode = ref('')
const isLoadingProvinces = ref(false)
const isLoadingDistricts = ref(false)
const provinceError = ref('')
const districtError = ref('')
let districtRequestGeneration = 0

const passwordValid = computed(() => /^(?=.*[a-z])(?=.*[A-Z])(?=.*[^A-Za-z0-9\s]).{8,}$/.test(form.password))
const passwordConfirmed = computed(() => Boolean(form.passwordConfirm) && form.password === form.passwordConfirm)
const passwordConfirmMessage = computed(() => {
  if (!form.passwordConfirm) return '비밀번호를 한 번 더 입력해 주세요.'
  return passwordConfirmed.value ? '비밀번호가 일치합니다.' : '비밀번호가 일치하지 않습니다.'
})
const emailValid = computed(() => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim()))
const nameValid = computed(() => {
  const name = form.fullName.trim()
  return name.length >= 2 && /^[가-힣A-Za-z\s]+$/.test(name)
})
const koreanDateFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
})
const BIRTH_DATE_ERROR = '생년월일은 한국 날짜 기준 만 1세부터 120세까지 입력할 수 있어요.'

const isBirthDateValid = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const year = Number(value.slice(0, 4))
  const month = Number(value.slice(5, 7))
  const day = Number(value.slice(8, 10))
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
  const lastDay = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1]
  if (!lastDay || day < 1 || day > lastDay) return false

  const today = koreanDateFormat.formatToParts(new Date())
  const todayYear = Number(today.find((part) => part.type === 'year')?.value)
  const todayMonth = Number(today.find((part) => part.type === 'month')?.value)
  const todayDay = Number(today.find((part) => part.type === 'day')?.value)
  const beforeBirthday = todayMonth * 100 + todayDay < month * 100 + day
  const age = todayYear - year - Number(beforeBirthday)
  return age >= 1 && age <= 120
}
const birthDateValid = computed(() => isBirthDateValid(form.birthDate))
const phoneDigits = computed(() => form.phone.replace(/\D/g, ''))
// 010은 11자리, 구형 이동통신 식별번호는 10~11자리이며 하이픈은 자리 구분에 맞을 때만 허용한다.
const phoneValid = computed(() => /^(?:010(?:\d{8}|-\d{4}-\d{4})|01[16789](?:\d{7,8}|-\d{3,4}-\d{4}))$/.test(form.phone.trim()))
const nicknameValid = computed(() => Boolean(form.nickname.trim()) && !/\s/.test(form.nickname.trim()))
const nicknameConfirmed = computed(() => nicknameAvailable.value && nicknameChecked.value === form.nickname.trim())
const loginIdConfirmed = computed(() => loginIdAvailable.value && checkedLoginId.value === form.loginId.trim())
const emailConfirmed = computed(() => Boolean(form.emailVerificationToken) && emailVerifiedFor.value === form.email.trim())
const currentStepValid = computed(() => {
  if (step.value === 0) return Boolean((provider.value || loginIdConfirmed.value) && (provider.value || (passwordValid.value && passwordConfirmed.value)) && emailValid.value && emailConfirmed.value)
  if (step.value === 1) return nameValid.value && nicknameValid.value && Boolean(form.gender) && birthDateValid.value && nicknameConfirmed.value
  if (step.value === 2) return phoneValid.value && Boolean(form.regionCode)
  if (step.value === 3) return form.terms && form.privacy
  return false
})

// 시·도 목록은 화면 진입 시 조회하고 실패하면 사용자가 같은 단계에서 다시 요청할 수 있게 한다.
const loadProvinces = async () => {
  isLoadingProvinces.value = true
  provinceError.value = ''
  try {
    provinces.value = await getProvinces()
  } catch (requestError) {
    provinces.value = []
    provinceError.value = requestError instanceof Error ? requestError.message : '시·도 목록을 불러오지 못했어요.'
  } finally { isLoadingProvinces.value = false }
}

// 시·도가 바뀌면 이전 시·군·구 코드를 폐기하고 선택한 상위 코드의 목록만 조회한다.
const onProvinceChange = async () => {
  const requestGeneration = ++districtRequestGeneration
  const provinceCode = selectedProvinceCode.value
  form.regionCode = ''
  districts.value = []
  districtError.value = ''
  if (!provinceCode) {
    isLoadingDistricts.value = false
    return
  }
  isLoadingDistricts.value = true
  try {
    const requestedDistricts = await getDistricts(provinceCode)
    // 늦게 도착한 이전 시·도의 응답은 현재 선택의 목록을 덮어쓰지 않는다.
    if (requestGeneration !== districtRequestGeneration || selectedProvinceCode.value !== provinceCode) return
    districts.value = requestedDistricts
    if (requestedDistricts.length === 0) districtError.value = '선택한 시·도에 등록된 시·군·구가 없어요.'
  } catch (requestError) {
    if (requestGeneration !== districtRequestGeneration || selectedProvinceCode.value !== provinceCode) return
    districtError.value = requestError instanceof Error ? requestError.message : '시·군·구 목록을 불러오지 못했어요.'
  } finally {
    if (requestGeneration === districtRequestGeneration && selectedProvinceCode.value === provinceCode) isLoadingDistricts.value = false
  }
}

// 아이디가 변경되면 이전 중복 확인 결과를 무효화한다.
const onLoginIdInput = () => {
  if (form.loginId.trim() !== checkedLoginId.value) {
    loginIdAvailable.value = false
    loginIdMessage.value = ''
  }
}

const checkLoginId = async () => {
  const loginId = form.loginId.trim()
  if (!loginId) return
  isCheckingLoginId.value = true
  loginIdAvailable.value = false
  loginIdMessage.value = ''
  try {
    const response = await fetch(`${LOGIN_ID_AVAILABILITY_URL}?loginId=${encodeURIComponent(loginId)}`)
    const body = (await response.json()) as { success?: boolean; data?: { available?: boolean }; message?: string }
    if (response.ok && body.success === true) {
      checkedLoginId.value = loginId
      loginIdAvailable.value = body.data?.available === true
      loginIdMessage.value = body.message || (loginIdAvailable.value ? '사용 가능한 아이디입니다.' : '이미 사용 중인 아이디입니다.')
    } else loginIdMessage.value = body.message || '아이디 중복 확인에 실패했어요.'
  } catch { loginIdMessage.value = '아이디 중복 확인 서버에 연결할 수 없어요.' }
  finally { isCheckingLoginId.value = false }
}

// 이메일이 변경되면 이전 코드와 소유 확인 토큰을 함께 폐기한다.
const onEmailInput = () => {
  // 이메일 변경 이전에 시작한 발송·확인 응답이 새 이메일 상태를 변경하지 못하게 한다.
  emailRequestGeneration += 1
  isSendingEmailCode.value = false
  isConfirmingEmailCode.value = false
  form.emailVerificationToken = ''
  emailVerifiedFor.value = ''
  if (form.email.trim() !== emailCodeSentTo.value) {
    emailCodeSentTo.value = ''
    emailVerificationCode.value = ''
  }
  emailVerificationMessage.value = ''
  emailAlreadyRegistered.value = false
  stopEmailTimer()
}

const formatTimer = (seconds: number) => `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`

const updateEmailTimers = () => {
  const now = Date.now()
  codeRemainingSeconds.value = Math.max(0, Math.ceil((codeExpiresAt.value - now) / 1000))
  resendRemainingSeconds.value = Math.max(0, Math.ceil((resendAvailableAt.value - now) / 1000))
  if (codeRemainingSeconds.value === 0 && resendRemainingSeconds.value === 0 && emailTimer !== undefined) {
    window.clearInterval(emailTimer)
    emailTimer = undefined
  }
}

const stopEmailTimer = () => {
  if (emailTimer !== undefined) window.clearInterval(emailTimer)
  emailTimer = undefined
  codeExpiresAt.value = 0
  resendAvailableAt.value = 0
  codeRemainingSeconds.value = 0
  resendRemainingSeconds.value = 0
}

// 서버가 내려준 만료·재발송 대기 시간은 발송 성공 시에만 새 기준 시각으로 반영한다.
const startEmailTimers = (expiresInSeconds = 600, resendAfterSeconds = 60) => {
  if (emailTimer !== undefined) window.clearInterval(emailTimer)
  const now = Date.now()
  codeExpiresAt.value = now + expiresInSeconds * 1000
  resendAvailableAt.value = now + resendAfterSeconds * 1000
  updateEmailTimers()
  emailTimer = window.setInterval(updateEmailTimers, 1000)
}

const validateStep = () => {
  if (step.value === 0) {
    if (!provider.value && !passwordValid.value) return '비밀번호 입력 조건을 확인해 주세요.'
    if (!provider.value && !form.passwordConfirm) return '비밀번호 확인을 입력해 주세요.'
    if (!provider.value && !passwordConfirmed.value) return '비밀번호가 일치하지 않습니다.'
    if (!currentStepValid.value) return '계정 정보의 입력 조건을 모두 확인해 주세요.'
  }
  if (step.value === 1) {
    if (!nameValid.value) return '이름은 숫자 없이 두 글자 이상 입력해 주세요.'
    if (!nicknameConfirmed.value) return '사용할 닉네임의 중복 확인을 완료해 주세요.'
    if (!isBirthDateValid(form.birthDate)) return BIRTH_DATE_ERROR
    if (!form.gender) return '성별을 선택해 주세요.'
  }
  if (step.value === 2 && !currentStepValid.value) return '휴대전화 번호 형식과 주소를 확인해 주세요.'
  if (step.value === 3 && (!form.terms || !form.privacy)) return '필수 약관을 각각 확인해 주세요.'
  return ''
}

// 닉네임이 바뀌면 이전 중복 확인 결과를 무효화해 확인하지 않은 값이 제출되지 않게 한다.
const onNicknameInput = () => {
  if (form.nickname.trim() !== nicknameChecked.value) {
    nicknameAvailable.value = false
    nicknameMessage.value = /\s/.test(form.nickname.trim()) ? '닉네임의 글자 사이에는 공백을 사용할 수 없어요.' : ''
  }
}

// 중복 여부는 조회 결과이므로 200 응답의 data.available 값으로 판단한다.
const checkNickname = async () => {
  const nickname = form.nickname.trim()
  if (!nicknameValid.value) return
  isCheckingNickname.value = true
  nicknameAvailable.value = false
  nicknameMessage.value = ''
  try {
    const response = await fetch(`${NICKNAME_AVAILABILITY_URL}?nickname=${encodeURIComponent(nickname)}`)
    const body = (await response.json()) as { success?: boolean; data?: { available?: boolean }; message?: string }
    if (response.ok && body.success === true) {
      nicknameChecked.value = nickname
      nicknameAvailable.value = body.data?.available === true
      nicknameMessage.value = body.message || (nicknameAvailable.value ? '사용 가능한 닉네임입니다.' : '이미 사용 중인 닉네임입니다.')
    } else nicknameMessage.value = body.message || '닉네임 중복 확인에 실패했어요.'
  } catch { nicknameMessage.value = '닉네임 중복 확인 서버에 연결할 수 없어요.' }
  finally { isCheckingNickname.value = false }
}

// 사진 선택 직후 형식과 용량을 검증하고 유효한 파일만 미리보기와 요청에 유지한다.
const onProfileChange = (file: File | null) => {
  error.value = ''
  if (file && !['image/jpeg', 'image/png'].includes(file.type)) {
    error.value = '프로필 사진은 JPG 또는 PNG 파일만 선택할 수 있어요.'
    profilePicker.value?.restore(form.profile)
    return
  }
  if (file && file.size > MAX_PROFILE_IMAGE_SIZE) {
    error.value = '프로필 사진은 최대 5MB까지 업로드할 수 있어요.'
    profilePicker.value?.restore(form.profile)
    return
  }
  if (profilePreviewUrl.value) URL.revokeObjectURL(profilePreviewUrl.value)
  form.profile = file
  profilePreviewUrl.value = file ? URL.createObjectURL(file) : ''
}

const readResponse = async (response: Response): Promise<ErrorResponse> => {
  try { return (await response.json()) as ErrorResponse } catch { return {} }
}

const postJson = async (url: string, body: object) => {
  const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  return { response, body: await readResponse(response) }
}

const sendEmailVerification = async () => {
  const email = form.email.trim()
  if (!emailValid.value) return
  const requestGeneration = emailRequestGeneration
  isSendingEmailCode.value = true
  emailVerificationMessage.value = ''
  emailAlreadyRegistered.value = false
  try {
    const result = await postJson(EMAIL_VERIFICATIONS_URL, { email })
    if (requestGeneration !== emailRequestGeneration || form.email.trim() !== email) return
    if (result.response.ok && result.body.success === true) {
      emailCodeSentTo.value = email
      emailVerificationCode.value = ''
      emailVerificationMessage.value = result.body.message || '인증 코드를 이메일로 보냈어요.'
      startEmailTimers(result.body.data?.expiresInSeconds, result.body.data?.resendAfterSeconds)
    } else {
      emailAlreadyRegistered.value = result.response.status === 409 && result.body.code === 'AUTH_002'
      emailVerificationMessage.value = result.body.message || '인증 코드 발송에 실패했어요.'
    }
  } catch {
    if (requestGeneration === emailRequestGeneration && form.email.trim() === email) emailVerificationMessage.value = '이메일 인증 서버에 연결할 수 없어요.'
  } finally {
    if (requestGeneration === emailRequestGeneration && form.email.trim() === email) isSendingEmailCode.value = false
  }
}

const confirmEmailVerification = async () => {
  const email = form.email.trim()
  const code = emailVerificationCode.value.trim()
  if (!code || emailCodeSentTo.value !== email) return
  const requestGeneration = emailRequestGeneration
  isConfirmingEmailCode.value = true
  emailVerificationMessage.value = ''
  try {
    const result = await postJson(EMAIL_VERIFICATION_CONFIRM_URL, { email, code })
    if (requestGeneration !== emailRequestGeneration || form.email.trim() !== email) return
    const token = result.body.data?.emailVerificationToken
    if (result.response.ok && result.body.success === true && typeof token === 'string' && token) {
      form.emailVerificationToken = token
      emailVerifiedFor.value = email
      emailVerificationMessage.value = result.body.message || '이메일 인증을 완료했어요.'
      stopEmailTimer()
    } else emailVerificationMessage.value = result.body.message || '인증 코드를 확인해 주세요.'
  } catch {
    if (requestGeneration === emailRequestGeneration && form.email.trim() === email) emailVerificationMessage.value = '이메일 인증 확인 서버에 연결할 수 없어요.'
  } finally {
    if (requestGeneration === emailRequestGeneration && form.email.trim() === email) isConfirmingEmailCode.value = false
  }
}
const getErrorMessage = (status: number, body: ErrorResponse) => {
  if (status === 409 && body.code === 'AUTH_001') return '이미 사용 중인 아이디예요. 다른 아이디를 입력해 주세요.'
  if (status === 409 && body.code === 'AUTH_002') return '이미 사용 중인 이메일이에요. 다른 이메일을 입력해 주세요.'
  if (status === 400 && body.code === 'AUTH_003') return '프로필 사진을 확인해 주세요. JPG 또는 PNG 파일만 등록할 수 있어요.'
  if (status === 413) return '프로필 사진 용량이 너무 커요. 5MB 이하의 파일을 선택해 주세요.'
  return body.message || '회원가입에 실패했어요. 입력 내용을 확인한 뒤 다시 시도해 주세요.'
}

const submitSignup = async () => {
  if (!isBirthDateValid(form.birthDate)) {
    error.value = BIRTH_DATE_ERROR
    step.value = 1
    return
  }

  // 식별·표시 문자열은 전송 직전에 정규화하고 비밀번호는 사용자가 입력한 원문을 유지한다.
  const signup = {
    loginId: form.loginId.trim(), password: form.password, email: form.email.trim(), fullName: form.fullName.trim(),
    nickname: form.nickname.trim(), birthDate: form.birthDate, gender: form.gender, phoneNumber: phoneDigits.value,
    regionCode: form.regionCode, emailVerificationToken: form.emailVerificationToken,
    consents: [
      { type: 'TERMS_OF_SERVICE', documentVersion: CONSENT_DOCUMENT_VERSION },
      { type: 'PRIVACY_COLLECTION_USE', documentVersion: CONSENT_DOCUMENT_VERSION },
    ],
  }
  const headers = new Headers()
  if (socialSignup) headers.set('X-Signup-Attempt', signupAttempt)
  let body: BodyInit
  if (form.profile) {
    const multipart = new FormData()
    multipart.append('signup', new Blob([JSON.stringify(signup)], { type: 'application/json' }))
    multipart.append('profileImage', form.profile)
    body = multipart
  } else {
    headers.set('Content-Type', 'application/json')
    body = JSON.stringify(signup)
  }
  isSubmitting.value = true
  error.value = ''
  try {
    // 멀티파트는 Content-Type을 직접 지정하지 않아 브라우저가 boundary까지 설정하게 한다.
    const response = await fetch(socialSignup ? '/api/auth/social-signup' : SIGNUP_URL, { method: 'POST', headers, body })
    const responseBody = await readResponse(response)
    if (response.status === 201 && responseBody.success === true) { step.value = 4; return }
    error.value = getErrorMessage(response.status, responseBody)
  } catch { error.value = '서버에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.' }
  finally { isSubmitting.value = false }
}

const next = async () => {
  error.value = validateStep()
  if (error.value) return
  if (step.value === 3) await submitSignup()
  else step.value += 1
}
onBeforeUnmount(() => {
  if (profilePreviewUrl.value) URL.revokeObjectURL(profilePreviewUrl.value)
  stopEmailTimer()
})
onMounted(loadProvinces)
</script>

<template>
  <main class="page signup-page">
    <section class="signup-main card">
      <BrandLogo size="medium" />
      <template v-if="step < 4">
        <p class="eyebrow">회원가입 · {{ step + 1 }} / 4</p><h1>{{ steps[step] }}</h1>
        <div class="stepper"><span v-for="(_, i) in steps" :key="i" :class="{ active: i <= step }"></span></div>
        <p v-if="provider" class="provider-note">{{ provider }} 계정에서 받지 못한 정보를 추가로 입력해 주세요.</p>
        <form class="signup-form" @submit.prevent="next">
          <template v-if="step === 0">
            <div v-if="!provider" class="field"><label for="signup-login-id">아이디</label><div class="input-action"><input id="signup-login-id" v-model="form.loginId" class="input" autocomplete="username" @input="onLoginIdInput" /><button class="btn btn--secondary" type="button" :disabled="!form.loginId.trim() || isCheckingLoginId" @click="checkLoginId">{{ isCheckingLoginId ? '확인 중' : '중복 확인' }}</button></div><small aria-live="polite" :class="['field-message', { valid: loginIdConfirmed, empty: !loginIdMessage }]">{{ loginIdMessage || '아이디 중복 확인 안내' }}</small></div>
            <div v-if="!provider" class="field"><label for="signup-password">비밀번호</label><input id="signup-password" v-model="form.password" class="input" type="password" autocomplete="new-password" /><small :class="['field-message', { valid: passwordValid }]">영문 대문자·소문자·특수문자를 포함해 8자 이상 입력해 주세요.</small></div>
            <div v-if="!provider" class="field"><label for="signup-password-confirm">비밀번호 확인</label><input id="signup-password-confirm" v-model="form.passwordConfirm" class="input" type="password" autocomplete="new-password" /><small aria-live="polite" :class="['field-message', { valid: passwordConfirmed }]">{{ passwordConfirmMessage }}</small></div>
            <div class="field"><label for="signup-email">이메일</label><div class="input-action"><input id="signup-email" v-model="form.email" class="input" type="email" placeholder="haneul@example.com" @input="onEmailInput" /><button class="btn btn--secondary" type="button" :disabled="!emailValid || isSendingEmailCode || emailConfirmed || resendRemainingSeconds > 0" @click="sendEmailVerification">{{ isSendingEmailCode ? '발송 중' : emailCodeSentTo && emailCodeSentTo === form.email.trim() ? (resendRemainingSeconds > 0 ? `재발송 (${resendRemainingSeconds}초)` : '재발송') : '코드 발송' }}</button></div><small :class="['field-message', { valid: emailConfirmed || (emailValid && !emailVerificationMessage), empty: !form.email && !emailVerificationMessage }]">{{ emailVerificationMessage || (form.email ? (emailValid ? '이메일 인증을 진행해 주세요.' : '이메일 형식을 확인해 주세요.') : '이메일 검증 안내') }}</small><RouterLink v-if="emailAlreadyRegistered" class="login-guide" :to="loginLocation">이미 가입했다면 로그인하기</RouterLink></div>
            <div v-if="emailCodeSentTo && emailCodeSentTo === form.email.trim() && !emailConfirmed" class="field"><label for="signup-email-code">이메일 인증 코드</label><div class="input-action"><div class="code-input"><input id="signup-email-code" v-model="emailVerificationCode" class="input" type="text" inputmode="numeric" autocomplete="one-time-code" placeholder="인증 코드 입력" /><span :class="{ expired: codeRemainingSeconds === 0 }">남은 시간 {{ formatTimer(codeRemainingSeconds) }}</span></div><button class="btn btn--secondary" type="button" :disabled="!emailVerificationCode || isConfirmingEmailCode || codeRemainingSeconds === 0" @click="confirmEmailVerification">{{ isConfirmingEmailCode ? '확인 중' : '코드 확인' }}</button></div><small :class="['field-message', { empty: codeRemainingSeconds > 0 }]">{{ codeRemainingSeconds === 0 ? '인증 코드가 만료됐어요. 새 코드를 받아 주세요.' : '이메일 인증 코드 안내' }}</small></div>
          </template>
          <template v-else-if="step === 1">
            <div class="profile-preview"><img v-if="profilePreviewUrl" :src="profilePreviewUrl" alt="선택한 프로필 사진 미리보기" /><div v-else class="default-avatar" role="img" aria-label="기본 프로필 이미지"><span class="avatar-head"></span><span class="avatar-body"></span></div></div>
            <div class="field"><label for="signup-profile">프로필 사진 (선택)</label><FilePicker id="signup-profile" ref="profilePicker" accept="image/jpeg,image/png" hint="JPG 또는 PNG 한 장 · 최대 5MB" :initial-name="form.profile?.name" @change="onProfileChange" /></div>
            <div class="grid-2"><div class="field"><label for="signup-name">이름</label><input id="signup-name" v-model="form.fullName" class="input" /><small :class="['field-message', { valid: nameValid, empty: !form.fullName }]">{{ form.fullName ? (nameValid ? '사용 가능한 이름입니다.' : '숫자 없이 두 글자 이상 입력해 주세요.') : '이름 검증 안내' }}</small></div><div class="field"><label for="signup-nickname">닉네임</label><div class="input-action"><input id="signup-nickname" v-model="form.nickname" class="input" @input="onNicknameInput" /><button class="btn btn--secondary" type="button" :disabled="!nicknameValid || isCheckingNickname" @click="checkNickname">{{ isCheckingNickname ? '확인 중' : '중복 확인' }}</button></div><small aria-live="polite" :class="['field-message', { valid: nicknameConfirmed, empty: !nicknameMessage }]">{{ nicknameMessage || '닉네임 중복 확인 안내' }}</small></div></div>
            <div class="field">
              <label for="signup-birth-date">생년월일</label>
              <input id="signup-birth-date" v-model="form.birthDate" class="input" type="date" autocomplete="bday" required aria-describedby="signup-birth-date-message" />
              <small id="signup-birth-date-message" class="field-message" :class="{ empty: !form.birthDate || birthDateValid }">{{ BIRTH_DATE_ERROR }}</small>
            </div>
            <fieldset class="choice-group"><legend>성별</legend><label v-for="item in [{ v: 'MALE', l: '남성' }, { v: 'FEMALE', l: '여성' }, { v: 'OTHER', l: '비밀' }]" :key="item.v" :class="{ selected: form.gender === item.v }"><input v-model="form.gender" type="radio" :value="item.v" />{{ item.l }}</label></fieldset>
          </template>
          <template v-else-if="step === 2">
            <div class="field"><label for="signup-phone">전화번호</label><input id="signup-phone" v-model="form.phone" class="input" inputmode="tel" maxlength="13" placeholder="010-1234-5678" /><small :class="['field-message', { valid: phoneValid, empty: !form.phone }]">{{ form.phone ? (phoneValid ? '올바른 휴대전화 번호입니다.' : '010은 11자리, 011·016·017·018·019는 10~11자리로 입력해 주세요.') : '전화번호 검증 안내' }}</small></div>
            <div class="grid-2 region-grid">
              <div class="field"><label for="signup-province">주소의 시·도</label><select id="signup-province" v-model="selectedProvinceCode" class="input" :disabled="isLoadingProvinces || provinces.length === 0" autocomplete="address-level1" @change="onProvinceChange"><option value="" disabled>{{ isLoadingProvinces ? '시·도 불러오는 중...' : '시·도를 선택하세요' }}</option><option v-for="province in provinces" :key="province.code" :value="province.code">{{ province.name }}</option></select><div v-if="provinceError" class="region-error"><small>{{ provinceError }}</small><button type="button" @click="loadProvinces">다시 불러오기</button></div></div>
              <div class="field"><label for="signup-region">주소의 시·군·구</label><select id="signup-region" v-model="form.regionCode" class="input" :disabled="!selectedProvinceCode || isLoadingDistricts || districts.length === 0" autocomplete="address-level2"><option value="" disabled>{{ isLoadingDistricts ? '시·군·구 불러오는 중...' : '시·군·구를 선택하세요' }}</option><option v-for="district in districts" :key="district.code" :value="district.code">{{ district.name }}</option></select><div v-if="districtError" class="region-error"><small>{{ districtError }}</small><button type="button" @click="onProvinceChange">다시 불러오기</button></div></div>
            </div>
          </template>
          <template v-else>
            <label class="consent-card"><input v-model="form.terms" type="checkbox" /><span><strong>이용약관 동의 (필수)</strong><small>서비스 이용에 필요한 기본 약관입니다.</small></span></label>
            <label class="consent-card"><input v-model="form.privacy" type="checkbox" /><span><strong>개인정보 수집·이용 동의 (필수)</strong><small>회원 정보와 복약 서비스 제공에 사용합니다.</small></span></label>
          </template>
          <p v-if="error" class="form-error" role="alert">{{ error }}</p>
          <div class="form-actions"><button v-if="step > 0" class="btn btn--secondary" type="button" :disabled="isSubmitting" @click="step--">이전</button><button class="btn" type="submit" :disabled="isSubmitting || !currentStepValid">{{ isSubmitting ? '가입 처리 중...' : step === 3 ? '가입 완료' : '다음' }}</button></div>
        </form>
      </template>
      <section v-else class="complete"><span>✓</span><h1>이약이 가입을 완료했어요</h1><p>로그인 후 처방전 픽업과 복약 관리를 시작할 수 있어요.</p><button class="btn" @click="router.push(loginLocation)">로그인 화면으로</button></section>
    </section>
    <aside class="signup-guide"><h2>가입 단계</h2><ol><li v-for="(label, i) in steps" :key="label" :class="{ active: i === step, done: i < step }">{{ label }}</li></ol><p>입력한 내용은 이전 단계로 이동해도 유지됩니다.</p></aside>
  </main>
</template>

<style scoped>
.signup-page{display:grid;grid-template-columns:minmax(0,1fr) 280px;gap:24px;align-items:start}.signup-main{padding:34px}.signup-main>.brand-logo{margin-bottom:30px}.signup-main h1{font-size:30px}.stepper{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin:18px 0 26px}.stepper span{height:4px;border-radius:9px;background:var(--disabled)}.stepper .active{background:var(--brand)}.signup-form{display:grid;gap:16px}.signup-form .grid-2{align-items:start}.signup-form .input{height:48px}.provider-note,.form-error{padding:12px;border-radius:8px;background:var(--tinted)}.form-error{background:var(--error);color:var(--error-text)}.field-message{display:block;min-height:18px;color:var(--error-text);font-size:12px;line-height:18px}.field-message.valid{color:var(--success-text)}.field-message.empty{visibility:hidden}.login-guide{width:max-content;color:var(--brand);font-size:13px;font-weight:700;text-decoration:underline}.profile-preview{display:grid;place-items:center}.profile-preview img,.default-avatar{width:88px;height:88px;border:1px solid var(--border);border-radius:50%;background:var(--tinted);object-fit:cover}.default-avatar{position:relative;overflow:hidden}.avatar-head,.avatar-body{position:absolute;left:50%;display:block;transform:translateX(-50%);background:color-mix(in srgb,var(--brand) 65%,white)}.avatar-head{top:18px;width:28px;height:28px;border-radius:50%}.avatar-body{bottom:-13px;width:62px;height:50px;border-radius:50% 50% 0 0}.input-action{display:grid;grid-template-columns:minmax(0,1fr) 128px;gap:8px;align-items:start}.input-action .btn{width:128px;min-height:48px;white-space:nowrap}.code-input{position:relative;min-width:0}.code-input .input{padding-right:128px}.code-input span{position:absolute;top:50%;right:14px;color:var(--muted);font-size:12px;font-weight:700;transform:translateY(-50%)}.code-input span.expired{color:var(--error-text)}.choice-group{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:0;padding:0;border:0}.choice-group legend{margin-bottom:8px;font-weight:700}.choice-group label{padding:13px;border:1px solid var(--border);border-radius:8px;text-align:center}.choice-group label.selected{border-color:var(--brand);background:var(--tinted)}.choice-group input{position:absolute;opacity:0}.consent-card{display:flex;align-items:flex-start;gap:12px;padding:16px;border:1px solid var(--border);border-radius:10px}.consent-card span{display:grid}.consent-card small{color:var(--muted)}.form-actions{display:flex;justify-content:flex-end;gap:8px}.form-actions button:disabled,.input-action button:disabled{cursor:not-allowed;opacity:.6}.signup-guide{position:sticky;top:96px;padding:24px;border-radius:16px;background:var(--tinted)}.signup-guide ol{display:grid;gap:16px;padding-left:22px}.signup-guide li{color:var(--muted)}.signup-guide li.active,.signup-guide li.done{color:var(--text);font-weight:700}.signup-guide p{color:var(--muted);font-size:13px}.complete{text-align:center;padding:50px 10px}.complete>span{display:grid;width:54px;height:54px;margin:0 auto 18px;place-items:center;border-radius:50%;background:var(--success);color:var(--success-text);font-size:26px}@media(max-width:760px){.signup-page{grid-template-columns:1fr}.signup-guide{display:none}.choice-group{grid-template-columns:1fr}.grid-2{grid-template-columns:1fr}.signup-main{padding:24px 18px}}@media(max-width:480px){.input-action{grid-template-columns:1fr}.input-action .btn{width:100%}}
.region-grid{gap:12px}.region-error{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:18px;color:var(--error-text)}.region-error small{font-size:12px}.region-error button{padding:0;border:0;background:transparent;color:var(--brand);font-size:12px;font-weight:700;text-decoration:underline}
</style>
