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
    const opened = windows.find((client) => client.url === destination.href)
    if (opened) return opened.focus()
    return self.clients.openWindow(destination.href)
  })())
})
