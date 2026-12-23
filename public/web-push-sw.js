self.addEventListener('install', (event) => {
  // 기존 탭을 닫지 않아도 새 푸시 처리기를 활성화한다.
  event.waitUntil(self.skipWaiting())
})

function isVisibleApp(client) {
  return client.visibilityState === 'visible' && client.url.startsWith(self.registration.scope)
}

self.addEventListener('push', (event) => {
  let payload
  try {
    payload = event.data?.json()
  } catch {
    payload = null
  }
  if (typeof payload?.title !== 'string' || typeof payload.body !== 'string') return

  const fallback = new URL('reminders', self.registration.scope)
  let destination = fallback
  if (typeof payload.url === 'string') {
    try {
      const requested = new URL(payload.url, self.location.origin)
      if (requested.origin === self.location.origin) destination = requested
    } catch {
      // 잘못된 주소의 알림은 복약 알림 화면으로 연결한다.
    }
  }
  event.waitUntil(self.registration.showNotification(payload.title, {
    body: payload.body,
    data: { url: destination.href },
  }))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const fallback = new URL('reminders', self.registration.scope)
  let destination = fallback
  try {
    const target = new URL(event.notification.data?.url, self.location.origin)
    if (target.origin === self.location.origin && event.notification.data?.url) destination = target
  } catch {
    // 알림 데이터에서 주소를 복원할 수 없으면 복약 알림 화면을 연다.
  }
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    // 시스템 알림을 누르면 브라우저가 포커스를 잃을 수 있어 클릭 시점의 화면 표시 여부만 확인한다.
    if (windows.some(isVisibleApp)) return

    const opened = windows.find((client) => client.url === destination.href)
    if (opened) return opened.focus()
    return self.clients.openWindow(destination.href)
  })())
})
