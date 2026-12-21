import { afterEach, expect, it, vi } from 'vitest'
import { fetchPickupRecentHistory, mergePickupMessages, type PickupChatMessage } from '../pickupChat'

function message(messageId: number): PickupChatMessage {
  return { messageId, roomId: 4, senderId: 2, content: `메시지 ${messageId}`, sentAt: new Date(messageId * 1000).toISOString() }
}

function page(start: number, end: number, nextCursor: string) {
  return Response.json({
    success: true, data: {
      items: Array.from({ length: end - start + 1 }, (_, i) => message(end - i)),
      hasNext: true, nextCursor, reservationStatus: 'CONFIRMED', canSend: true,
    },
  })
}

afterEach(() => vi.restoreAllMocks())

it('재접속 시 50개만 가져오며 누락 구간의 다음 커서를 보존한다', async () => {
  const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(page(151, 200, 'cursor+a'))
  const history = await fetchPickupRecentHistory(4, 80, new AbortController().signal)

  expect(fetchMock).toHaveBeenCalledTimes(1)
  expect(fetchMock).toHaveBeenCalledWith('/api/chat-rooms/4/messages?size=50', expect.objectContaining({ credentials: 'include' }))
  expect(history.page.items).toHaveLength(50)
  expect(history.anchorFound).toBe(false)
  expect(history.page.nextCursor).toBe('cursor+a')
})

it('이미 표시한 메시지를 만나면 추가 조회를 멈춘다', async () => {
  const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(page(151, 200, 'older'))
  const history = await fetchPickupRecentHistory(4, 175, new AbortController().signal)
  expect(fetchMock).toHaveBeenCalledTimes(1)
  expect(history.anchorFound).toBe(true)
})

it('서버 이력과 실시간 메시지가 겹치면 ID로 중복을 제거하고 오래된 순으로 정렬한다', () => {
  const result = mergePickupMessages([message(2), message(1)], [message(3), message(2)])
  expect(result.map(({ messageId }) => messageId)).toEqual([1, 2, 3])
})
