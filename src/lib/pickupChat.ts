import { PickupReservationError, type PickupReservationStatus } from './pickupReservations'

export const PICKUP_CHAT_PAGE_SIZE = 50

export interface PickupChatMessage {
  messageId: number
  roomId: number
  senderId: number
  content: string
  sentAt: string
}

export interface PickupChatParticipant {
  userId: number
  displayId?: string | null
  profileImageUrl?: string | null
}

export interface PickupChatRoom {
  roomId: number
  reservationId: number
  reservationStatus: PickupReservationStatus
  counterpartName: string
  canSend: boolean
  lastMessage: PickupChatMessage | null
  requestMemo?: string | null
  canEditRequestMemo?: boolean
  participants?: PickupChatParticipant[] | null
}

interface RoomPage {
  items: PickupChatRoom[]
  page: number
  size: number
  hasNext: boolean
}

export interface MessagePage {
  items: PickupChatMessage[]
  nextCursor: string | number | null
  hasNext: boolean
  reservationStatus: PickupReservationStatus
  canSend: boolean
}

async function get<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(path, { credentials: 'include', signal })
  const body = await response.json().catch(() => null) as { success?: boolean; data?: T; message?: string } | null
  if (response.ok && body?.success && body.data != null) return body.data
  const message = ({
    401: '로그인이 만료되었어요. 다시 로그인해주세요.',
    403: '이 채팅방에 접근할 권한이 없어요.',
    404: '채팅방을 찾을 수 없어요.',
  } as Record<number, string>)[response.status]
  throw new PickupReservationError(message || body?.message || '채팅 정보를 불러오지 못했어요.', response.status)
}

export function getPickupChatRooms(page: number, signal?: AbortSignal) {
  return get<RoomPage>(`/api/chat-rooms?page=${page}&size=20`, signal)
}

export function getPickupChatRoom(reservationId: number, signal?: AbortSignal) {
  return get<PickupChatRoom>(`/api/reservations/${reservationId}/chat-room`, signal)
}

export function getPickupChatMessages(roomId: number, size: number, cursor?: string | number | null, signal?: AbortSignal) {
  const params = new URLSearchParams({ size: String(size) })
  if (cursor != null) params.set('cursor', String(cursor))
  return get<MessagePage>(`/api/chat-rooms/${roomId}/messages?${params}`, signal)
}

export function canReadPickupChat(status: PickupReservationStatus) {
  return status === 'CONFIRMED' || status === 'CANCELLED' || status === 'COMPLETED'
}

export function mergePickupMessages(...groups: PickupChatMessage[][]) {
  const messages = new Map<number, PickupChatMessage>()
  for (const group of groups) for (const message of group) messages.set(message.messageId, message)
  return [...messages.values()].sort((a, b) => Date.parse(a.sentAt) - Date.parse(b.sentAt) || a.messageId - b.messageId)
}

export async function fetchPickupRecentHistory(roomId: number, anchor: number | undefined, signal: AbortSignal) {
  const page = await getPickupChatMessages(roomId, PICKUP_CHAT_PAGE_SIZE, undefined, signal)
  return { page, anchorFound: anchor == null || page.items.some(({ messageId }) => messageId === anchor) }
}
