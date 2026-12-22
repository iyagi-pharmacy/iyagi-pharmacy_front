import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import type { UserRole } from '../types/contracts'
import { useWebPushStore } from './webPush'

const LOGIN_URL = '/api/auth/login'
const ME_URL = '/api/auth/me'
const LOGOUT_URL = '/api/auth/logout'

export interface AuthUser {
  id: number
  loginId: string
  fullName?: string
  email: string
  profileImageUrl: string | null
  nickname: string
  phoneNumber: string
  birthDate: string | null
  age: number | null
  role: UserRole
  regionCode: string
  pharmacyId?: number | null
}

interface ApiEnvelope<T> {
  data?: T
  code?: string
  message?: string
}

export class AuthApiError extends Error {
  status: number
  code?: string

  constructor(message: string, status: number, code?: string) {
    super(message)
    this.name = 'AuthApiError'
    this.status = status
    this.code = code
  }
}

async function readBody(response: Response): Promise<ApiEnvelope<AuthUser> | AuthUser | null> {
  try {
    return (await response.json()) as ApiEnvelope<AuthUser> | AuthUser
  } catch {
    return null
  }
}

function getUser(body: ApiEnvelope<AuthUser> | AuthUser | null): AuthUser | null {
  if (!body) return null
  if ('data' in body && body.data) return body.data
  if ('id' in body && 'role' in body) return body
  return null
}

function getEnvelope(body: ApiEnvelope<AuthUser> | AuthUser | null): ApiEnvelope<AuthUser> | null {
  if (!body || 'id' in body) return null
  return body
}

async function requestUser(url: string, init?: RequestInit): Promise<AuthUser> {
  const response = await fetch(url, { ...init, credentials: 'include' })
  const body = await readBody(response)

  if (!response.ok) {
    const envelope = getEnvelope(body)
    throw new AuthApiError(
      envelope?.message || (response.status === 401 ? '로그인이 필요합니다.' : '요청을 처리하지 못했습니다.'),
      response.status,
      envelope?.code,
    )
  }

  const user = getUser(body)
  if (!user) throw new AuthApiError('사용자 정보를 확인할 수 없습니다.', response.status)
  return user
}

export const useAuthStore = defineStore('auth', () => {
  const webPush = useWebPushStore()
  const user = ref<AuthUser | null>(null)
  const profileImageVersion = ref<number | null>(null)
  const initialized = ref(false)
  const lastAuthErrorCode = ref<string | null>(null)
  const initializationError = ref('')
  let initializePromise: Promise<void> | null = null
  let authGeneration = 0

  const isLoggedIn = computed(() => user.value !== null)
  const isStaff = computed(() => user.value?.role === 'PHARMACY_STAFF')
  const isAdmin = computed(() => user.value?.role === 'ADMIN')
  const homePath = computed(() => '/')

  function invalidateSessionQueries() {
    authGeneration += 1
    initializePromise = null
  }

  function clearSession() {
    invalidateSessionQueries()
    user.value = null
    webPush.setAccount(null)
  }

  function initialize(force = false) {
    // 강제 재검증 중에도 모든 호출자가 진행 중인 한 요청을 공유한다.
    if (initializePromise) return initializePromise
    if (initialized.value && !force) return Promise.resolve()

    const requestGeneration = authGeneration
    const request = requestUser(ME_URL)
      .then((currentUser) => {
        if (requestGeneration !== authGeneration) return
        user.value = currentUser
        webPush.setAccount(currentUser.id)
        lastAuthErrorCode.value = null
        initializationError.value = ''
      })
      .catch((error: unknown) => {
        if (requestGeneration !== authGeneration) return
        if (error instanceof AuthApiError && error.status === 401) {
          user.value = null
          webPush.setAccount(null)
          lastAuthErrorCode.value = error.code ?? null
          initializationError.value = ''
          return
        }

        // 통신 실패는 비로그인으로 확정하지 않고 사용자가 다시 확인할 수 있게 보존한다.
        initializationError.value =
          error instanceof AuthApiError
            ? error.message
            : '로그인 상태를 확인하지 못했습니다. 연결을 확인한 뒤 다시 시도해주세요.'
        throw error
      })
      .finally(() => {
        if (requestGeneration !== authGeneration || initializePromise !== request) return
        initialized.value = true
        initializePromise = null
      })

    initializePromise = request
    return request
  }

  async function login(credentials: { loginId: string; password: string; autoLogin: boolean }) {
    const currentUser = await requestUser(LOGIN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(credentials),
    })
    invalidateSessionQueries()
    user.value = currentUser
    webPush.setAccount(currentUser.id)
    initialized.value = true
    lastAuthErrorCode.value = null
    initializationError.value = ''
    return currentUser
  }

  async function getCsrfToken(errorMessage: string) {
    // 쿠키 인증 상태를 바꾸는 요청에는 서버가 발급한 CSRF 토큰을 함께 보낸다.
    const csrfResponse = await fetch('/api/auth/csrf', { credentials: 'include' })
    const csrfBody = (await csrfResponse.json()) as { data?: { token?: string } }
    if (!csrfResponse.ok || !csrfBody.data?.token) {
      throw new AuthApiError(errorMessage, csrfResponse.status)
    }
    return csrfBody.data.token
  }

  async function updateProfile(profile: Pick<AuthUser, 'nickname' | 'phoneNumber' | 'regionCode'>, photo: File | null) {
    const requestGeneration = authGeneration
    const assertCurrentSession = () => {
      if (!user.value || requestGeneration !== authGeneration) {
        throw new AuthApiError('로그인 정보가 변경됐어요. 다시 시도해 주세요.', 401)
      }
    }
    const csrfToken = await getCsrfToken('프로필 저장에 필요한 보안 정보를 가져오지 못했어요.')
    assertCurrentSession()
    const body = new FormData()
    body.append('profile', new Blob([JSON.stringify(profile)], { type: 'application/json' }))
    if (photo) body.append('profileImage', photo)
    const updatedUser = await requestUser(`${ME_URL}/profile`, {
      method: 'PUT',
      headers: { 'X-XSRF-TOKEN': csrfToken },
      body,
    })
    assertCurrentSession()
    invalidateSessionQueries()
    user.value = updatedUser
    if (photo) profileImageVersion.value = Math.max(Date.now(), (profileImageVersion.value ?? 0) + 1)
  }

  async function logout() {
    try {
      await webPush.disconnectBeforeLogout()
      const csrfToken = await getCsrfToken('로그아웃 보안 정보를 가져오지 못했습니다.')
      const response = await fetch(LOGOUT_URL, {
        method: 'POST',
        credentials: 'include',
        headers: { 'X-XSRF-TOKEN': csrfToken },
      })
      if (!response.ok) {
        const body = await readBody(response)
        const envelope = getEnvelope(body)
        throw new AuthApiError(envelope?.message || '로그아웃하지 못했습니다.', response.status, envelope?.code)
      }
      clearSession()
      initializationError.value = ''
    } finally {
      webPush.finishLogout()
    }
  }

  return {
    user,
    initialized,
    lastAuthErrorCode,
    initializationError,
    isLoggedIn,
    isStaff,
    isAdmin,
    homePath,
    initialize,
    login,
    logout,
    clearSession,
    profileImageVersion,
    updateProfile,
  }
})
