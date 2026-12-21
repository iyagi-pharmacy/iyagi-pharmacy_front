import { Client } from '@stomp/stompjs'
import type { PickupChatMessage } from './pickupChat'

interface RequestMemoNotice {
  roomId: number
  reservationId: number
}

interface SocketHandlers {
  ready: () => void
  closed: () => void
  rejected: (message: string) => void
  message: (message: PickupChatMessage) => void
  requestMemoChanged: (notice: RequestMemoNotice) => void
}

function parseMessage(body: string, roomId: number): PickupChatMessage | undefined {
  try {
    const value = JSON.parse(body) as Partial<PickupChatMessage> | null
    if (value && value.roomId === roomId && typeof value.messageId === 'number' &&
      typeof value.senderId === 'number' && typeof value.content === 'string' &&
      typeof value.sentAt === 'string' && Number.isFinite(Date.parse(value.sentAt))) {
      return value as PickupChatMessage
    }
  } catch {
    // 계약에 맞지 않는 프레임은 대화에 표시하지 않는다.
  }
}

function parseRequestMemoNotice(body: string, roomId: number): RequestMemoNotice | undefined {
  try {
    const value = JSON.parse(body) as Partial<RequestMemoNotice> | null
    if (value?.roomId === roomId && typeof value.reservationId === 'number' &&
      Number.isSafeInteger(value.reservationId) && value.reservationId > 0) {
      return { roomId, reservationId: value.reservationId }
    }
  } catch {
    // 잘못된 알림은 채팅방 조회를 실행하지 않는다.
  }
}

export function connectPickupChat(roomId: number, handlers: SocketHandlers) {
  const url = new URL('/ws/pickup-chat', window.location.href)
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  const client = new Client({
    brokerURL: url.href,
    reconnectDelay: 2500,
    connectionTimeout: 10000,
    onConnect: () => {
      client.subscribe(`/topic/pickup-chat/rooms/${roomId}`, frame => {
        const message = parseMessage(frame.body, roomId)
        if (message) handlers.message(message)
      })
      client.subscribe(`/topic/pickup-chat/rooms/${roomId}/request-memo`, frame => {
        const notice = parseRequestMemoNotice(frame.body, roomId)
        if (notice) handlers.requestMemoChanged(notice)
      })
      handlers.ready()
    },
    onWebSocketClose: () => handlers.closed(),
    onStompError: frame => handlers.rejected(frame.body || frame.headers.message || ''),
  })
  client.activate()
  return {
    send(content: string) {
      client.publish({ destination: `/app/pickup-chat/rooms/${roomId}/messages`, body: JSON.stringify({ content }) })
    },
    close() {
      // 연결 종료 시 서버의 해당 세션 구독도 해제된다.
      void client.deactivate({ force: true })
    },
  }
}
