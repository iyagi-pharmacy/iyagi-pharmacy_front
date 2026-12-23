import { defineStore } from 'pinia'
import { ref } from 'vue'
import {
  getExistingPushSubscription, getPushRegistration, registerPushSubscription,
  subscribeToPush, supportsWebPush, testPushSubscription, unsubscribePushForAccount, WebPushError,
} from '../lib/webPush'

export const TEST_PUSH_ACCEPTED_NOTICE = '푸시 서비스가 요청을 수락했어요. 기기의 알림을 확인해 주세요.'

export const useWebPushStore = defineStore('webPush', () => {
  const subscriptionId = ref<number | null>(null)
  const browserSubscribed = ref(false)
  const busy = ref(false)
  const error = ref('')
  const notice = ref('')
  const supported = supportsWebPush()
  let accountId: number | null = null
  let pending: Promise<void> = Promise.resolve()
  let loggingOut = false

  function setAccount(id: number | null) {
    if (accountId === id) return
    accountId = id
    subscriptionId.value = null
    browserSubscribed.value = false
    error.value = ''
    notice.value = ''
    if (id === null || !supported) return
    void run(async () => {
      const existing = await getExistingPushSubscription()
      if (accountId !== id) return
      browserSubscribed.value = Boolean(existing)
      if (!existing) return
      try {
        const registeredId = await registerPushSubscription(existing)
        if (accountId === id) subscriptionId.value = registeredId
      } catch (cause) {
        if (accountId === id && cause instanceof WebPushError && cause.code === 'WEB_PUSH_SUBSCRIPTION_EXPIRED') {
          await existing.unsubscribe()
          browserSubscribed.value = Boolean(await getExistingPushSubscription())
        }
        throw cause
      }
    })
  }

  function run(action: () => Promise<void>) {
    const id = accountId
    if (id === null || loggingOut) return Promise.resolve()
    busy.value = true
    const operation = pending.then(async () => {
      if (accountId !== id) return
      error.value = ''
      notice.value = ''
      try {
        await action()
      } catch (cause) {
        if (accountId === id) {
          error.value = cause instanceof Error ? cause.message : '웹 푸시를 처리하지 못했어요.'
        }
      }
    })
    pending = operation
    void operation.finally(() => {
      if (pending === operation) busy.value = false
    })
    return operation
  }

  async function enable() {
    if (!supported || busy.value || loggingOut || accountId === null) return
    const id = accountId
    // 권한 요청을 클릭 이벤트 안에서 즉시 시작해야 하는 브라우저가 있다.
    let permission: Promise<NotificationPermission>
    try {
      permission = Notification.requestPermission()
    } catch {
      error.value = '이 브라우저에서 알림 권한을 요청할 수 없어요.'
      return
    }
    const granted = permission.catch(() => 'denied' as const)
    await run(async () => {
      if (await granted !== 'granted') throw new WebPushError('이 브라우저의 사이트 설정에서 알림 권한을 허용해 주세요.')
      if (accountId !== id) return
      const registration = await getPushRegistration()
      if (accountId !== id) return
      let subscription = await registration.pushManager.getSubscription()
      subscription ??= await subscribeToPush(registration)
      if (accountId !== id) return
      browserSubscribed.value = true
      try {
        const registeredId = await registerPushSubscription(subscription)
        if (accountId !== id) return
        subscriptionId.value = registeredId
      } catch (cause) {
        if (accountId !== id || !(cause instanceof WebPushError) || cause.code !== 'WEB_PUSH_SUBSCRIPTION_EXPIRED') throw cause
        await subscription.unsubscribe()
        subscription = await subscribeToPush(registration)
        const registeredId = await registerPushSubscription(subscription)
        if (accountId !== id) return
        subscriptionId.value = registeredId
      }
      notice.value = '이 기기의 웹 푸시를 켰어요.'
    })
  }

  function disable() {
    return run(async () => {
      const existing = await getExistingPushSubscription()
      const id = subscriptionId.value ?? (existing ? await registerPushSubscription(existing) : null)
      if (id !== null) await unsubscribePushForAccount(id)
      subscriptionId.value = null
      if (existing && !(await existing.unsubscribe()) && await getExistingPushSubscription()) {
        throw new WebPushError('브라우저 구독을 해제하지 못했어요. 다시 시도해 주세요.')
      }
      browserSubscribed.value = false
      notice.value = '이 기기의 웹 푸시를 껐어요.'
    })
  }

  function sendTest() {
    return run(async () => {
      if (subscriptionId.value === null) return
      try {
        await testPushSubscription(subscriptionId.value)
      } catch (cause) {
        if (cause instanceof WebPushError && cause.code === 'WEB_PUSH_SUBSCRIPTION_EXPIRED') {
          subscriptionId.value = null
          const existing = await getExistingPushSubscription()
          await existing?.unsubscribe()
          browserSubscribed.value = Boolean(await getExistingPushSubscription())
        } else if (cause instanceof WebPushError && cause.code === 'WEB_PUSH_SUBSCRIPTION_NOT_FOUND') {
          subscriptionId.value = null
        }
        throw cause
      }
      notice.value = TEST_PUSH_ACCEPTED_NOTICE
    })
  }

  async function disconnectBeforeLogout() {
    loggingOut = true
    await pending
    if (!supported) return
    const existing = subscriptionId.value === null ? await getExistingPushSubscription() : null
    try {
      const id = subscriptionId.value ?? (existing ? await registerPushSubscription(existing) : null)
      if (id !== null) await unsubscribePushForAccount(id)
      subscriptionId.value = null
    } catch (cause) {
      if (!(cause instanceof WebPushError) || cause.code !== 'WEB_PUSH_SUBSCRIPTION_EXPIRED') throw cause
      await existing?.unsubscribe()
      subscriptionId.value = null
    }
  }

  function finishLogout() {
    loggingOut = false
  }

  return { subscriptionId, browserSubscribed, busy, error, notice, supported, setAccount, enable, disable, sendTest, disconnectBeforeLogout, finishLogout }
})
