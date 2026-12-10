import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import type { UserRole } from '../types/contracts'

const LOGIN_URL = '/api/auth/login'
const ME_URL = '/api/auth/me'
const LOGOUT_URL = '/api/auth/logout'

export interface AuthUser {
  id: number
  loginId: string
  nickname: string
  role: UserRole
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
  const user = ref<AuthUser | null>(null)
  const initialized = ref(false)
  const lastAuthErrorCode = ref<string | null>(null)
  let initializePromise: Promise<void> | null = null

  const isLoggedIn = computed(() => user.value !== null)
  const isStaff = computed(() => user.value?.role === 'PHARMACY_STAFF')
  const homePath = computed(() => (isStaff.value ? '/staff' : '/'))

  function clearSession() {
    user.value = null
  }

  function initialize() {
    if (initialized.value) return Promise.resolve()
    if (initializePromise) return initializePromise

    initializePromise = requestUser(ME_URL)
      .then((currentUser) => {
        user.value = currentUser
        lastAuthErrorCode.value = null
      })
      .catch((error: unknown) => {
        clearSession()
        if (!(error instanceof AuthApiError) || error.status !== 401) throw error
        lastAuthErrorCode.value = error.code ?? null
      })
      .finally(() => {
        initialized.value = true
        initializePromise = null
      })

    return initializePromise
  }

  async function login(credentials: { loginId: string; password: string; autoLogin: boolean }) {
    const currentUser = await requestUser(LOGIN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(credentials),
    })
    user.value = currentUser
    initialized.value = true
    lastAuthErrorCode.value = null
    return currentUser
  }

  async function logout() {
    // 쿠키 인증 상태를 바꾸는 요청에는 서버가 발급한 CSRF 토큰을 함께 보낸다.
    const csrfResponse = await fetch('/api/auth/csrf', { credentials: 'include' })
    const csrfBody = (await csrfResponse.json()) as { data?: { token?: string } }
    if (!csrfResponse.ok || !csrfBody.data?.token) {
      throw new AuthApiError('로그아웃 보안 정보를 가져오지 못했습니다.', csrfResponse.status)
    }
    const response = await fetch(LOGOUT_URL, {
      method: 'POST',
      credentials: 'include',
      headers: { 'X-XSRF-TOKEN': csrfBody.data.token },
    })
    if (!response.ok) {
      const body = await readBody(response)
      const envelope = getEnvelope(body)
      throw new AuthApiError(envelope?.message || '로그아웃하지 못했습니다.', response.status, envelope?.code)
    }
    clearSession()
  }

  return {
    user,
    initialized,
    lastAuthErrorCode,
    isLoggedIn,
    isStaff,
    homePath,
    initialize,
    login,
    logout,
    clearSession,
  }
})
