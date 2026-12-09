<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import BrandLogo from '../components/BrandLogo.vue'
import FilePicker from '../components/FilePicker.vue'

type Gender = 'MALE' | 'FEMALE' | 'OTHER'
type ErrorResponse = { code?: string; message?: string; success?: boolean }

const SIGNUP_URL = '/api/auth/signup'
const NICKNAME_AVAILABILITY_URL = '/api/auth/nickname-availability'
const MAX_PROFILE_IMAGE_SIZE = 5 * 1024 * 1024
const CONSENT_DOCUMENT_VERSION = '1.0'
// 현재 목업 지역과 행정안전부 시군구 코드를 함께 관리해 표시값과 전송값을 분리한다.
const regions = [{ name: '서울 영등포구', code: '11560' }]
const route = useRoute()
const router = useRouter()
const step = ref(0)
const provider = computed(() => (typeof route.query.provider === 'string' ? route.query.provider : ''))
const form = reactive({ loginId: '', password: '', email: '', fullName: '', nickname: '', age: 20, gender: '' as Gender | '', phone: '', regionCode: '', terms: false, privacy: false, profile: null as File | null })
const steps = ['계정 정보', '프로필', '연락처', '약관 확인']
const error = ref('')
const isSubmitting = ref(false)
const isCheckingNickname = ref(false)
const nicknameChecked = ref('')
const nicknameMessage = ref('')
const nicknameAvailable = ref(false)
const profilePreviewUrl = ref('')

const passwordValid = computed(() => /^(?=.*[a-z])(?=.*[A-Z])(?=.*[^A-Za-z0-9\s]).{8,}$/.test(form.password))
const emailValid = computed(() => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim()))
const nameValid = computed(() => {
  const name = form.fullName.trim()
  return name.length >= 2 && /^[가-힣A-Za-z\s]+$/.test(name)
})
const ageValid = computed(() => Number.isInteger(Number(form.age)) && Number(form.age) >= 1 && Number(form.age) <= 120)
const phoneDigits = computed(() => form.phone.replace(/\D/g, ''))
const phoneValid = computed(() => /^010\d{8}$/.test(phoneDigits.value))
const nicknameConfirmed = computed(() => nicknameAvailable.value && nicknameChecked.value === form.nickname.trim())
const currentStepValid = computed(() => {
  if (step.value === 0) return Boolean((provider.value || form.loginId.trim()) && (provider.value || passwordValid.value) && emailValid.value)
  if (step.value === 1) return nameValid.value && Boolean(form.nickname.trim() && form.gender) && ageValid.value && nicknameConfirmed.value
  if (step.value === 2) return phoneValid.value && Boolean(form.regionCode)
  if (step.value === 3) return form.terms && form.privacy
  return false
})

const validateStep = () => {
  if (step.value === 0 && !currentStepValid.value) return '계정 정보의 입력 조건을 모두 확인해 주세요.'
  if (step.value === 1) {
    if (!nameValid.value) return '이름은 숫자 없이 두 글자 이상 입력해 주세요.'
    if (!nicknameConfirmed.value) return '사용할 닉네임의 중복 확인을 완료해 주세요.'
    if (!form.gender || !ageValid.value) return '나이와 성별을 확인해 주세요.'
  }
  if (step.value === 2 && !currentStepValid.value) return '010으로 시작하는 휴대전화 번호와 주소를 확인해 주세요.'
  if (step.value === 3 && (!form.terms || !form.privacy)) return '필수 약관을 각각 확인해 주세요.'
  return ''
}

// 닉네임이 바뀌면 이전 중복 확인 결과를 무효화해 확인하지 않은 값이 제출되지 않게 한다.
const onNicknameInput = () => {
  if (form.nickname.trim() !== nicknameChecked.value) {
    nicknameAvailable.value = false
    nicknameMessage.value = ''
  }
}

// 중복 여부는 조회 결과이므로 200 응답의 data.available 값으로 판단한다.
const checkNickname = async () => {
  const nickname = form.nickname.trim()
  if (!nickname) return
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
  if (file && !['image/jpeg', 'image/png'].includes(file.type)) { error.value = '프로필 사진은 JPG 또는 PNG 파일만 선택할 수 있어요.'; return }
  if (file && file.size > MAX_PROFILE_IMAGE_SIZE) { error.value = '프로필 사진은 최대 5MB까지 업로드할 수 있어요.'; return }
  if (profilePreviewUrl.value) URL.revokeObjectURL(profilePreviewUrl.value)
  form.profile = file
  profilePreviewUrl.value = file ? URL.createObjectURL(file) : ''
}

const readResponse = async (response: Response): Promise<ErrorResponse> => {
  try { return (await response.json()) as ErrorResponse } catch { return {} }
}
const getErrorMessage = (status: number, body: ErrorResponse) => {
  if (status === 409 && body.code === 'AUTH_001') return '이미 사용 중인 아이디예요. 다른 아이디를 입력해 주세요.'
  if (status === 409 && body.code === 'AUTH_002') return '이미 사용 중인 이메일이에요. 다른 이메일을 입력해 주세요.'
  if (status === 400 && body.code === 'AUTH_003') return '프로필 사진을 확인해 주세요. JPG 또는 PNG 파일만 등록할 수 있어요.'
  if (status === 413) return '프로필 사진 용량이 너무 커요. 5MB 이하의 파일을 선택해 주세요.'
  return body.message || '회원가입에 실패했어요. 입력 내용을 확인한 뒤 다시 시도해 주세요.'
}

const submitSignup = async () => {
  const signup = {
    loginId: form.loginId, password: form.password, email: form.email, fullName: form.fullName,
    nickname: form.nickname.trim(), age: Number(form.age), gender: form.gender, phoneNumber: phoneDigits.value,
    regionCode: form.regionCode,
    consents: [
      { type: 'TERMS_OF_SERVICE', documentVersion: CONSENT_DOCUMENT_VERSION },
      { type: 'PRIVACY_COLLECTION_USE', documentVersion: CONSENT_DOCUMENT_VERSION },
    ],
  }
  const headers = new Headers()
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
    const response = await fetch(SIGNUP_URL, { method: 'POST', headers, body })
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
onBeforeUnmount(() => { if (profilePreviewUrl.value) URL.revokeObjectURL(profilePreviewUrl.value) })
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
            <div v-if="!provider" class="field"><label for="signup-login-id">아이디</label><input id="signup-login-id" v-model="form.loginId" class="input" autocomplete="username" /></div>
            <div v-if="!provider" class="field"><label for="signup-password">비밀번호</label><input id="signup-password" v-model="form.password" class="input" type="password" autocomplete="new-password" /><small :class="['field-message', { valid: passwordValid }]">영문 대문자·소문자·특수문자를 포함해 8자 이상 입력해 주세요.</small></div>
            <div class="field"><label for="signup-email">이메일</label><input id="signup-email" v-model="form.email" class="input" type="email" placeholder="haneul@example.com" /><small :class="['field-message', { valid: emailValid, empty: !form.email }]">{{ form.email ? (emailValid ? '올바른 이메일 형식입니다.' : '이메일 형식을 확인해 주세요.') : '이메일 검증 안내' }}</small></div>
          </template>
          <template v-else-if="step === 1">
            <div class="profile-preview"><img v-if="profilePreviewUrl" :src="profilePreviewUrl" alt="선택한 프로필 사진 미리보기" /><div v-else class="default-avatar" role="img" aria-label="기본 프로필 이미지"><span class="avatar-head"></span><span class="avatar-body"></span></div></div>
            <div class="field"><label for="signup-profile">프로필 사진 (선택)</label><FilePicker id="signup-profile" accept="image/jpeg,image/png" hint="JPG 또는 PNG 한 장 · 최대 5MB" :initial-name="form.profile?.name" @change="onProfileChange" /></div>
            <div class="grid-2"><div class="field"><label for="signup-name">이름</label><input id="signup-name" v-model="form.fullName" class="input" /><small :class="['field-message', { valid: nameValid, empty: !form.fullName }]">{{ form.fullName ? (nameValid ? '사용 가능한 이름입니다.' : '숫자 없이 두 글자 이상 입력해 주세요.') : '이름 검증 안내' }}</small></div><div class="field"><label for="signup-nickname">닉네임</label><div class="input-action"><input id="signup-nickname" v-model="form.nickname" class="input" @input="onNicknameInput" /><button class="btn btn--secondary" type="button" :disabled="!form.nickname.trim() || isCheckingNickname" @click="checkNickname">{{ isCheckingNickname ? '확인 중' : '중복 확인' }}</button></div><small aria-live="polite" :class="['field-message', { valid: nicknameConfirmed, empty: !nicknameMessage }]">{{ nicknameMessage || '닉네임 중복 확인 안내' }}</small></div></div>
            <div class="field"><label for="signup-age">나이</label><input id="signup-age" v-model.number="form.age" class="input" type="number" min="1" max="120" /><small :class="['field-message', { valid: ageValid, empty: ageValid }]">{{ ageValid ? '나이 검증 안내' : '나이는 1부터 120 사이의 정수로 입력해 주세요.' }}</small></div>
            <fieldset class="choice-group"><legend>성별</legend><label v-for="item in [{ v: 'MALE', l: '남성' }, { v: 'FEMALE', l: '여성' }, { v: 'OTHER', l: '비밀' }]" :key="item.v" :class="{ selected: form.gender === item.v }"><input v-model="form.gender" type="radio" :value="item.v" />{{ item.l }}</label></fieldset>
          </template>
          <template v-else-if="step === 2">
            <div class="field"><label for="signup-phone">전화번호</label><input id="signup-phone" v-model="form.phone" class="input" inputmode="tel" maxlength="13" placeholder="010-1234-5678" /><small :class="['field-message', { valid: phoneValid, empty: !form.phone }]">{{ form.phone ? (phoneValid ? '올바른 휴대전화 번호입니다.' : '010으로 시작하는 11자리 번호를 입력해 주세요.') : '전화번호 검증 안내' }}</small></div>
            <div class="field"><label for="signup-region">주소의 시·군·구</label><select id="signup-region" v-model="form.regionCode" class="input" autocomplete="address-level2"><option value="" disabled>시·군·구를 선택하세요</option><option v-for="region in regions" :key="region.code" :value="region.code">{{ region.name }}</option></select></div>
          </template>
          <template v-else>
            <label class="consent-card"><input v-model="form.terms" type="checkbox" /><span><strong>이용약관 동의 (필수)</strong><small>서비스 이용에 필요한 기본 약관입니다.</small></span></label>
            <label class="consent-card"><input v-model="form.privacy" type="checkbox" /><span><strong>개인정보 수집·이용 동의 (필수)</strong><small>회원 정보와 복약 서비스 제공에 사용합니다.</small></span></label>
          </template>
          <p v-if="error" class="form-error" role="alert">{{ error }}</p>
          <div class="form-actions"><button v-if="step > 0" class="btn btn--secondary" type="button" :disabled="isSubmitting" @click="step--">이전</button><button class="btn" type="submit" :disabled="isSubmitting || !currentStepValid">{{ isSubmitting ? '가입 처리 중...' : step === 3 ? '가입 완료' : '다음' }}</button></div>
        </form>
      </template>
      <section v-else class="complete"><span>✓</span><h1>이약이 가입을 완료했어요</h1><p>로그인 후 처방전 픽업과 복약 관리를 시작할 수 있어요.</p><button class="btn" @click="router.push('/login')">로그인 화면으로</button></section>
    </section>
    <aside class="signup-guide"><h2>가입 단계</h2><ol><li v-for="(label, i) in steps" :key="label" :class="{ active: i === step, done: i < step }">{{ label }}</li></ol><p>입력한 내용은 이전 단계로 이동해도 유지됩니다.</p></aside>
  </main>
</template>

<style scoped>
.signup-page{display:grid;grid-template-columns:minmax(0,1fr) 280px;gap:24px;align-items:start}.signup-main{padding:34px}.signup-main>.brand-logo{margin-bottom:30px}.signup-main h1{font-size:30px}.stepper{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin:18px 0 26px}.stepper span{height:4px;border-radius:9px;background:var(--disabled)}.stepper .active{background:var(--brand)}.signup-form{display:grid;gap:16px}.signup-form .grid-2{align-items:start}.signup-form .input{height:48px}.provider-note,.form-error{padding:12px;border-radius:8px;background:var(--tinted)}.form-error{background:var(--error);color:var(--error-text)}.field-message{display:block;min-height:18px;color:var(--error-text);font-size:12px;line-height:18px}.field-message.valid{color:var(--success-text)}.field-message.empty{visibility:hidden}.profile-preview{display:grid;place-items:center}.profile-preview img,.default-avatar{width:88px;height:88px;border:1px solid var(--border);border-radius:50%;background:var(--tinted);object-fit:cover}.default-avatar{position:relative;overflow:hidden}.avatar-head,.avatar-body{position:absolute;left:50%;display:block;transform:translateX(-50%);background:color-mix(in srgb,var(--brand) 65%,white)}.avatar-head{top:18px;width:28px;height:28px;border-radius:50%}.avatar-body{bottom:-13px;width:62px;height:50px;border-radius:50% 50% 0 0}.input-action{display:grid;grid-template-columns:minmax(0,1fr) 104px;gap:8px;align-items:start}.input-action .btn{width:104px;min-height:48px;white-space:nowrap}.choice-group{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:0;padding:0;border:0}.choice-group legend{margin-bottom:8px;font-weight:700}.choice-group label{padding:13px;border:1px solid var(--border);border-radius:8px;text-align:center}.choice-group label.selected{border-color:var(--brand);background:var(--tinted)}.choice-group input{position:absolute;opacity:0}.consent-card{display:flex;align-items:flex-start;gap:12px;padding:16px;border:1px solid var(--border);border-radius:10px}.consent-card span{display:grid}.consent-card small{color:var(--muted)}.form-actions{display:flex;justify-content:flex-end;gap:8px}.form-actions button:disabled,.input-action button:disabled{cursor:not-allowed;opacity:.6}.signup-guide{position:sticky;top:96px;padding:24px;border-radius:16px;background:var(--tinted)}.signup-guide ol{display:grid;gap:16px;padding-left:22px}.signup-guide li{color:var(--muted)}.signup-guide li.active,.signup-guide li.done{color:var(--text);font-weight:700}.signup-guide p{color:var(--muted);font-size:13px}.complete{text-align:center;padding:50px 10px}.complete>span{display:grid;width:54px;height:54px;margin:0 auto 18px;place-items:center;border-radius:50%;background:var(--success);color:var(--success-text);font-size:26px}@media(max-width:760px){.signup-page{grid-template-columns:1fr}.signup-guide{display:none}.choice-group{grid-template-columns:1fr}.grid-2{grid-template-columns:1fr}.signup-main{padding:24px 18px}}
</style>
