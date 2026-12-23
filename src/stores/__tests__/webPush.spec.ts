import { flushPromises, mount } from '@vue/test-utils'
import WebPushSettings from '../../components/WebPushSettings.vue'
import { createPinia } from 'pinia'
import { afterEach, expect, it, vi } from 'vitest'
import { useAuthStore } from '../auth'
import { useWebPushStore } from '../webPush'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function mockBrowser() {
  let current: ReturnType<typeof makeSubscription> | null = null
  const makeSubscription = () => ({
    toJSON: () => ({ endpoint: 'https://push.example.test/device', keys: { p256dh: 'key', auth: 'auth' } }),
    unsubscribe: vi.fn(async () => {
      current = null
      return true
    }),
  })
  const getSubscription = vi.fn(async () => current)
  const subscribe = vi.fn(async () => {
    current = makeSubscription()
    return current
  })
  const registration = { pushManager: { getSubscription, subscribe } }
  const register = vi.fn(async () => registration)
  vi.stubGlobal('isSecureContext', true)
  vi.stubGlobal('PushManager', class {})
  const requestPermission = vi.fn(async () => 'granted')
  vi.stubGlobal('Notification', { requestPermission })
  vi.stubGlobal('navigator', {
    serviceWorker: { register, getRegistration: async () => registration, ready: Promise.resolve(registration) },
  })
  return { getSubscription, subscribe, register, requestPermission }
}

it('구독, 테스트 요청, 만료 복구, 계정 재연결과 로그아웃 해제를 처리한다', async () => {
  const browser = mockBrowser()
  const response = (data: unknown, status = 200) => new Response(JSON.stringify({ data }), { status })
  let expired = false
  let account = 1
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/api/auth/login') return response({ id: account, role: 'CONSUMER' })
    if (url === '/api/auth/csrf') return response({ token: 'csrf' })
    if (url === '/api/auth/logout') return new Response(null, { status: 204 })
    if (url === '/api/web-push/public-key') return response({ publicKey: 'AQID' })
    if (url === '/api/web-push/subscriptions') return response({ subscriptionId: account + 6, active: true })
    if (url.endsWith('/test')) {
      if (expired) return new Response(JSON.stringify({ code: 'WEB_PUSH_SUBSCRIPTION_EXPIRED' }), { status: 410 })
      return response({ accepted: true })
    }
    if (init?.method === 'DELETE') return new Response(null, { status: 204 })
    throw new Error('예상하지 못한 요청')
  })
  vi.stubGlobal('fetch', fetchMock)

  const pinia = createPinia()
  const auth = useAuthStore(pinia)
  const push = useWebPushStore(pinia)
  const credentials = { loginId: 'demo', password: 'test', autoLogin: false }
  await auth.login(credentials)
  await flushPromises()
  expect(browser.requestPermission).not.toHaveBeenCalled()

  await push.enable()
  const settings = mount(WebPushSettings, { global: { plugins: [pinia] } })
  expect(settings.find('.test-push-help').exists()).toBe(false)
  expect(browser.register).toHaveBeenCalledWith('/web-push-sw.js')
  expect(browser.subscribe).toHaveBeenCalledWith({ userVisibleOnly: true, applicationServerKey: new Uint8Array([1, 2, 3]) })
  expect(push.subscriptionId).toBe(7)
  expect(fetchMock).toHaveBeenCalledWith('/api/web-push/subscriptions', expect.objectContaining({
    method: 'PUT', credentials: 'include',
    headers: { 'Content-Type': 'application/json', 'X-XSRF-TOKEN': 'csrf' },
    body: JSON.stringify({ endpoint: 'https://push.example.test/device', keys: { p256dh: 'key', auth: 'auth' } }),
  }))
  await push.sendTest()
  const testRequest = fetchMock.mock.calls.find(([url]) => url.endsWith('/7/test'))
  expect(testRequest?.[1]).toEqual({
    method: 'POST', credentials: 'include', headers: { 'X-XSRF-TOKEN': 'csrf' },
  })
  expect(push.notice).toContain('수락')
  expect(settings.get('[role="status"] strong').text()).toBe('알림이 오지 않나요?')
  expect(settings.get('.test-push-help').text()).toContain('시스템 설정에서 현재 사용 중인 브라우저의 알림을 허용해 주세요.')

  expired = true
  await push.sendTest()
  expect(push.error).toContain('만료')
  expect(settings.find('.test-push-help').exists()).toBe(false)
  expect(await browser.getSubscription()).toBeNull()
  await push.enable()
  expect(browser.subscribe).toHaveBeenCalledTimes(2)

  await auth.logout()
  const urls = fetchMock.mock.calls.map(([url]) => url)
  expect(urls.lastIndexOf('/api/web-push/subscriptions/7')).toBeLessThan(urls.lastIndexOf('/api/auth/logout'))
  expect(await browser.getSubscription()).not.toBeNull()

  account = 2
  await auth.login(credentials)
  await flushPromises()
  expect(push.subscriptionId).toBe(8)
  expect(browser.subscribe).toHaveBeenCalledTimes(2)
  await push.disable()
  expect(settings.find('.test-push-help').exists()).toBe(false)
  settings.unmount()
  expect(fetchMock).toHaveBeenLastCalledWith('/api/web-push/subscriptions/8', {
    method: 'DELETE', credentials: 'include', headers: { 'X-XSRF-TOKEN': 'csrf' },
  })
  expect(await browser.getSubscription()).toBeNull()
  expect(push.subscriptionId).toBeNull()
})

it('권한을 거부하면 구독을 생성하지 않는다', async () => {
  const browser = mockBrowser()
  browser.requestPermission.mockResolvedValue('denied')
  const store = useWebPushStore(createPinia())
  store.setAccount(1)
  await flushPromises()
  await store.enable()
  expect(store.error).toContain('알림 권한')
  expect(browser.register).not.toHaveBeenCalled()
})
