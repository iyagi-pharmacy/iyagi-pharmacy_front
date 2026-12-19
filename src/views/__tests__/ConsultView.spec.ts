import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, expect, it, vi } from 'vitest'
import ConsultView from '../ConsultView.vue'

async function openConsult(url: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/consult', name: 'consult', component: ConsultView },
      { path: '/:pathMatch(.*)*', component: {} },
    ],
  })
  await router.push(url)

  const view = mount(ConsultView, {
    global: {
      plugins: [router],
      // 상담방 생성 테스트에서는 사이드바를 대체해 목록 GET 요청을 분리한다.
      stubs: { ConversationList: true },
    },
  })
  await flushPromises()
  // 유형을 고른 뒤 URL 변경이 화면에 반영될 때까지 기다린다.
  async function selectSymptom() {
    await view.get('.consult-sidebar button').trigger('click')
    await flushPromises()
  }

  return { router, view, selectSymptom }
}

afterEach(() => vi.unstubAllGlobals())

function csrfResponse() {
  return Response.json({ data: { token: 'test-token' } })
}

function acceptedMessageResponse(messageId: number, text: string) {
  // 서버가 질문을 저장한 뒤 돌려주는 202 응답을 재현한다.
  return Response.json(
    {
      jobId: messageId,
      message: {
        messageId,
        role: 'USER',
        text,
        createdAt: '2026-12-19T20:00:00+09:00',
      },
    },
    { status: 202 },
  )
}

it('생성 실패 후 입력을 유지하고 재시도에서 받은 ID로 이동한다', async () => {
  const fetchMock = vi
    .fn()
    // 첫 시도: 방 생성 실패
    .mockResolvedValueOnce(csrfResponse())
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    // 재시도: 방 12 생성 성공
    .mockResolvedValueOnce(csrfResponse())
    .mockResolvedValueOnce(Response.json({ conversationId: 12 }, { status: 201 }))
    // 방 12에 수정한 질문 접수
    .mockResolvedValueOnce(csrfResponse())
    .mockResolvedValueOnce(acceptedMessageResponse(1, '수정한 질문'))
    // 같은 방에 후속 질문 접수
    .mockResolvedValueOnce(csrfResponse())
    .mockResolvedValueOnce(acceptedMessageResponse(2, '후속 질문'))
  vi.stubGlobal('fetch', fetchMock)

  const { router, view, selectSymptom } = await openConsult('/consult?q=처음질문')
  await selectSymptom()
  const input = view.get<HTMLInputElement>('#consult-message')

  // 첫 생성 요청이 실패하면 질문은 입력창에 남는다.
  await view.get('form').trigger('submit')
  await flushPromises()
  expect(input.element.value).toBe('처음질문')
  expect(view.find('.message.user').exists()).toBe(false)
  expect(view.get('[role="alert"]').text()).toContain('상담방을 만들지 못했어요')

  // 재시도에 성공하면 수정한 질문만 말풍선에 표시한다.
  await input.setValue('수정한 질문')
  await view.get('[role="alert"] button').trigger('click')
  await flushPromises()
  expect(router.currentRoute.value.query).toEqual({ conversationId: '12' })
  expect(input.element.value).toBe('')
  expect(view.findAll('.message.user').map((message) => message.text())).toEqual(['수정한 질문'])

  await input.setValue('후속 질문')
  await view.get('form').trigger('submit')
  await flushPromises() // 메시지 접수와 말풍선 반영까지 기다린다.

  expect(view.findAll('.message.user').map((message) => message.text())).toEqual([
    '수정한 질문',
    '후속 질문',
  ])

  // CSRF 조회는 빼고, 실제 POST가 어느 방으로 갔는지 순서대로 확인한다.
  const postUrls = fetchMock.mock.calls
    .filter(([, options]) => options?.method === 'POST')
    .map(([url]) => url)

  expect(postUrls).toEqual([
    '/api/v1/ai/conversations', // 첫 생성 시도 실패
    '/api/v1/ai/conversations', // 재시도 성공
    '/api/v1/ai/conversations/12/messages', // 수정한 질문
    '/api/v1/ai/conversations/12/messages', // 후속 질문
  ])
})

it('유형 선택과 빈 입력은 방을 만들지 않고 첫 전송 중에는 중복 생성을 막는다', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(csrfResponse())
    .mockReturnValueOnce(new Promise(() => {}))
  vi.stubGlobal('fetch', fetchMock)

  const { view, selectSymptom } = await openConsult('/consult')
  expect(view.find('button.active').exists()).toBe(false)
  expect(view.find('form').exists()).toBe(false)
  expect(view.get('h2').text()).toBe('상담 유형을 선택해 주세요')

  await selectSymptom()
  await view.get('form').trigger('submit')
  expect(fetchMock).not.toHaveBeenCalled()

  // 생성 응답을 대기하는 동안 두 번 전송해도 CSRF 조회와 방 생성만 호출한다.
  await view.get('#consult-message').setValue('첫 질문')
  await view.get('form').trigger('submit')
  await view.get('form').trigger('submit')
  await flushPromises()
  expect(fetchMock).toHaveBeenCalledTimes(2)
  expect(view.get('.send').attributes('disabled')).toBeDefined()
})

it('기존 방 주소를 열면 해당 방의 상세만 조회한다', async () => {
  const detail = {
    conversationId: 12,
    mode: 'SYMPTOM',
    updatedAt: '2026-12-19T10:00:00+09:00',
    messages: [],
    results: [],
  }
  const fetchMock = vi.fn().mockResolvedValueOnce(Response.json(detail))
  vi.stubGlobal('fetch', fetchMock)

  await openConsult('/consult?conversationId=12')

  expect(fetchMock).toHaveBeenCalledTimes(1)
  const [url, options] = fetchMock.mock.calls[0]!
  expect(url).toBe('/api/v1/ai/conversations/12')
  expect(options.method ?? 'GET').toBe('GET')
})

it.each(['/consult?mode=photo', '/consult?mode=interaction'])(
  '%s 진입 시 증상 상담방을 생성하지 않는다',
  async (url) => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    await openConsult(url)
    expect(fetchMock).not.toHaveBeenCalled()
  },
)
