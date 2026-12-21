import { expect, it, vi } from 'vitest'
import { connectPickupChat } from '../pickupChatSocket'

const { config, subscriptions, deactivate } = vi.hoisted(() => ({
  config: { onConnect: () => {} },
  subscriptions: new Map<string, (frame: { body: string }) => void>(),
  deactivate: vi.fn(async () => {}),
}))

vi.mock('@stomp/stompjs', () => ({
  Client: class {
    constructor(options: typeof config) { config.onConnect = options.onConnect }
    activate() {}
    subscribe(path: string, callback: (frame: { body: string }) => void) { subscriptions.set(path, callback) }
    deactivate = deactivate
  },
}))

it('같은 STOMP 연결에서 메모 알림을 별도로 구독하고 재접속 시 재등록한다', () => {
  const handlers = { ready: vi.fn(), closed: vi.fn(), rejected: vi.fn(), message: vi.fn(), requestMemoChanged: vi.fn() }
  const socket = connectPickupChat(7, handlers)
  const destination = '/topic/pickup-chat/rooms/7/request-memo'
  config.onConnect()
  const first = subscriptions.get(destination)!
  first({ body: '잘못된 JSON' })
  first({ body: '{"roomId":8,"reservationId":42}' })
  first({ body: '{"roomId":7,"reservationId":42}' })
  expect(handlers.requestMemoChanged).toHaveBeenCalledExactlyOnceWith({ roomId: 7, reservationId: 42 })
  expect(handlers.message).not.toHaveBeenCalled()
  config.onConnect()
  expect(subscriptions.get(destination)).not.toBe(first)
  expect(handlers.ready).toHaveBeenCalledTimes(2)
  socket.close()
  expect(deactivate).toHaveBeenCalledWith({ force: true })
})
