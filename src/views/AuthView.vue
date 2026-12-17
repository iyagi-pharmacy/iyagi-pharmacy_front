<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import googleLogo from '../assets/social/google.svg'
import kakaoLogo from '../assets/social/kakao.svg'
import naverLogo from '../assets/social/naver.svg'
import BrandLogo from '../components/BrandLogo.vue'
import { AuthApiError, useAuthStore } from '../stores/auth'

const REMEMBERED_LOGIN_ID_KEY = 'iyagi.rememberedLoginId'

const readRememberedLoginId = () => {
  try {
    return localStorage.getItem(REMEMBERED_LOGIN_ID_KEY) ?? ''
  } catch {
    return ''
  }
}

const updateRememberedLoginId = (remember: boolean, loginId: string) => {
  try {
    if (remember) localStorage.setItem(REMEMBERED_LOGIN_ID_KEY, loginId)
    else localStorage.removeItem(REMEMBERED_LOGIN_ID_KEY)
  } catch {
    // 저장소 오류는 이미 성공한 인증과 이후 화면 이동을 중단하지 않는다.
  }
}

const router = useRouter()
const route = useRoute()
const auth = useAuthStore()
const rememberedId = readRememberedLoginId()
const loginId = ref(rememberedId)
const password = ref('')
const rememberLoginId = ref(Boolean(rememberedId))
const autoLogin = ref(false)
const submitting = ref(false)
const error = ref('')
const sessionMessage = computed(() =>
  route.query.reason === 'session-expired' ? '로그인이 만료되었습니다. 다시 로그인해주세요.' : '',
)

const startSocialLogin = (provider: 'kakao' | 'naver' | 'google') => {
  const start = new URL(`/api/v1/auth/oauth/${provider}/start`, window.location.origin)
  const redirect = getSafeRedirect()
  if (redirect) start.searchParams.set('redirect', redirect)
  window.location.assign(start.href)
}

const getSafeRedirect = () => {
  const redirect = route.query.redirect
  return typeof redirect === 'string' && redirect.startsWith('/') && !redirect.startsWith('//')
    ? redirect
    : null
}

const submitLogin = async () => {
  if (submitting.value) return
  error.value = ''
  const normalizedLoginId = loginId.value.trim()
  if (!normalizedLoginId || !password.value) {
    error.value = '아이디와 비밀번호를 모두 입력해주세요.'
    return
  }

  submitting.value = true
  try {
    const user = await auth.login({
      loginId: normalizedLoginId,
      password: password.value,
      autoLogin: autoLogin.value,
    })
    updateRememberedLoginId(rememberLoginId.value, normalizedLoginId)

    const roleHome = user.role === 'PHARMACY_STAFF' ? '/staff' : '/'
    await router.replace(getSafeRedirect() || roleHome)
  } catch (caught) {
    error.value =
      caught instanceof AuthApiError
        ? caught.message
        : '로그인 서버에 연결할 수 없습니다. 잠시 후 다시 시도해주세요.'
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <main class="auth-page page">
    <section class="auth-copy">
      <BrandLogo class="auth-logo" size="large" />
      <p class="eyebrow">우리 동네 건강 파트너</p>
      <h1>약이 필요할 때,<br />가까운 약국과 연결해요.</h1>
      <p>처방전 픽업 예약부터 복약 알림과 AI 약 상담까지 한곳에서 관리하세요.</p>
      <div class="auth-benefits">
        <span>전자처방전 픽업 예약</span><span>약국과 1:1 예약 채팅</span
        ><span>본인·가족 복약 관리</span>
      </div>
    </section>
    <section class="auth-card card">
      <p class="eyebrow">로그인</p>
      <h2>다시 만나서 반가워요</h2>
      <p v-if="sessionMessage" class="auth-message" role="status">{{ sessionMessage }}</p>
      <form class="stack" @submit.prevent="submitLogin">
        <div class="field">
          <label for="login-id">아이디</label
          ><input
            id="login-id"
            v-model="loginId"
            class="input"
            autocomplete="username"
            required
            placeholder="아이디를 입력하세요"
          />
        </div>
        <div class="field">
          <label for="password">비밀번호</label
          ><input
            id="password"
            v-model="password"
            class="input"
            type="password"
            autocomplete="current-password"
            required
            placeholder="비밀번호를 입력하세요"
          />
        </div>
        <div class="login-options">
          <label class="remember"
            ><input v-model="rememberLoginId" type="checkbox" /> 아이디 기억하기</label
          >
          <label class="remember"
            ><input v-model="autoLogin" type="checkbox" /> 자동 로그인</label
          >
        </div>
        <p v-if="error" class="auth-error" role="alert">{{ error }}</p>
        <button class="btn btn--wide" type="submit" :disabled="submitting">
          {{ submitting ? '로그인 중...' : '로그인' }}
        </button>
      </form>
      <div class="social" aria-label="소셜 로그인">
        <button
          class="social-button social-button--kakao"
          type="button"
          @click="startSocialLogin('kakao')"
        >
          <img :src="kakaoLogo" alt="" /><span>카카오로 계속하기</span><i aria-hidden="true"></i>
        </button>
        <button
          class="social-button social-button--naver"
          type="button"
          @click="startSocialLogin('naver')"
        >
          <img :src="naverLogo" alt="" /><span>네이버로 계속하기</span><i aria-hidden="true"></i>
        </button>
        <button
          class="social-button social-button--google"
          type="button"
          @click="startSocialLogin('google')"
        >
          <img :src="googleLogo" alt="" /><span>Google로 계속하기</span><i aria-hidden="true"></i>
        </button>
      </div>
      <RouterLink class="switch" to="/signup">처음 방문하셨나요? 회원가입</RouterLink>
    </section>
  </main>
</template>

<style scoped>
.auth-page {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(360px, 480px);
  align-items: center;
  gap: 80px;
  min-height: calc(100vh - 72px);
}
.auth-logo {
  margin-bottom: 32px;
}
.auth-copy h1 {
  font-size: 48px;
  line-height: 1.16;
  letter-spacing: -0.05em;
}
.auth-copy > p:not(.eyebrow) {
  max-width: 500px;
  color: var(--muted);
  font-size: 17px;
}
.auth-benefits {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 28px;
}
.auth-benefits span {
  padding: 9px 13px;
  border-radius: 999px;
  background: var(--tinted);
  font-size: 13px;
  font-weight: 700;
}
.auth-card {
  padding: 34px;
}
.auth-card h2 {
  margin-bottom: 26px;
}
.auth-message,
.auth-error {
  margin: 0 0 16px;
  padding: 12px 14px;
  border-radius: 8px;
  font-size: 13px;
}
.auth-message {
  background: var(--tinted);
  color: var(--text);
}
.auth-error {
  margin-bottom: 0;
  background: #fff0ed;
  color: #a33226;
}
.btn:disabled {
  cursor: wait;
  opacity: 0.65;
}
.remember,
.consent {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--muted);
  font-size: 13px;
}
.login-options {
  display: flex;
  flex-wrap: wrap;
  gap: 10px 24px;
}
.social {
  display: grid;
  gap: 9px;
  margin-top: 16px;
  padding-top: 16px;
  border-top: 1px solid var(--border);
}
.social-button {
  display: grid;
  grid-template-columns: 24px 1fr 24px;
  align-items: center;
  min-height: 48px;
  padding: 0 16px;
  border: 1px solid transparent;
  font-size: 14px;
  font-weight: 700;
}
.social-button img {
  display: block;
  width: 20px;
  height: 20px;
  object-fit: contain;
}
.social-button span {
  text-align: center;
}
.social-button i {
  width: 20px;
}
.social-button--kakao {
  border-color: #fee500;
  border-radius: 12px;
  background: #fee500;
  color: rgb(0 0 0 / 85%);
}
.social-button--kakao:hover {
  background: #f4dc00;
}
.social-button--naver {
  border-color: #03a94d;
  border-radius: 8px;
  background: #03a94d;
  color: #fff;
}
.social-button--naver:hover {
  background: #029844;
}
.social-button--google {
  border: 1px solid #d6dfd9;
  border-radius: 8px;
  background: #fff;
  color: #1f1f1f;
  font-weight: 500;
}
.social-button--google:hover {
  background: #f7f8f8;
}
.switch {
  display: block;
  width: 100%;
  margin-top: 32px;
  text-align: center;
  border: 0;
  background: transparent;
  font-weight: 700;
  text-decoration: underline;
}
@media (max-width: 850px) {
  .auth-page {
    grid-template-columns: 1fr;
    gap: 34px;
  }
  .auth-copy {
    display: none;
  }
  .auth-card {
    width: min(100%, 480px);
    margin: auto;
  }
}
@media (max-width: 480px) {
  .auth-card {
    padding: 24px 18px;
  }
  .auth-card .grid-2 {
    grid-template-columns: 1fr;
  }
}
</style>
