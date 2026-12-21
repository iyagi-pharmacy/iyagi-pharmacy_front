<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import BrandLogo from './BrandLogo.vue'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const { user, isLoggedIn, isStaff, isAdmin, homePath } = storeToRefs(auth)
const openMode = ref<'hover' | 'click' | null>(null)
const logoutError = ref('')
const loggingOut = ref(false)
const profileOpen = computed(() => openMode.value !== null)
const profileInitial = computed(() => user.value?.nickname?.trim().charAt(0) || '나')
const brandTarget = computed(() =>
  route.meta.guestOnly || !isLoggedIn.value ? '/login' : homePath.value,
)
const profileMenu = ref<HTMLElement | null>(null)
const profileButton = ref<HTMLButtonElement | null>(null)

const closeProfile = () => {
  openMode.value = null
  logoutError.value = ''
}

const openOnHover = () => {
  if (openMode.value === null) openMode.value = 'hover'
}

const closeOnMouseLeave = () => {
  if (openMode.value === 'hover') closeProfile()
}

const toggleProfile = () => {
  openMode.value = openMode.value === 'click' ? null : 'click'
}

const closeOnOutsideClick = (event: PointerEvent) => {
  if (event.target instanceof Node && !profileMenu.value?.contains(event.target)) {
    closeProfile()
  }
}

const closeOnFocusOut = (event: FocusEvent) => {
  if (!(event.relatedTarget instanceof Node) || !profileMenu.value?.contains(event.relatedTarget)) {
    closeProfile()
  }
}

const closeOnEscape = () => {
  closeProfile()
  profileButton.value?.focus()
}

const submitLogout = async () => {
  if (loggingOut.value) return
  loggingOut.value = true
  logoutError.value = ''
  try {
    await auth.logout()
    closeProfile()
    await router.replace('/login')
  } catch {
    logoutError.value = '로그아웃하지 못했습니다. 잠시 후 다시 시도해주세요.'
  } finally {
    loggingOut.value = false
  }
}

watch(() => route.fullPath, closeProfile)
onMounted(() => document.addEventListener('pointerdown', closeOnOutsideClick))
onUnmounted(() => document.removeEventListener('pointerdown', closeOnOutsideClick))
</script>

<template>
  <header class="site-header">
    <div class="header-inner">
      <RouterLink class="brand" :to="brandTarget" aria-label="AI약이"
        ><BrandLogo size="small"
      /></RouterLink>
      <nav v-if="isLoggedIn" class="desktop-nav" aria-label="주요 메뉴">
        <RouterLink to="/consult">AI 상담</RouterLink>
        <RouterLink to="/medications">내 약</RouterLink>
        <RouterLink to="/pharmacies">약국 지도</RouterLink>
        <RouterLink to="/reservations">내 예약</RouterLink>
        <RouterLink v-if="!isAdmin" to="/chat">예약 채팅</RouterLink>
      </nav>
      <div v-if="!isLoggedIn" class="guest-actions">
        <RouterLink class="signup-link" to="/signup">회원가입</RouterLink>
        <RouterLink class="login-link" to="/login">로그인</RouterLink>
      </div>
      <div
        v-else
        ref="profileMenu"
        class="profile-menu"
        @mouseenter="openOnHover"
        @mouseleave="closeOnMouseLeave"
        @focusout="closeOnFocusOut"
        @keydown.esc.stop.prevent="closeOnEscape"
      >
        <button
          ref="profileButton"
          class="profile-link"
          type="button"
          aria-label="프로필 메뉴"
          aria-controls="profile-dropdown"
          :aria-expanded="profileOpen"
          @click="toggleProfile"
          @keydown.down.prevent="openMode = 'click'"
        >
          {{ profileInitial }}
        </button>

        <nav
          v-if="profileOpen"
          id="profile-dropdown"
          class="profile-dropdown"
          aria-label="계정 메뉴"
        >
          <div class="profile-options">
            <RouterLink to="/mypage" @click="closeProfile">마이페이지</RouterLink>
            <RouterLink v-if="isAdmin" to="/admin/partnerships" @click="closeProfile">제휴 신청 관리</RouterLink>
            <RouterLink v-if="isStaff" to="/staff" @click="closeProfile">약국 관리</RouterLink>
            <button type="button" :disabled="loggingOut" @click="submitLogout">
              {{ loggingOut ? '로그아웃 중...' : '로그아웃' }}
            </button>
            <p v-if="logoutError" class="logout-error" role="alert">{{ logoutError }}</p>
          </div>
        </nav>
      </div>
    </div>
  </header>
</template>

<style scoped>
.site-header {
  position: sticky;
  z-index: 30;
  top: 0;
  border-bottom: 1px solid rgb(217 199 162 / 70%);
  background: rgb(252 248 236 / 94%);
  backdrop-filter: blur(14px);
}
.header-inner {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  width: min(var(--content), calc(100% - 48px));
  height: 72px;
  margin: 0 auto;
}
.brand {
  display: inline-flex;
  align-items: center;
  justify-self: start;
}
.desktop-nav {
  display: flex;
  gap: 34px;
  font-size: 14px;
  font-weight: 600;
}
.desktop-nav a {
  padding: 24px 2px 21px;
  border-bottom: 3px solid transparent;
}
.desktop-nav a:hover,
.desktop-nav a.router-link-active {
  border-bottom-color: var(--accent);
}
.profile-menu {
  position: relative;
  isolation: isolate;
  justify-self: end;
}
.guest-actions {
  display: flex;
  align-items: center;
  justify-self: end;
  gap: 8px;
}
.signup-link {
  padding: 9px 12px;
  color: var(--muted);
  font-size: 14px;
  font-weight: 700;
}
.login-link {
  justify-self: end;
  padding: 9px 16px;
  border: 1px solid var(--brand);
  border-radius: 8px;
  color: var(--brand);
  font-size: 14px;
  font-weight: 800;
}
.login-link:hover,
.login-link.router-link-active {
  background: var(--brand);
  color: white;
}
.profile-link {
  display: grid;
  width: 34px;
  height: 34px;
  padding: 0;
  place-items: center;
  border: 0;
  border-radius: 50%;
  background: #f4e3b7;
  font-weight: 800;
}
.profile-dropdown {
  position: absolute;
  top: 100%;
  right: 0;
  width: 160px;
  padding-top: 8px;
}
.profile-options {
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--raised);
  box-shadow: var(--shadow);
}
.profile-dropdown a,
.profile-dropdown button {
  display: block;
  width: 100%;
  padding: 10px 18px;
  border: 0;
  background: transparent;
  color: var(--text);
  font-size: 14px;
  font-weight: 600;
  text-align: left;
}
.profile-dropdown a:hover,
.profile-dropdown a:focus-visible,
.profile-dropdown button:hover,
.profile-dropdown button:focus-visible {
  background: var(--tinted);
}
.profile-dropdown a:focus-visible,
.profile-dropdown button:focus-visible {
  outline-offset: -3px;
}
.profile-dropdown button:disabled {
  cursor: wait;
  opacity: 0.65;
}
.logout-error {
  margin: 0;
  padding: 8px 12px 12px;
  color: #a33226;
  font-size: 12px;
}
@media (max-width: 720px) {
  .header-inner {
    display: flex;
    width: min(100% - 32px, 560px);
    height: 60px;
    justify-content: space-between;
  }
  .desktop-nav {
    display: none;
  }
}
</style>
