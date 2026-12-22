const PUSH_URL = '/api/web-push'

const messages: Record<string, string> = {
  COMMON_001: '이 브라우저의 알림 구독 정보를 등록할 수 없어요.',
  WEB_PUSH_SUBSCRIPTION_NOT_FOUND: '현재 계정에 연결된 구독을 찾을 수 없어요. 알림을 다시 켜 주세요.',
  WEB_PUSH_SUBSCRIPTION_EXPIRED: '알림 구독이 만료됐어요. 알림을 다시 켜 주세요.',
  WEB_PUSH_SEND_FAILED: '푸시 서비스에 테스트 알림을 보내지 못했어요. 다시 시도해 주세요.',
  WEB_PUSH_UNAVAILABLE: '서버에서 웹 푸시를 사용할 수 없어요. 잠시 후 다시 시도해 주세요.',
}

export class WebPushError extends Error {
  constructor(message: string, public readonly code?: string) {
    super(message)
  }
}

async function readData<T>(response: Response): Promise<T> {
  const body = (await response.json().catch(() => ({}))) as { data?: T; code?: string; message?: string }
  if (!response.ok || body.data == null) {
    throw new WebPushError(messages[body.code ?? ''] || body.message || '웹 푸시 요청을 처리하지 못했어요.', body.code)
  }
  return body.data
}

export function supportsWebPush() {
  return typeof window !== 'undefined' && window.isSecureContext
    && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
}

export async function getPushRegistration() {
  await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}web-push-sw.js`)
  return navigator.serviceWorker.ready
}

export async function getExistingPushSubscription() {
  if (!supportsWebPush()) return null
  const registration = await navigator.serviceWorker.getRegistration()
  return registration?.pushManager.getSubscription() ?? null
}

export async function subscribeToPush(registration: ServiceWorkerRegistration) {
  const response = await fetch(`${PUSH_URL}/public-key`, { credentials: 'include' })
  const { publicKey } = await readData<{ publicKey: string }>(response)
  if (!publicKey) throw new WebPushError('웹 푸시 공개 키를 확인할 수 없어요.')
  const key = publicKey.replace(/-/g, '+').replace(/_/g, '/')
  const bytes = Uint8Array.from(atob(key.padEnd(Math.ceil(key.length / 4) * 4, '=')), (char) => char.charCodeAt(0))
  return registration.pushManager.subscribe({ applicationServerKey: bytes, userVisibleOnly: true })
}

async function csrfToken() {
  const response = await fetch('/api/auth/csrf', { credentials: 'include' })
  const { token } = await readData<{ token?: string }>(response)
  if (!token) throw new WebPushError('보안 정보를 확인할 수 없어요.')
  return token
}

export async function registerPushSubscription(subscription: PushSubscription) {
  const { endpoint, keys } = subscription.toJSON()
  if (!endpoint || !keys?.p256dh || !keys.auth) throw new WebPushError('브라우저 구독 정보를 확인할 수 없어요.')
  const token = await csrfToken()
  const response = await fetch(`${PUSH_URL}/subscriptions`, {
    method: 'PUT', credentials: 'include',
    headers: { 'Content-Type': 'application/json', 'X-XSRF-TOKEN': token },
    body: JSON.stringify({ endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } }),
  })
  const data = await readData<{ subscriptionId: number; active: boolean }>(response)
  if (!Number.isSafeInteger(data.subscriptionId) || !data.active) {
    throw new WebPushError('이 기기의 활성 구독을 확인할 수 없어요.')
  }
  return data.subscriptionId
}

export async function deletePushSubscription(subscriptionId: number, token: string) {
  const response = await fetch(`${PUSH_URL}/subscriptions/${subscriptionId}`, {
    method: 'DELETE', credentials: 'include', headers: { 'X-XSRF-TOKEN': token },
  })
  if (response.status === 204) return
  try {
    await readData(response)
  } catch (error) {
    if (error instanceof WebPushError && ['WEB_PUSH_SUBSCRIPTION_NOT_FOUND', 'WEB_PUSH_SUBSCRIPTION_EXPIRED'].includes(error.code ?? '')) return
    throw error
  }
  throw new WebPushError('알림 구독 해제를 확인할 수 없어요.')
}

export async function unsubscribePushForAccount(subscriptionId: number) {
  await deletePushSubscription(subscriptionId, await csrfToken())
}

export async function testPushSubscription(subscriptionId: number) {
  const token = await csrfToken()
  const response = await fetch(`${PUSH_URL}/subscriptions/${subscriptionId}/test`, {
    method: 'POST', credentials: 'include', headers: { 'X-XSRF-TOKEN': token },
  })
  const { accepted } = await readData<{ accepted: boolean }>(response)
  if (accepted !== true) throw new WebPushError('테스트 알림 요청이 수락되지 않았어요.')
}
