import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, expect, it, vi } from 'vitest'
import { useAuthStore } from '../../stores/auth'
import { connectPickupChat } from '../../lib/pickupChatSocket'
import type { PickupChatMessage } from '../../lib/pickupChat'
import ChatView from '../ChatView.vue'

vi.mock('../../lib/pickupChatSocket', () => ({ connectPickupChat: vi.fn() }))

const otherMessage: PickupChatMessage = {
  messageId: 1, roomId: 12, senderId: 21, content: '안녕하세요', sentAt: '2026-12-21T14:30:00+09:00',
}
function room(reservationStatus = 'CONFIRMED', canSend = true) {
  return { roomId: 12, reservationId: 8, reservationStatus, canSend, counterpartName: '한빛약국',
    lastMessage: null, participants: [{ userId: 21, displayId: 'hanbit', profileImageUrl: '/example.jpg' }] }
}

function history(reservationStatus = 'CONFIRMED', canSend = true) {
  return { items: [otherMessage], nextCursor: null, hasNext: false, reservationStatus, canSend }
}

function success(data: unknown) { return Response.json({ success: true, data }) }

async function mountChat() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/chat/:id', component: ChatView },
      { path: '/chat', component: { template: '<div />' } },
      { path: '/reservations/:id', component: { template: '<div />' } },
      { path: '/reservations', component: { template: '<div />' } },
    ],
  })
  const pinia = createPinia()
  const auth = useAuthStore(pinia)
  auth.$patch({ user: { id: 10, loginId: 'demo', nickname: '데모', role: 'CONSUMER', regionCode: '1' } })
  await router.push('/chat/8')
  const wrapper = mount(ChatView, { global: { plugins: [pinia, router] } })
  await flushPromises()
  return wrapper
}

afterEach(() => { vi.restoreAllMocks(); vi.mocked(connectPickupChat).mockReset() })

it('프로필과 전송 시각을 표시하고, 서버가 보낸 메시지로 전송을 확정한다', async () => {
  vi.spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(success(room())).mockResolvedValueOnce(success(history()))
  const socket = { send: vi.fn(), close: vi.fn() }
  vi.mocked(connectPickupChat).mockReturnValue(socket)
  const wrapper = await mountChat()
  const handlers = vi.mocked(connectPickupChat).mock.calls[0]![1]
  handlers.ready()
  await flushPromises()

  expect(wrapper.text()).toContain('hanbit')
  expect(wrapper.get('img').attributes('src')).toBe('/example.jpg')
  expect(wrapper.get('time').text()).toBe('오후 2:30')
  await wrapper.get('input').setValue('픽업 문의')
  await wrapper.get('form').trigger('submit')
  expect(socket.send).toHaveBeenCalledWith('픽업 문의')
  expect(wrapper.find('.mine').exists()).toBe(false)

  const delivered = { ...otherMessage, senderId: 10, content: '픽업 문의', messageId: 2 }
  handlers.message(delivered)
  handlers.message(delivered)
  await flushPromises()
  expect(wrapper.findAll('.mine')).toHaveLength(1)
  expect(wrapper.get('input').element.value).toBe('')
  wrapper.unmount()
  expect(socket.close).toHaveBeenCalled()
})

it.each(['CANCELLED', 'COMPLETED'])('종료된 예약 %s의 이력은 보이되 소켓과 입력은 잠근다', async status => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(success(room(status, false)))
    .mockResolvedValueOnce(success(history(status, false)))
  const wrapper = await mountChat()
  expect(wrapper.text()).toContain('안녕하세요')
  expect(wrapper.find('input').exists()).toBe(false)
  expect(wrapper.find('button[type=submit]').exists()).toBe(false)
  expect(connectPickupChat).not.toHaveBeenCalled()
  wrapper.unmount()
})

it('접근 권한이 없으면 이력 조회나 구독을 시작하지 않는다', async () => {
  const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(Response.json({}, { status: 403 }))
  const wrapper = await mountChat()
  expect(wrapper.text()).toContain('접근할 권한이 없어요')
  expect(fetchMock).toHaveBeenCalledTimes(1)
  expect(connectPickupChat).not.toHaveBeenCalled()
  wrapper.unmount()
})

it('전송이 거부되면 예약 상태를 재조회하고 읽기 전용으로 바뀐다', async () => {
  const fetchMock = vi.spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(success(room())).mockResolvedValueOnce(success(history()))
    .mockResolvedValueOnce(success(room('CANCELLED', false)))
  const socket = { send: vi.fn(), close: vi.fn() }
  vi.mocked(connectPickupChat).mockReturnValue(socket)
  const wrapper = await mountChat()
  const handlers = vi.mocked(connectPickupChat).mock.calls[0]![1]
  handlers.ready()
  await flushPromises()
  await wrapper.get('input').setValue('유지할 내용')
  await wrapper.get('form').trigger('submit')

  handlers.rejected('예약 취소')
  await flushPromises()

  expect(fetchMock).toHaveBeenLastCalledWith('/api/reservations/8/chat-room', expect.anything())
  expect(wrapper.find('input').exists()).toBe(false)
  expect(wrapper.text()).toContain('취소된 예약으로 더 이상 메시지를 보낼 수 없습니다.')
  expect(socket.close).toHaveBeenCalled()
  wrapper.unmount()
})

it('메모 알림이 연속되면 마지막 조회 결과만 반영하고 말풍선을 추가하지 않는다', async () => {
  let resolveEarlier: (response: Response) => void = () => {}
  const earlier = new Promise<Response>(resolve => { resolveEarlier = resolve })
  const fetchMock = vi.spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(success({ ...room(), requestMemo: '기존 요청' }))
    .mockResolvedValueOnce(success(history()))
    .mockReturnValueOnce(earlier)
    .mockResolvedValueOnce(success({ ...room(), requestMemo: '최신 요청', canEditRequestMemo: false }))
  vi.mocked(connectPickupChat).mockReturnValue({ send: vi.fn(), close: vi.fn() })
  const wrapper = await mountChat()
  const handlers = vi.mocked(connectPickupChat).mock.calls[0]![1]
  handlers.ready()
  await flushPromises()

  handlers.requestMemoChanged({ roomId: 12, reservationId: 99 })
  expect(fetchMock).toHaveBeenCalledTimes(2)
  handlers.requestMemoChanged({ roomId: 12, reservationId: 8 })
  handlers.requestMemoChanged({ roomId: 12, reservationId: 8 })
  expect(fetchMock.mock.calls[2]?.[1]?.signal?.aborted).toBe(true)
  await flushPromises()
  resolveEarlier(success({ ...room(), requestMemo: '이전 조회 결과' }))
  await flushPromises()

  expect(wrapper.get('.memo-text').text()).toBe('최신 요청')
  expect(wrapper.findAll('.bubble')).toHaveLength(1)
  expect(wrapper.text()).not.toContain('이전 조회 결과')
  wrapper.unmount()
})

it('재접속 시 방 상세와 50건 이력을 각각 한 번 조회한다', async () => {
  const fetchMock = vi.spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(success(room()))
    .mockResolvedValueOnce(success(history()))
    .mockResolvedValueOnce(success({ ...room(), requestMemo: '연결이 끊긴 동안 추가된 요청' }))
    .mockResolvedValueOnce(success(history()))
  const socket = { send: vi.fn(), close: vi.fn() }
  vi.mocked(connectPickupChat).mockReturnValue(socket)
  const wrapper = await mountChat()
  const handlers = vi.mocked(connectPickupChat).mock.calls[0]![1]
  handlers.ready()
  await flushPromises()
  handlers.closed()
  handlers.ready()
  await flushPromises()

  expect(fetchMock.mock.calls.slice(2).map(([path]) => path)).toEqual([
    '/api/reservations/8/chat-room',
    '/api/chat-rooms/12/messages?size=50',
  ])
  expect(wrapper.get('.memo-text').text()).toBe('연결이 끊긴 동안 추가된 요청')
  wrapper.unmount()
  handlers.requestMemoChanged({ roomId: 12, reservationId: 8 })
  expect(fetchMock).toHaveBeenCalledTimes(4)
  expect(socket.close).toHaveBeenCalled()
})
