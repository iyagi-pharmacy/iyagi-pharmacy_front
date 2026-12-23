import { expect, it, vi } from 'vitest'

const { readFileSync } = await vi.importActual<{
  readFileSync(path: string, encoding: 'utf8'): string
}>('node:fs')
const { runInNewContext } = await vi.importActual<{
  runInNewContext(source: string, context: object): void
}>('node:vm')
const script = readFileSync('public/web-push-sw.js', 'utf8')
const origin = 'https://example.test'
const detail = origin + '/medications/12'

function tab(path: string, focused: boolean, visibilityState: 'visible' | 'hidden') {
  return { url: origin + path, focused, visibilityState, focus: vi.fn() }
}

function worker(windows: ReturnType<typeof tab>[]) {
  const clients = { matchAll: vi.fn(async () => windows), openWindow: vi.fn() }
  const skipWaiting = vi.fn(async () => {})
  const notification = { close: vi.fn(), data: { url: detail } }
  const registration = {
    scope: origin + '/',
    showNotification: vi.fn(async (_title: string, options: { data: typeof notification.data }) => {
      notification.data = { ...options.data }
    }),
  }
  const handlers = new Map<string, (event: object) => void>()
  runInNewContext(script, {
    URL,
    self: { clients, registration, skipWaiting, location: { origin }, addEventListener: handlers.set.bind(handlers) },
  })

  async function dispatch(type: string, event: object) {
    const handler = handlers.get(type)
    if (!handler) throw new Error(type)
    let pending: Promise<unknown> | undefined
    handler({ ...event, waitUntil: (task: Promise<unknown>) => { pending = task } })
    await pending
  }

  const install = () => dispatch('install', {})
  const click = () => dispatch('notificationclick', { notification })
  const push = () => dispatch('push', {
    data: { json: () => ({ title: '복약 시간이에요', body: '일정을 확인해 주세요.', url: '/medications/12' }) },
  })
  return { clients, registration, notification, click, push, install, skipWaiting }
}

it('서비스 워커 설치 시 기존 탭을 닫기 전에 활성화를 요청한다', async () => {
  const sw = worker([])
  await sw.install()
  expect(sw.skipWaiting).toHaveBeenCalledOnce()
})

it('시스템 알림 클릭으로 포커스만 잃은 탭은 그대로 두고 새 탭을 열지 않는다', async () => {
  const current = tab('/consult', true, 'visible')
  const sw = worker([current])
  await sw.push()
  expect(sw.notification.data).toEqual({ url: detail })
  current.focused = false
  await sw.click()
  expect(sw.notification.close).toHaveBeenCalledOnce()
  expect(current.focus).not.toHaveBeenCalled()
  expect(sw.clients.openWindow).not.toHaveBeenCalled()
})

it('수신한 탭을 닫아도 같은 주소의 다른 창이 보이면 화면을 유지한다', async () => {
  const remaining = tab('/consult', false, 'visible')
  const windows = [tab('/consult', true, 'visible'), remaining]
  const sw = worker(windows)
  await sw.push()
  windows.shift()
  await sw.click()
  expect(sw.notification.close).toHaveBeenCalledOnce()
  expect(remaining.focus).not.toHaveBeenCalled()
  expect(sw.clients.openWindow).not.toHaveBeenCalled()
})

it('수신한 탭을 닫은 뒤 숨겨진 탭만 남으면 상세 화면을 연다', async () => {
  const windows = [tab('/consult', true, 'visible'), tab('/consult', false, 'hidden')]
  const sw = worker(windows)
  await sw.push()
  windows.shift()
  await sw.click()
  expect(sw.clients.openWindow).toHaveBeenCalledWith(detail)
})

it('수신 시 창 목록을 조회하지 못해도 알림은 표시한다', async () => {
  const sw = worker([])
  sw.clients.matchAll.mockRejectedValueOnce(new Error('창 조회 실패'))
  await sw.push()
  expect(sw.clients.matchAll).not.toHaveBeenCalled()
  expect(sw.registration.showNotification).toHaveBeenCalledOnce()
})

it('이약이를 보고 있으면 알림만 닫고 다른 상세 탭으로 전환하지 않는다', async () => {
  const current = tab('/consult', true, 'visible')
  const other = tab('/medications/12', false, 'hidden')
  const sw = worker([other, current])
  await sw.push()
  expect(sw.registration.showNotification).toHaveBeenCalledOnce()
  await sw.click()
  expect(sw.notification.close).toHaveBeenCalledOnce()
  expect(current.focus).not.toHaveBeenCalled()
  expect(other.focus).not.toHaveBeenCalled()
  expect(sw.clients.openWindow).not.toHaveBeenCalled()
})

it('알림 수신 후 다른 사이트로 이동했다면 클릭 시 기존 상세 탭으로 전환한다', async () => {
  const current = tab('/medications', true, 'visible')
  const detailTab = tab('/medications/12', false, 'hidden')
  const sw = worker([current, detailTab])
  await sw.push()
  current.focused = false
  current.visibilityState = 'hidden'
  await sw.click()
  expect(detailTab.focus).toHaveBeenCalledOnce()
  expect(sw.clients.openWindow).not.toHaveBeenCalled()
})

it('수신 시점의 탭 정보가 없어도 이약이가 보이면 포커스와 무관하게 알림만 닫는다', async () => {
  const current = tab('/medications', false, 'visible')
  const sw = worker([current])
  await sw.click()
  expect(sw.notification.close).toHaveBeenCalledOnce()
  expect(current.focus).not.toHaveBeenCalled()
  expect(sw.clients.openWindow).not.toHaveBeenCalled()
})

it('알림을 받은 후 이약이로 돌아왔다면 기존 상세 탭으로도 전환하지 않는다', async () => {
  const current = tab('/consult', false, 'hidden')
  const other = tab('/medications/12', false, 'hidden')
  const sw = worker([other, current])
  await sw.push()
  current.visibilityState = 'visible'
  await sw.click()
  expect(sw.notification.close).toHaveBeenCalledOnce()
  expect(other.focus).not.toHaveBeenCalled()
  expect(sw.clients.openWindow).not.toHaveBeenCalled()
})

it('열린 창이 없어도 수신한 푸시를 표시하고 클릭하면 상세 화면을 연다', async () => {
  const sw = worker([])
  await sw.push()
  expect(sw.registration.showNotification).toHaveBeenCalledWith('복약 시간이에요', {
    body: '일정을 확인해 주세요.', data: { url: detail },
  })
  await sw.click()
  expect(sw.clients.openWindow).toHaveBeenCalledWith(detail)
})
