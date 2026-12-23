import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import ConsultView from '../ConsultView.vue'
import DrugDetailView from '../DrugDetailView.vue'

class TestEventSource extends EventTarget {
  static connections: TestEventSource[] = []
  close = vi.fn()

  constructor(readonly url: string) {
    super()
    TestEventSource.connections.push(this)
  }
}

beforeEach(() => {
  TestEventSource.connections = []
  vi.stubGlobal('EventSource', TestEventSource)
})

function historyResponse(id: number, entries: [string, string, number?][]) {
  return Response.json({
    conversationId: id,
    mode: 'SYMPTOM',
    messages: entries.map(([role, text, jobId], index) => ({
      messageId: index + 1,
      role,
      text,
      jobId,
    })),
    results: [],
  })
}

async function openConsult(url: string, showSidebar = false) {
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
      stubs: { ConversationList: !showSidebar },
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
    .mockResolvedValueOnce(historyResponse(12, [['USER', '수정한 질문']]))
    .mockResolvedValueOnce(
      historyResponse(12, [
        ['USER', '수정한 질문'],
        ['ASSISTANT', '첫 답변', 1],
      ]),
    )
    // 같은 방에 후속 질문 접수
    .mockResolvedValueOnce(csrfResponse())
    .mockResolvedValueOnce(acceptedMessageResponse(3, '후속 질문'))
    .mockResolvedValueOnce(
      historyResponse(12, [
        ['USER', '수정한 질문'],
        ['ASSISTANT', '첫 답변', 1],
        ['USER', '후속 질문'],
      ]),
    )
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

  TestEventSource.connections[0]!.dispatchEvent(
    new MessageEvent('done', { data: JSON.stringify({ jobId: 1 }) }),
  )
  await flushPromises()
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

it.each(['symptom', 'photo', 'interaction'])('%s 상담에 AI 프로필과 입력창 안내를 표시한다', async mode => {
  const { view } = await openConsult('/consult?mode=' + mode)
  const profile = view.get('.ai-profile')
  expect(profile.text()).toBe('이약이 AI')
  expect(view.get('.message.ai').attributes('aria-labelledby')).toBe(profile.attributes('id'))
  expect(view.get('.chat-input .consult-notice').text()).toContain('의사 또는 약사와 상담해 주세요.')
  view.unmount()
})

it('연결 또는 답변 완료 시 서버 이력을 갱신하고 중복 말풍선을 만들지 않는다', async () => {
  const history: [string, string][] = [['USER', '첫 질문']]
  const fetchMock = vi.fn(() => Promise.resolve(historyResponse(12, history)))
  vi.stubGlobal('fetch', fetchMock)
  const { view } = await openConsult('/consult?conversationId=12')
  const stream = TestEventSource.connections[0]!
  expect(stream.url).toBe('/api/v1/ai/conversations/12/events')

  // 연결 직전에 저장되어 완료 이벤트를 놓친 답변도 표시한다.
  history.push(['ASSISTANT', '첫 답변'])
  stream.dispatchEvent(new Event('open'))
  await flushPromises()
  expect(view.get('.message.ai').text()).toBe('첫 답변')

  history.push(['USER', '후속 질문'], ['ASSISTANT', '다음 답변'])
  stream.dispatchEvent(new Event('done'))
  await flushPromises()
  expect(view.findAll('.ai-profile + .message.ai')).toHaveLength(2)
  expect(view.find('.ai-profile + .message.user').exists()).toBe(false)
  expect(view.findAll('.consult-notice')).toHaveLength(1)
  stream.dispatchEvent(new Event('done'))
  await flushPromises()
  expect(view.findAll('.message').map((item) => item.text())).toEqual(
    history.map(([, text]) => text),
  )
})

it('방을 이동하면 이전 구독과 진행 중인 답변 조회를 정리한다', async () => {
  let finishRefresh!: (response: Response) => void
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(historyResponse(12, []))
    .mockReturnValueOnce(
      new Promise<Response>((resolve) => {
        finishRefresh = resolve
      }),
    )
    .mockResolvedValueOnce(historyResponse(13, [['USER', '다른 방 질문']]))
  vi.stubGlobal('fetch', fetchMock)
  const { router, view } = await openConsult('/consult?conversationId=12')
  const stream = TestEventSource.connections[0]!
  stream.dispatchEvent(new Event('done'))
  const signal = fetchMock.mock.calls[1]![1].signal
  await router.push('/consult?conversationId=13')
  await flushPromises()
  expect(stream.close).toHaveBeenCalledOnce()
  expect(signal.aborted).toBe(true)

  finishRefresh(historyResponse(12, [['ASSISTANT', '이전 방 답변']]))
  await flushPromises()
  expect(view.findAll('.message').map((item) => item.text())).toEqual(['다른 방 질문'])
})

it('질문 접수가 실패하면 입력을 유지하고 같은 방에 다시 전송한다', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(historyResponse(12, []))
    .mockResolvedValueOnce(csrfResponse())
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(csrfResponse())
    .mockResolvedValueOnce(acceptedMessageResponse(1, '재시도 질문'))
    .mockResolvedValueOnce(historyResponse(12, [['USER', '재시도 질문']]))
  vi.stubGlobal('fetch', fetchMock)
  const { view } = await openConsult('/consult?conversationId=12')
  const input = view.get<HTMLInputElement>('#consult-message')
  await input.setValue('재시도 질문')
  await view.get('form').trigger('submit')
  await flushPromises()
  expect(input.element.value).toBe('재시도 질문')
  expect(view.findAll('.message.user')).toHaveLength(0)
  await view.get('[role="alert"] button').trigger('click')
  await flushPromises()
  expect(input.element.value).toBe('')
  expect(view.findAll('.message.user').map((item) => item.text())).toEqual(['재시도 질문'])
  expect(
    fetchMock.mock.calls.filter(([url]) => url === '/api/v1/ai/conversations/12/messages'),
  ).toHaveLength(2)
})

function emitReply(stream: TestEventSource, type: string, jobId: number, fields = {}) {
  stream.dispatchEvent(new MessageEvent(type, { data: JSON.stringify({ jobId, ...fields }) }))
}

it('두 질문의 조각과 카드를 해당 답변에 표시하고 재진입하면 저장 순서로 한 번씩 복원한다', async () => {
  const history: [string, string, number?][] = []
  let accept!: (response: Response) => void
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, options: RequestInit) => {
      if (url.endsWith('/csrf')) return Promise.resolve(csrfResponse())
      if (options.method === 'POST')
        return new Promise<Response>((resolve) => {
          accept = resolve
        })
      return Promise.resolve(historyResponse(12, history))
    }),
  )
  const { view, router } = await openConsult('/consult?conversationId=12')
  const stream = TestEventSource.connections[0]!
  for (const [index, question] of ['첫 질문', '후속 질문'].entries()) {
    const id = index * 2 + 1
    const jobId = id + 10 // 질문 ID와 작업 ID의 연결은 202 응답에서 읽어야 한다.
    await view.get('#consult-message').setValue(question)
    await view.get('form').trigger('submit')
    await flushPromises()
    emitReply(stream, 'delta', jobId, { text: '질문을 받았어요. ' })
    accept(
      Response.json(
        { jobId, message: { messageId: id, role: 'USER', text: question } },
        { status: 202 },
      ),
    )
    // 접수 직후의 상세 조회가 아직 질문을 포함하지 않아도 먼저 받은 조각을 유지한다.
    await flushPromises()
    expect(view.findAll('.message.ai p').at(-1)?.text()).toBe('질문을 받았어요.')
    expect(view.get('.send').attributes('disabled')).toBeDefined()
    emitReply(stream, 'delta', jobId, { text: '테스트 답변이에요.' })
    emitReply(stream, 'result', jobId, {
      cards: [{ title: question + ' 카드', description: '테스트 결과' }],
    })
    await flushPromises()
    const answer = '질문을 받았어요. 테스트 답변이에요.'
    const bubble = view.findAll('.message.ai').at(-1)!
    expect(bubble.get('p').text()).toBe(answer)
    expect(bubble.get('.result-card strong').text()).toBe(question + ' 카드')
    history.push(['USER', question, jobId], ['ASSISTANT', answer, jobId])
    emitReply(stream, 'done', jobId)
    await flushPromises()
    expect(view.get('.send').attributes('disabled')).toBeDefined()
    await view.get('#consult-message').setValue('후속 질문')
    expect(view.get('.send').attributes('disabled')).toBeUndefined()
    expect(view.findAll('.message p').map((row) => row.text())).toEqual(
      history.map(([, text]) => text),
    )
  }
  await router.push('/consult')
  await flushPromises()
  await router.push('/consult?conversationId=12')
  await flushPromises()
  expect(view.findAll('.message p').map((row) => row.text())).toEqual(
    history.map(([, text]) => text),
  )
})

it('작업 오류는 해당 답변에 표시하고 연결이 끊기면 상세를 다시 조회한다', async () => {
  const history: [string, string][] = [['USER', '질문']]
  const fetchMock = vi.fn((url: string) =>
    Promise.resolve(historyResponse(url.endsWith('/13') ? 13 : 12, history)),
  )
  vi.stubGlobal('fetch', fetchMock)
  const { view, router } = await openConsult('/consult?conversationId=12')
  const stream = TestEventSource.connections[0]!
  emitReply(stream, 'delta', 1, { text: '작성 중인 답변' })
  emitReply(stream, 'error', 1, { code: 'AI_JOB_FAILED', message: '요청을 처리하지 못했습니다.' })
  await flushPromises()
  expect(view.get('.message.ai [role="alert"]').text()).toBe('요청을 처리하지 못했습니다.')
  expect(view.get('.send').attributes('disabled')).toBeDefined()
  await view.get('#consult-message').setValue('후속 질문')
  expect(view.get('.send').attributes('disabled')).toBeUndefined()
  stream.dispatchEvent(new Event('error'))
  await flushPromises()
  expect(fetchMock).toHaveBeenCalledTimes(2)
  expect(view.text()).toContain('실시간 연결이 끊겼어요.')
  history.splice(0, history.length, ['USER', '새 방 질문'])
  await router.push('/consult?conversationId=13')
  await flushPromises()
  emitReply(stream, 'delta', 1, { text: '늦게 도착한 답변' })
  emitReply(stream, 'error', 1, { message: '이전 방 오류' })
  emitReply(stream, 'done', 1)
  await flushPromises()
  expect(view.findAll('.message').map((row) => row.text())).toEqual(['새 방 질문'])
  expect(fetchMock).toHaveBeenCalledTimes(3)
  const currentStream = TestEventSource.connections.at(-1)!
  view.unmount()
  expect(currentStream.close).toHaveBeenCalledOnce()
})

it('방 전환과 뒤로 가기에서 목록·입력창을 유지하고 늦은 상세 응답을 무시한다', async () => {
  let finishSecond!: (response: Response) => void
  const listUrl = '/api/v1/ai/conversations'
  const fetchMock = vi.fn((url: string | URL) => {
    const path = new URL(url, window.location.origin).pathname
    if (path === listUrl) {
      return Promise.resolve(
        Response.json({
          items: [12, 13].map((conversationId) => ({
            conversationId,
            mode: 'SYMPTOM',
            updatedAt: '2026-12-21T10:00:00Z',
          })),
          nextCursor: null,
        }),
      )
    }
    if (path === listUrl + '/12')
      return Promise.resolve(historyResponse(12, [['USER', 'A방 질문']]))
    if (path === listUrl + '/13')
      return new Promise<Response>((resolve) => {
        finishSecond = resolve
      })
    throw new Error('예상하지 않은 요청 ' + path)
  })
  vi.stubGlobal('fetch', fetchMock)
  const { router, view } = await openConsult('/consult?conversationId=12', true)
  const sidebar = view.get('.conversation-list').element
  const input = view.get('#consult-message').element
  const second = view.get('.conversation-row[href$="conversationId=13"]')
  await second.trigger('click')
  await flushPromises()
  expect(second.attributes('aria-current')).toBe('page')
  expect(view.get('.conversation-list').element).toBe(sidebar)
  expect(view.get('#consult-message').element).toBe(input)
  expect(view.get('.send').attributes('disabled')).toBeDefined()
  expect(view.get('.messages').text()).toContain('불러오는 중')
  expect(view.text()).not.toContain('A방 질문')
  await view.get('form').trigger('submit')
  router.back()
  await flushPromises()
  finishSecond(historyResponse(13, [['USER', 'B방 질문']]))
  await flushPromises()
  expect(view.get('.conversation-row[aria-current="page"]').text()).toContain('#12')
  expect(view.get('.message').text()).toBe('A방 질문')
  expect(view.get('#consult-message').element).toBe(input)
  expect(view.get('.send').attributes('disabled')).toBeDefined()
  await view.get('#consult-message').setValue('후속 질문')
  expect(view.get('.send').attributes('disabled')).toBeUndefined()
  expect(
    fetchMock.mock.calls.map(([url]) => new URL(url, window.location.origin).pathname),
  ).toEqual(expect.arrayContaining([listUrl, listUrl + '/12', listUrl + '/13']))
  expect(fetchMock).toHaveBeenCalledTimes(4) // 목록 1회, 상세 A → B → A
})

it.each([1, 2])('재진입 후 작업 %i가 먼저 완료돼도 작업 ID로 답변을 연결한다', async (first) => {
  const history: [string, string, number?][] = [['USER', '첫 질문', 1]]
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, options: RequestInit) => {
      if (url.endsWith('/csrf')) return csrfResponse()
      if (options.method === 'POST') {
        history.push(['USER', '후속 질문', 2])
        return acceptedMessageResponse(2, '후속 질문')
      }
      return historyResponse(12, history)
    }),
  )
  const { view } = await openConsult('/consult?conversationId=12')
  await view.get('#consult-message').setValue('후속 질문')
  await view.get('form').trigger('submit')
  await flushPromises()
  const stream = TestEventSource.connections[0]!
  for (const jobId of [first, 3 - first]) {
    history.push(['ASSISTANT', jobId === 1 ? '첫 답변' : '후속 답변', jobId])
    emitReply(stream, 'done', jobId)
    await flushPromises()
  }
  expect(view.findAll('.message p').map((row) => row.text())).toEqual([
    '첫 질문',
    '첫 답변',
    '후속 질문',
    '후속 답변',
  ])
})

it('세 번째 질문의 완료 이벤트를 놓쳐도 저장된 답변을 복원하고 입력을 다시 허용한다', async () => {
  const history: [string, string, number?][] = [
    ['USER', '첫 질문', 1], ['ASSISTANT', '첫 답변', 1],
    ['USER', '둘째 질문', 3], ['ASSISTANT', '둘째 답변', 3],
  ]
  const fetchMock = vi.fn(async (url: string, options: RequestInit) => {
    if (url.endsWith('/csrf')) return csrfResponse()
    if (options.method === 'POST') {
      history.push(['USER', '셋째 질문', 5])
      return acceptedMessageResponse(5, '셋째 질문')
    }
    return historyResponse(12, history)
  })
  vi.stubGlobal('fetch', fetchMock)
  const { view } = await openConsult('/consult?conversationId=12')
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  try {
    await view.get('#consult-message').setValue('셋째 질문')
    await view.get('form').trigger('submit')
    await flushPromises()
    expect(view.text()).toContain('답변 작성 중')
    expect(view.get('.waiting [aria-hidden="true"]').text()).toBe('답변 작성 중…')
    history.push(['ASSISTANT', '셋째 답변', 5])
    await vi.advanceTimersByTimeAsync(5000)
    await flushPromises()
    expect(view.text()).toContain('셋째 답변')
    expect(view.get('.send').attributes('disabled')).toBeDefined()
    await view.get('#consult-message').setValue('후속 질문')
    expect(view.get('.send').attributes('disabled')).toBeUndefined()
    const count = fetchMock.mock.calls.length
    await vi.advanceTimersByTimeAsync(10000)
    expect(fetchMock.mock.calls.length).toBe(count)
  } finally {
    view.unmount()
    vi.useRealTimers()
  }
})

it('실패 이벤트를 받지 못해도 방을 다시 열면 저장된 실패 상태를 표시한다', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({
    conversationId: 12, mode: 'SYMPTOM', results: [],
    messages: [{ messageId: 1, role: 'USER', jobId: 1, text: '질문', replyErrorCode: 'AI_JOB_FAILED' }],
  })))
  const { view } = await openConsult('/consult?conversationId=12')
  expect(view.get('.message.ai [role="alert"]').text()).toBe('요청을 처리하지 못했습니다.')
  expect(view.get('.send').attributes('disabled')).toBeDefined()
  await view.get('#consult-message').setValue('후속 질문')
  expect(view.get('.send').attributes('disabled')).toBeUndefined()
  view.unmount()
})

it('실시간 카드와 복원한 카드에서 품목별 상세 링크와 출처를 구분한다', async () => {
  const cards = [
    { productId: 71, title: '첫 품목', description: '첫 설명' },
    { productId: 84, title: '둘째 품목', description: '둘째 설명' },
    { productId: null, title: 'ID 없는 품목', description: '설명' },
    { title: '이전 품목', description: '이전 설명' },
  ].map(card => ({ ...card, sourceName: '공식 출처', sourceUrl: 'https://nedrug.mfds.go.kr/' }))
  const messages = [{ messageId: 1, jobId: 1, role: 'USER', text: '후보 질문' }]
  let saved = false
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({
    conversationId: 12, mode: 'SYMPTOM', messages, results: saved ? cards.map(card => ({ ...card, messageId: 2 })) : [],
  })))
  const { router, view } = await openConsult('/consult?conversationId=12')
  emitReply(TestEventSource.connections[0]!, 'result', 1, { cards })
  await flushPromises()
  function checkLinks() {
    const rows = view.findAll('.result-card')
    expect(rows).toHaveLength(4)
    expect(rows.map(row => row.findAll('a[href^="/drugs/"]')[0]?.attributes('href'))).toEqual([
      '/drugs/71?conversationId=12', '/drugs/84?conversationId=12', undefined, undefined,
    ])
    for (const row of rows) expect(row.get('a[href^="https:"]').text()).toBe('공식 출처')
  }
  checkLinks()
  await router.push('/consult')
  await flushPromises()
  saved = true
  messages.push({ messageId: 2, jobId: 1, role: 'ASSISTANT', text: '후보 답변' })
  await router.push('/consult?conversationId=12')
  await flushPromises()
  checkLinks()
})

it('허용한 사진만 미리 보고 교체 실패 시 기존 사진을 유지하며 삭제 후 전송을 막는다', async () => {
  const createPreview = vi.fn((file: File) => 'blob:' + file.name)
  const revokePreview = vi.fn()
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL = createPreview
    static revokeObjectURL = revokePreview
  })
  const { view } = await openConsult('/consult?mode=photo')
  const picker = view.get<HTMLInputElement>('.chat-input #consult-photo')
  const openPicker = vi.spyOn(picker.element, 'click')
  expect(view.find('.chat-input [aria-label="사진 첨부"] svg').exists()).toBe(true)
  await view.get('.camera').trigger('click')
  expect(openPicker).toHaveBeenCalledOnce()
  async function choose(file: File) {
    Object.defineProperty(picker.element, 'files', { configurable: true, value: [file] })
    await picker.trigger('change')
  }

  for (const [name, type] of [
    ['first.JPG', 'image/jpeg'], ['second.jpeg', 'image/jpeg'],
    ['third.png', 'image/png'], ['last.webp', 'image/webp'],
  ] as const) {
    await choose(new File(['photo'], name, { type }))
    expect(view.get('.chat-input .photo-preview').attributes('src')).toBe('blob:' + name)
  }
  expect(revokePreview).toHaveBeenCalledTimes(3)
  await view.get('[aria-label="사진 교체"]').trigger('click')
  expect(openPicker).toHaveBeenCalledTimes(2)
  await picker.trigger('cancel')
  expect(view.get('.chat-input .photo-name').text()).toBe('last.webp')

  const oversized = new File([], 'large.png', { type: 'image/png' })
  Object.defineProperty(oversized, 'size', { value: 10 * 1024 * 1024 + 1 })
  for (const [file, notice] of [
    [new File([], 'invalid.gif', { type: 'image/gif' }), '형식'],
    [new File([], 'invalid.png', { type: 'image/gif' }), '형식'],
    [oversized, '10MB'],
  ] as const) {
    await choose(file)
    expect(view.get('[role="alert"]').text()).toContain(notice)
    expect(view.get('.chat-input .photo-preview').attributes('src')).toBe('blob:last.webp')
    expect(view.get('.chat-input .photo-name').text()).toBe('last.webp')
  }
  expect(view.get('.send').attributes('disabled')).toBeUndefined()
  await view.get('button[aria-label="last.webp 삭제"]').trigger('click')
  expect(view.find('.photo-preview').exists()).toBe(false)
  expect(view.find('[role="alert"]').exists()).toBe(false)
  expect(view.get('.send').attributes('disabled')).toBeDefined()
  expect(revokePreview).toHaveBeenCalledWith('blob:last.webp')
  view.unmount()
})

it.each([['pill.JPG', 'image/jpeg'], ['pill.webp', 'image/webp']])('%s 사진 접수 실패 후 같은 전송 키로 재시도하고 텍스트 질문을 이어간다', async (name, mimeType) => {
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL = () => 'blob:photo'
    static revokeObjectURL = vi.fn()
  })
  const file = new File(['image'], name, { type: mimeType })
  const messages: Record<string, unknown>[] = []
  const requests: string[] = []
  const fetchMock = vi.fn(async (url: string | URL, options: RequestInit = {}) => {
    const path = String(url).replace(window.location.origin, '')
    if (path === '/api/auth/csrf') return csrfResponse()
    requests.push(path)
    if (path === '/api/v1/ai/conversations') {
      expect(JSON.parse(String(options.body))).toEqual({ mode: 'PHOTO' })
      return Response.json({ conversationId: 12 })
    }
    if (path === '/api/v1/files/upload-requests') {
      expect(JSON.parse(String(options.body))).toEqual({
        purpose: 'AI_CONSULTATION_PHOTO', mimeType, sizeBytes: file.size,
      })
      return Response.json({ fileId: 25, uploadUrl: '/api/v1/files/25/content?signature=test' })
    }
    if (path === '/api/v1/files/25/content?signature=test') {
      expect(options.method).toBe('PUT')
      expect(options.body).toBe(file)
      return new Response(null, { status: 204 })
    }
    if (path === '/api/v1/files/25/complete') return Response.json({ fileId: 25, status: 'VERIFIED' })
    if (path === '/api/v1/ai/conversations/12/messages') {
      messages.push(JSON.parse(String(options.body)))
      if (messages.length === 1) throw new TypeError('connection lost')
      return acceptedMessageResponse(messages.length - 1, '사진 속 의약품 후보를 찾아주세요.')
    }
    return historyResponse(12, [])
  })
  vi.stubGlobal('fetch', fetchMock)
  const { view, router } = await openConsult('/consult?mode=photo')
  await view.get('#consult-message').setValue('첫 질문')
  await view.get('form').trigger('submit')
  expect(fetchMock).not.toHaveBeenCalled()
  await view.get('#consult-message').setValue('')
  const picker = view.get('#consult-photo')
  Object.defineProperty(picker.element, 'files', { value: [file] })
  await picker.trigger('change')
  await view.get('form').trigger('submit')
  await flushPromises()
  expect(view.find('.photo-preview').exists()).toBe(true)
  expect(router.currentRoute.value.query.conversationId).toBe('12')
  await view.get('[role="alert"] button').trigger('click')
  await flushPromises()
  expect(requests).toEqual([
    '/api/v1/ai/conversations', '/api/v1/files/upload-requests',
    '/api/v1/files/25/content?signature=test', '/api/v1/files/25/complete',
    '/api/v1/ai/conversations/12/messages', '/api/v1/ai/conversations/12/messages',
    '/api/v1/ai/conversations/12',
  ])
  expect(messages[0]).toEqual({ mode: 'PHOTO', fileId: 25, text: '', clientMessageId: expect.any(String) })
  expect(messages[1]).toEqual(messages[0])
  expect(view.find('.photo-preview').exists()).toBe(false)
  const stream = TestEventSource.connections[0]!
  expect(view.text()).toContain('사진 분석 중')
  expect(view.get('.waiting [aria-hidden="true"]').text()).toBe('사진 분석 중…')
  expect(view.get('.message.user .sent-photo').attributes('src')).toBe('blob:photo')
  emitReply(stream, 'error', 1, { message: '사진 분석 실패' })
  await flushPromises()
  expect(view.get('.message.ai [role="alert"]').text()).toBe('사진 분석 실패')
  await view.get('.message.ai button').trigger('click')
  await flushPromises()
  expect(messages[2]).toMatchObject({ mode: 'PHOTO', fileId: 25 })
  expect(messages[2]?.clientMessageId).not.toBe(messages[1]?.clientMessageId)
  emitReply(stream, 'result', 2, { cards: [] })
  emitReply(stream, 'done', 2)
  await flushPromises()
  expect(view.text()).toContain('식별 후보가 없어요')
  expect(view.get('.message.ai button').text()).toBe('사진 다시 첨부')
  await view.get('#consult-message').setValue('어느 면을 찍을까요?')
  expect(view.get('.send').attributes('disabled')).toBeUndefined()
  await view.get('form').trigger('submit')
  await flushPromises()
  expect(messages[3]).toEqual({ mode: 'PHOTO', text: '어느 면을 찍을까요?', clientMessageId: expect.any(String) })
  expect(requests.filter(path => path.includes('/files/'))).toHaveLength(3)
  view.unmount()
})

it.each(['취소', '제거'])('기존 증상 상담에서 첨부 %s 후 같은 방에 증상 질문을 보낸다', async (action) => {
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL = () => 'blob:preview'
    static revokeObjectURL = vi.fn()
  })
  const sent: unknown[] = []
  vi.stubGlobal('fetch', vi.fn(async (url: string, options: RequestInit = {}) => {
    if (url === '/api/auth/csrf') return csrfResponse()
    if (url === '/api/v1/ai/conversations/12/messages') {
      sent.push(JSON.parse(String(options.body)))
      return acceptedMessageResponse(1, '후속 질문')
    }
    return Response.json({ conversationId: 12, mode: 'SYMPTOM', results: [], messages: [] })
  }))
  const { view } = await openConsult('/consult?conversationId=12')
  await view.get('#consult-message').setValue('후속 질문')
  await view.get('button[aria-label="사진 첨부"]').trigger('click')
  const picker = view.get('#consult-photo')
  if (action === '제거') {
    Object.defineProperty(picker.element, 'files', { value: [new File(['x'], 'pill.png', { type: 'image/png' })] })
    await picker.trigger('change')
    await view.get('.file-remove').trigger('click')
  } else {
    await picker.trigger('cancel')
  }
  expect(view.get('.send').attributes('disabled')).toBeUndefined()
  await view.get('form').trigger('submit')
  await flushPromises()
  expect(sent).toEqual([expect.objectContaining({ mode: 'SYMPTOM', text: '후속 질문' })])
  view.unmount()
})

it('사진 첨부 이력이 있는 방에서만 재진입 후 텍스트 후속 질문을 허용한다', async () => {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const id = Number(url.split('/').pop())
    return Response.json({
      conversationId: id, mode: 'PHOTO', results: [],
      messages: [{ role: 'USER', messageId: 1, text: '질문', attachments: id === 12 ? [{ fileName: '상담 사진' }] : [] }],
    })
  }))
  const { view, router } = await openConsult('/consult?conversationId=12')
  await view.get('#consult-message').setValue('후속 질문')
  expect(view.get('.send').attributes('disabled')).toBeUndefined()
  await router.push('/consult?conversationId=13')
  await flushPromises()
  await view.get('#consult-message').setValue('첫 질문')
  expect(view.get('.send').attributes('disabled')).toBeDefined()
  view.unmount()
})

it.each([['PHOTO', ''], ['SYMPTOM', ''], ['PHOTO', '어떤 약인가요?']])('%s 상담에서 사진과 질문(%s)을 전송하고 실시간 후보를 선택한 뒤 품목 상세를 거쳐 같은 방에서 후속 질문을 보낸다', async (roomMode, question) => {
  const cards = [
    { productId: 11, title: '품목11', description: '흰색', pillImageUrl: 'https://untrusted.example/11' },
    { productId: 22, title: '품목22', description: '노랑',
      pillImageUrl: 'https://nedrug.mfds.go.kr/pbp/cmn/itemImageDownload/ref22', matchedClues: [{ field: 'COLOR', value: '노랑' }] },
  ]
  const file = new File(['photo'], '포장.png', { type: 'image/png' })
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL = () => 'blob:photo'
    static revokeObjectURL = vi.fn()
  })
  const requests: Record<string, unknown>[] = []
  vi.stubGlobal('fetch', vi.fn(async (resource: string | URL, options: RequestInit = {}) => {
    const url = new URL(resource, window.location.origin).pathname
    if (url === '/api/v1/files/upload-requests') {
      return Response.json({ fileId: 25, uploadUrl: '/api/v1/files/25/content?signature=test' })
    }
    if (url === '/api/v1/files/25/content') {
      expect(options.body).toBe(file)
      return new Response(null, { status: 204 })
    }
    if (url === '/api/v1/files/25/complete') return Response.json({ fileId: 25, status: 'VERIFIED' })
    if (url === '/api/auth/csrf') return csrfResponse()
    if (url === '/api/v1/drugs/22') return Response.json({ data: {
      productId: 22, name: '품목22', indications: '품목22 허가 정보', sourceUrl: 'https://nedrug.mfds.go.kr/',
    } })
    if (url === '/api/v1/ai/conversations/12/messages') {
      requests.push(JSON.parse(String(options.body)))
      return acceptedMessageResponse(requests.length * 2 - 1, String(requests.at(-1)?.text || '이 약의 기본 정보를 알려주세요.'))
    }
    expect(url).toBe('/api/v1/ai/conversations/12')
    // 선택 전에는 저장된 후보를 비워 두어 카드가 실제 SSE result 경로에서만 나타나게 한다.
    return Response.json({
      conversationId: 12, mode: roomMode,
      messages: requests.length < 2 ? [] : [
        { role: 'USER', messageId: 1, jobId: 1, text: '사진', attachments: [{ fileName: '사진' }] },
        { role: 'ASSISTANT', messageId: 2, jobId: 1, text: '후보' },
        { role: 'USER', messageId: 3, jobId: 3, text: '이 약의 기본 정보를 알려주세요.', selectedProductId: 22 },
        { role: 'ASSISTANT', messageId: 4, jobId: 3, text: '공식 설명' },
      ],
      results: requests.length < 2 ? [] : cards.map(card => ({ ...card, messageId: 2 })),
    })
  }))
  const path = '/consult?conversationId=12'
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/consult', name: 'consult', component: ConsultView },
      { path: '/drugs/:id', component: DrugDetailView },
    ],
  })
  await router.push(path)
  const view = mount(RouterView, { global: { plugins: [router], stubs: { ConversationList: true } } })
  await flushPromises()
  await view.get('#consult-message').setValue(question)
  if (roomMode === 'SYMPTOM') await view.get('button[aria-label="사진 첨부"]').trigger('click')
  const picker = view.get('#consult-photo')
  Object.defineProperty(picker.element, 'files', { value: [file] })
  await picker.trigger('change')
  await view.get('form').trigger('submit')
  await flushPromises()
  expect(requests).toEqual([{ mode: 'PHOTO', fileId: 25, text: question, clientMessageId: expect.any(String) }])
  expect(view.find('.choose-drug').exists()).toBe(false)
  const stream = TestEventSource.connections[0]!
  emitReply(stream, 'result', 1, { cards })
  emitReply(stream, 'done', 1)
  await flushPromises()
  await view.get('#consult-message').setValue('이 약의 주의사항은?')
  expect(view.get('.result-card dl').text()).toContain('색상노랑')
  expect(view.findAll('.official-pill-photo')).toHaveLength(1)
  expect(view.get('.official-pill-photo').attributes('src')).toBe(cards[1]!.pillImageUrl)
  expect(view.get('.official-pill-photo').attributes('referrerpolicy')).toBe('no-referrer')
  await view.get('.official-pill-photo').trigger('error')
  expect(view.get('.official-pill-photo').attributes('hidden')).toBeDefined()
  expect(view.findAll('.choose-drug')).toHaveLength(2)
  await view.findAll('.choose-drug')[1]!.trigger('click')
  await flushPromises()
  expect(requests[1]).toEqual({ mode: 'PHOTO', selectedProductId: 22, text: '', clientMessageId: expect.any(String) })
  expect(view.get('.selected-drug').text()).toContain('품목22')
  expect(view.get('.message.user .sent-product').text()).toBe('품목22')
  expect((view.get('#consult-message').element as HTMLInputElement).value).toBe('이 약의 주의사항은?')
  expect(view.get('.sent-photo').attributes('src')).toBe('blob:photo')
  await view.findAll('.result-card')[1]!.get('a').trigger('click')
  await flushPromises()
  expect(router.currentRoute.value.fullPath).toBe('/drugs/22?conversationId=12')
  expect(view.get('.drug-sections').text()).toContain('품목22 허가 정보')
  expect(view.get('.source a').attributes('href')).toBe('https://nedrug.mfds.go.kr/')
  await view.get('.actions a').trigger('click')
  await flushPromises()
  expect(router.currentRoute.value.fullPath).toBe(path)
  expect(view.find('.sent-photo').exists()).toBe(false)
  expect(view.get('.official-pill-photo').attributes('alt')).toBe('품목22 식약처 등록 사진')
  expect(view.findAll('.choose-drug')[1]!.attributes('aria-pressed')).toBe('true')
  expect(view.get('.selected-drug').text()).toContain('품목22')
  expect(view.get('.message.user .sent-product').text()).toBe('품목22')
  await view.get('#consult-message').setValue('주의사항을 알려주세요')
  await view.get('form').trigger('submit')
  await flushPromises()
  expect(requests[2]).toEqual({
    mode: 'PHOTO', selectedProductId: 22, text: '주의사항을 알려주세요', clientMessageId: expect.any(String),
  })
  expect((view.get('#consult-message').element as HTMLInputElement).value).toBe('')
  view.unmount()
})

it('자동 제목을 갱신하고 목록에서 취소 및 이름 변경을 처리한다', async () => {
  let title = '처음 제목'
  const writes: string[] = []
  vi.stubGlobal('fetch', vi.fn(async (url: string | URL, options: RequestInit = {}) => {
    const path = new URL(url, window.location.origin).pathname
    if (path === '/api/auth/csrf') return csrfResponse()
    if (path.endsWith('/12/title') && options.method === 'PATCH') {
      title = JSON.parse(String(options.body)).title
      writes.push(title)
      return Response.json({ title })
    }
    const room = { conversationId: 12, mode: 'PHOTO', updatedAt: '2026-12-21T10:00:00Z', title }
    if (path.endsWith('/12')) return Response.json({ ...room, messages: [], results: [] })
    return Response.json({ items: [room], nextCursor: null })
  }))
  const { view } = await openConsult('/consult?conversationId=12', true)
  title = '약 사진 식별'
  TestEventSource.connections[0]!.dispatchEvent(new MessageEvent('title'))
  await flushPromises()
  expect(view.get('h2').text()).toBe(title)
  expect(view.get('.conversation-row strong').text()).toBe(title)
  expect(view.find('.room-entry button').exists()).toBe(false)
  const edit = () => view.get('.conversation-row strong').trigger('dblclick')
  await edit()
  await view.get('.rename input').trigger('keydown', { key: 'Escape' })
  expect(writes).toEqual([])
  await edit()
  await view.get('.rename input').setValue('  ')
  await view.get('.rename').trigger('submit')
  expect(view.get('.rename [role="alert"]').text()).toContain('50자')
  await view.get('.rename input').setValue('  내 약 정보  ')
  await view.get('.rename').trigger('submit')
  await flushPromises()
  expect(writes).toEqual(['내 약 정보'])
  expect(view.get('h2').text()).toBe('내 약 정보')
  expect(view.get('.conversation-row strong').text()).toBe('내 약 정보')
  view.unmount()
})

it('제목 더블클릭은 이동 없이 편집하고 바깥 클릭은 저장하며 한 번 클릭은 방을 연다', async () => {
  const rooms = [12, 13].map(conversationId => ({
    conversationId, title: '상담 ' + conversationId, updatedAt: '2026-12-21T10:00:00Z', mode: 'PHOTO',
  }))
  const writes: string[] = []
  vi.stubGlobal('fetch', vi.fn(async (url: string | URL, options: RequestInit = {}) => {
    const path = new URL(url, window.location.origin).pathname
    if (path === '/api/auth/csrf') return csrfResponse()
    if (path.endsWith('/13/title') && options.method === 'PATCH') {
      const title = JSON.parse(String(options.body)).title
      writes.push(title)
      return Response.json({ title })
    }
    const room = rooms.find(item => path.endsWith('/' + item.conversationId))
    return Response.json(room ? { ...room, messages: [], results: [] } : { items: rooms, nextCursor: null })
  }))
  const { view, router } = await openConsult('/consult?conversationId=12', true)
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  try {
    const title = () => view.get('.conversation-row[href$="conversationId=13"] strong')
    await title().trigger('click', { detail: 1 })
    await title().trigger('click', { detail: 2 })
    await title().trigger('dblclick')
    await vi.advanceTimersByTimeAsync(500)
    expect(router.currentRoute.value.query.conversationId).toBe('12')
    const input = view.get('.rename input')
    const element = input.element as HTMLInputElement
    expect(element.value.slice(element.selectionStart!, element.selectionEnd!)).toBe('상담 13')
    await input.setValue('바뀐 제목')
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    await flushPromises()
    expect(writes).toEqual(['바뀐 제목'])
    expect(title().text()).toBe('바뀐 제목')
    await title().trigger('click', { detail: 1 })
    await vi.advanceTimersByTimeAsync(500)
    await flushPromises()
    expect(router.currentRoute.value.query.conversationId).toBe('13')
  } finally {
    vi.useRealTimers()
    view.unmount()
  }
})

function stubDrugDialog(dialog: HTMLDialogElement) {
  // jsdom에서 지원하지 않는 네이티브 대화상자 동작만 대체한다.
  dialog.showModal = () => { dialog.open = true }
  dialog.close = () => {
    dialog.open = false
    dialog.dispatchEvent(new Event('close'))
  }
}

it('병용 상담에서 품목 ID로 중복을 막고 두 약을 교체하거나 삭제한다', async () => {
  const drugs = [11, 22, 33].map((productId) => ({
    productId,
    name: '같은이름정',
    manufacturer: '제조사' + productId,
    dosageForm: '정제',
    strength: '10mg',
  }))
  const fetchMock = vi.fn(async () => Response.json({ data: { items: drugs, hasNext: false } }))
  vi.stubGlobal('fetch', fetchMock)
  const { view } = await openConsult('/consult?mode=interaction')
  stubDrugDialog(view.get('dialog').element as HTMLDialogElement)
  async function search(label: string) {
    await view.get(`[aria-label="${label}"]`).trigger('click')
    await view.get('dialog input').setValue('같은이름')
    await view.get('dialog form').trigger('submit')
    await flushPromises()
    return view.findAll('dialog .result')
  }

  await view.get('#consult-message').setValue('함께 먹어도 될까요?')
  const first = await search('1번 약 검색')
  expect(fetchMock).toHaveBeenCalledWith(
    '/api/v1/drugs?query=' + encodeURIComponent('같은이름') + '&page=0',
    expect.anything(),
  )
  await first[0]!.trigger('click')
  expect(view.find('.interaction-check').exists()).toBe(false)
  expect(view.get('.send').attributes('disabled')).toBeDefined()
  const second = await search('2번 약 검색')
  expect(second[0]!.attributes('disabled')).toBeDefined()
  await second[1]!.trigger('click')
  expect(view.get('.send').attributes('disabled')).toBeUndefined()
  const replacement = await search('1번 약 교체')
  expect(replacement[1]!.attributes('disabled')).toBeDefined()
  await replacement[2]!.trigger('click')
  expect(view.get('.picker .info').text()).toContain('제조사33')
  await view.get('[aria-label="2번 약 삭제"]').trigger('click')
  expect(view.find('.interaction-check').exists()).toBe(false)
  expect(view.findAll('.picker .info')).toHaveLength(1)
  expect(view.get('.send').attributes('disabled')).toBeDefined()
  expect(fetchMock).toHaveBeenCalledTimes(3)
})

it('병용 접수 재시도는 같은 키를 쓰고 완료된 조합의 후속 질문만 품목 ID를 생략한다', async () => {
  const rooms: unknown[] = []
  const requests: { mode: string; productIds?: number[]; text: string; clientMessageId: string }[] = []
  const base = '/api/v1/ai/conversations'
  vi.stubGlobal('fetch', vi.fn(async (url: string, options: RequestInit) => {
    if (url === '/api/auth/csrf') return csrfResponse()
    if (url === base) {
      rooms.push(JSON.parse(String(options.body)))
      return Response.json({ conversationId: 55 }, { status: 201 })
    }
    if (url === base + '/55') {
      return Response.json({ conversationId: 55, mode: 'INTERACTION', messages: [], results: [] })
    }
    if (url === base + '/55/messages') {
      const body = JSON.parse(String(options.body))
      requests.push(body)
      if (requests.length === 1) throw new TypeError('연결 끊김')
      return acceptedMessageResponse(requests.length - 1, body.text)
    }
    throw new Error(url)
  }))
  const { view, router } = await openConsult('/consult?mode=interaction')
  const choose = (id: number) => {
    const picker = view.findAllComponents({ name: 'InteractionDrugPicker' })
      .find(component => component.classes().includes('picker'))
    picker!.vm.$emit('update:modelValue', [
      { productId: 22, name: '가정' }, { productId: id, name: '나정' },
    ])
  }
  async function submit(text: string) {
    await view.get('#consult-message').setValue(text)
    await view.get('.chat-input').trigger('submit')
    await flushPromises()
  }
  choose(11)
  await submit('병용 확인')
  expect(router.currentRoute.value.query.conversationId).toBe('55')
  expect(view.get<HTMLInputElement>('#consult-message').element.value).toBe('병용 확인')
  await view.get('[role="alert"] button').trigger('click')
  await flushPromises()
  expect(requests[0]).toEqual({
    mode: 'INTERACTION', text: '병용 확인', productIds: [11, 22], firstProductId: 22, clientMessageId: expect.any(String),
  })
  expect(requests[1]).toEqual(requests[0])
  const stream = TestEventSource.connections[0]!
  expect(stream.url).toBe(base + '/55/events')
  emitReply(stream, 'delta', 1, { text: '판정 답변' })
  emitReply(stream, 'done', 1)
  await flushPromises()
  expect(view.text()).toContain('판정 답변')
  expect(view.findAll('.picker, .message.user, .message.ai').slice(-3).map(row => row.classes()[0]))
    .toEqual(['picker', 'message', 'message'])
  expect(view.find('.interaction-check').exists()).toBe(false)
  await submit('근거가 뭔가요?')
  expect(requests[2]).toEqual({
    mode: 'INTERACTION', text: '근거가 뭔가요?', clientMessageId: expect.any(String),
  })
  expect(requests[2]!.clientMessageId).not.toBe(requests[1]!.clientMessageId)
  emitReply(stream, 'done', 2)
  await flushPromises()
  expect(view.findAll('.picker, .past-pair')).toHaveLength(1)
  choose(33)
  await submit('다른 조합')
  expect(view.findAll('.past-pair, .message.user, .picker').map(row => row.classes()[0]))
    .toEqual(['past-pair', 'message', 'message', 'picker', 'message'])
  expect(view.find('.past-pair button').exists()).toBe(false)
  expect(requests[3]?.productIds).toEqual([22, 33])
  emitReply(stream, 'error', 3, { message: '분석 실패' })
  await flushPromises()
  await submit('다른 조합')
  expect(requests[4]?.productIds).toEqual([22, 33])
  expect(requests[4]!.clientMessageId).not.toBe(requests[3]!.clientMessageId)
  emitReply(stream, 'done', 4)
  await flushPromises()
  choose(44)
  await flushPromises()
  await view.get('.interaction-check').trigger('click')
  await flushPromises()
  expect(requests[5]).toMatchObject({
    mode: 'INTERACTION', text: '이 두 약을 함께 복용해도 될까요?', productIds: [22, 44],
  })
  expect(view.get('.interaction-check').attributes('disabled')).toBeDefined()
  emitReply(stream, 'done', 5)
  await flushPromises()
  expect(view.find('.interaction-check').exists()).toBe(false)
  choose(55)
  await view.get('#consult-message').setValue('직접 작성한 질문')
  await view.get('.interaction-check').trigger('click')
  await flushPromises()
  expect(requests[6]).toMatchObject({ text: '직접 작성한 질문', productIds: [22, 55] })
  expect(rooms).toEqual([{ mode: 'INTERACTION' }])
  expect(TestEventSource.connections).toHaveLength(1)
  view.unmount()
})

function durCard(result: string) {
  return {
    type: 'INTERACTION', productIds: [11, 22], result,
    title: 'DUR 결과', description: '조회 근거', reason: '조회 근거',
    dataAsOf: result === 'UNDETERMINED' ? null : '2026-12-01',
    sources: result === 'UNDETERMINED' ? [] : [
      { name: '식약처', url: 'https://example.org/dur' },
      { name: '추가 자료', url: 'javascript:alert(1)' },
    ],
  }
}

it('주성분 중복과 양쪽 허가 근거를 DUR 판정과 구분하고 이력에서 복원한다', async () => {
  const review = {
    sharedIngredients: ['시험성분'],
    drugs: [11, 22].map(productId => ({
      productId, name: '제품' + productId, ingredients: ['시험성분 ' + productId + 'mg'],
      sourceUrl: 'https://nedrug.mfds.go.kr/' + productId, notices: ['주의 문단 ' + productId],
    })),
  }
  vi.stubGlobal('fetch', vi.fn(async (url: string | URL) => {
    if (String(url).includes('/drugs/')) return Response.json({ data: review.drugs.find(d => String(url).endsWith('/' + d.productId)) })
    return Response.json({
      conversationId: 55, mode: 'INTERACTION',
      messages: [{ role: 'USER', messageId: 1, jobId: 1, text: '질문' },
        { role: 'ASSISTANT', messageId: 2, jobId: 1, text: '두 약에 시험성분이 들어 있어요.' }],
      results: [{ ...durCard('NO_RULE_FOUND'), messageId: 2, review }],
    })
  }))
  const { view } = await openConsult('/consult?conversationId=55')
  const card = view.get('.dur-card')
  expect(card.text()).toContain('주성분 중복 · 시험성분')
  expect(card.text()).toContain('주의 문단 11')
  expect(card.text()).toContain('주의 문단 22')
  expect(card.text()).toContain('시험성분 22mg')
  expect(card.text()).toContain('금기가 확인되지 않았어요')
  expect(card.text()).not.toContain('조회 근거')
  expect(card.findAll('details a')).toHaveLength(2)
  view.unmount()
})

it.each([
  ['RULE_MATCHED', '병용금기 규칙 확인'],
  ['NO_RULE_FOUND', '조회 범위 내 병용금기 규칙 없음'],
  ['UNDETERMINED', '병용 판정 불가'],
] as const)('SSE 병용 판정 %s의 근거와 출처를 구분해 표시한다', async (result, title) => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({
    conversationId: 55, mode: 'INTERACTION',
    messages: [{ role: 'USER', messageId: 1, jobId: 1, text: '질문' }], results: [],
  })))
  const { view } = await openConsult('/consult?conversationId=55')
  const stream = TestEventSource.connections[0]!
  emitReply(stream, 'result', 1, { cards: [durCard(result)] })
  await flushPromises()
  const card = view.get('.dur-card')
  expect(card.text()).toContain(title)
  expect(card.text()).toContain('조회 근거')
  if (result === 'UNDETERMINED') {
    expect(card.text()).toContain('출처 정보 없음')
    expect(card.find('a').exists()).toBe(false)
  } else {
    expect(card.text()).toContain('2026-12-01')
    expect(card.findAll('a')).toHaveLength(1)
    expect(card.get('a').attributes('href')).toBe('https://example.org/dur')
    expect(card.text()).toContain('추가 자료')
  }
  if (result === 'NO_RULE_FOUND') expect(card.text()).toContain('안전하다고 판단할 수 없어요')
  view.unmount()
})

it.each([true, false])('저장된 DUR 카드 복원 시 품목 상세 조회 성공 여부에 따라 후속 질문을 제어한다 (%s)', async success => {
  const sent: unknown[] = []
  vi.stubGlobal('fetch', vi.fn(async (url: string, options: RequestInit) => {
    if (url === '/api/v1/ai/conversations/55') return Response.json({
      conversationId: 55, mode: 'INTERACTION',
      messages: [
        { role: 'USER', messageId: 1, jobId: 1, text: '질문' },
        { role: 'ASSISTANT', messageId: 2, jobId: 1, text: '답변' },
      ],
      results: [{ ...durCard('RULE_MATCHED'), messageId: 2 }],
    })
    if (url.startsWith('/api/v1/drugs/')) {
      const productId = Number(url.split('/').pop())
      if (!success && productId === 22) return new Response(null, { status: 404 })
      return Response.json({ data: { productId, name: '제품' + productId, strength: '10mg' } })
    }
    if (url === '/api/auth/csrf') return csrfResponse()
    if (url === '/api/v1/ai/conversations/55/messages') {
      sent.push(JSON.parse(String(options.body)))
      return acceptedMessageResponse(3, '근거는?')
    }
    throw new Error(url)
  }))
  const { view } = await openConsult('/consult?conversationId=55')
  expect(view.get('.dur-card').text()).toContain('조회 근거')
  await view.get('#consult-message').setValue('근거는?')
  if (success) {
    expect(view.get('.dur-card').text()).toContain('제품11 + 제품22')
    expect(view.findAll('.picker .info')).toHaveLength(2)
    await view.get('.chat-input').trigger('submit')
    await flushPromises()
    expect(sent).toEqual([{ mode: 'INTERACTION', text: '근거는?', clientMessageId: expect.any(String) }])
  } else {
    expect(view.text()).toContain('두 약을 다시 선택해 주세요')
    expect(view.get('.send').attributes('disabled')).toBeDefined()
    expect(view.findAll('.picker .info')).toHaveLength(0)
  }
  view.unmount()
})

it('교체 검색이 실패해도 원래 품목과 질문을 유지하고 같은 검색어로 재시도한다', async () => {
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(Response.json({
      data: { items: [{ productId: 33, name: '교체정' }], hasNext: false },
    }))
  vi.stubGlobal('fetch', fetchMock)
  const { view } = await openConsult('/consult?mode=interaction')
  stubDrugDialog(view.get('dialog').element as HTMLDialogElement)
  view.getComponent({ name: 'InteractionDrugPicker' }).vm.$emit('update:modelValue', [
    { productId: 11, name: '기존정' }, { productId: 22, name: '유지정' },
  ])
  await view.get('#consult-message').setValue('병용 질문')
  await view.get('[aria-label="1번 약 교체"]').trigger('click')
  await view.get('dialog input').setValue('교체')
  await view.get('dialog form').trigger('submit')
  await flushPromises()
  expect(view.get('dialog [role="status"]').text()).toContain('검색하지 못했어요')
  expect(view.get('.picker .info').text()).toContain('기존정')
  await view.get('dialog form').trigger('submit')
  await flushPromises()
  expect(fetchMock.mock.calls[1]?.[0]).toBe(fetchMock.mock.calls[0]?.[0])
  await view.get('dialog .result').trigger('click')
  expect(view.findAll('.picker .info').map(row => row.text())).toEqual(['교체정', '유지정'])
  expect(view.get<HTMLInputElement>('#consult-message').element.value).toBe('병용 질문')
  view.unmount()
})

it('잘못된 병용 조합과 알 수 없는 판정은 저장 이력과 실시간 결과 모두에서 제외한다', async () => {
  const invalid = [
    { ...durCard('RULE_MATCHED'), productIds: [11, 11] },
    { ...durCard('RULE_MATCHED'), productIds: [11] },
    durCard('UNKNOWN'),
  ]
  const fetchMock = vi.fn(async () => Response.json({
    conversationId: 55, mode: 'INTERACTION',
    messages: [
      { role: 'USER', messageId: 1, jobId: 1, text: '질문' },
      { role: 'ASSISTANT', messageId: 2, jobId: 1, text: '저장된 답변' },
    ],
    results: invalid.map(card => ({ ...card, messageId: 2 })),
  }))
  vi.stubGlobal('fetch', fetchMock)
  const { view } = await openConsult('/consult?conversationId=55')
  expect(view.text()).toContain('저장된 답변')
  expect(fetchMock).toHaveBeenCalledTimes(1)
  expect(view.text()).not.toContain('조회 근거')
  const stream = TestEventSource.connections[0]!
  emitReply(stream, 'result', 1, { cards: [...invalid, durCard('UNDETERMINED')] })
  await flushPromises()
  expect(view.findAll('.dur-card')).toHaveLength(1)
  expect(view.get('.dur-card').text()).toContain('병용 판정 불가')
  expect(view.find('.result-card').exists()).toBe(false)
  view.unmount()
})

it('병용 상담 재진입 시 조합별로 선택 카드, 질문, DUR 답변 순서를 복원한다', async () => {
  const loaded: number[] = []
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (url === '/api/v1/ai/conversations/55') return Response.json({
      conversationId: 55, mode: 'INTERACTION',
      messages: [
        { role: 'USER', messageId: 1, jobId: 1, text: '첫 질문' },
        { role: 'ASSISTANT', messageId: 2, jobId: 1, text: '첫 답변' },
        { role: 'USER', messageId: 3, jobId: 3, text: '두 번째 질문' },
        { role: 'ASSISTANT', messageId: 4, jobId: 3, text: '두 번째 답변' },
      ],
      results: [
        { ...durCard('RULE_MATCHED'), messageId: 2 },
        { ...durCard('NO_RULE_FOUND'), messageId: 4, productIds: [22, 33] },
      ],
    })
    const productId = Number(url.split('/').pop())
    loaded.push(productId)
    return Response.json({ data: { productId, name: '제품' + productId } })
  }))
  const { view } = await openConsult('/consult?conversationId=55')
  expect(loaded.sort()).toEqual([11, 22, 33])
  expect(view.findAll('.past-pair, .picker, .message.user, .dur-card').map(row => row.classes()[0]))
    .toEqual(['past-pair', 'message', 'dur-card', 'picker', 'message', 'dur-card'])
  expect(view.findAll('.past-pair .info').map(row => row.text())).toEqual(['제품11', '제품22'])
  expect(view.findAll('.picker .info').map(row => row.text())).toEqual(['제품22', '제품33'])
  view.unmount()
})

it('마지막 병용 요청이 실패하면 이전 판정은 표시하되 해당 조합을 자동 선택하지 않는다', async () => {
  const fetchMock = vi.fn(async () => Response.json({
    conversationId: 55, mode: 'INTERACTION',
    messages: [
      { role: 'USER', messageId: 1, jobId: 1, text: '첫 조합' },
      { role: 'ASSISTANT', messageId: 2, jobId: 1, text: '첫 답변' },
      { role: 'USER', messageId: 3, jobId: 3, text: '새 조합', replyErrorCode: 'AI_JOB_FAILED' },
    ],
    results: [{ ...durCard('NO_RULE_FOUND'), messageId: 2 }],
  }))
  vi.stubGlobal('fetch', fetchMock)
  const { view } = await openConsult('/consult?conversationId=55')
  expect(view.get('.dur-card').text()).toContain('조회 범위 내 병용금기 규칙 없음')
  expect(view.get('.message [role="alert"]').text()).toContain('처리하지 못했습니다')
  expect(view.findAll('.picker .info')).toHaveLength(0)
  await view.get('#consult-message').setValue('다시 확인')
  await view.get('.chat-input').trigger('submit')
  await flushPromises()
  expect(view.get('.send').attributes('disabled')).toBeDefined()
  expect(fetchMock).toHaveBeenCalledTimes(1)
  view.unmount()
})

it('다른 상담으로 이동하면 늦게 도착한 이전 방의 품목 정보를 복원하지 않는다', async () => {
  let finish!: (response: Response) => void
  const pending = new Promise<Response>(resolve => { finish = resolve })
  const signals: AbortSignal[] = []
  vi.stubGlobal('fetch', vi.fn(async (url: string, options: RequestInit) => {
    if (url === '/api/v1/ai/conversations/55') return Response.json({
      conversationId: 55, mode: 'INTERACTION',
      messages: [
        { role: 'USER', messageId: 1, jobId: 1, text: '이전 질문' },
        { role: 'ASSISTANT', messageId: 2, jobId: 1, text: '이전 답변' },
      ],
      results: [{ ...durCard('RULE_MATCHED'), messageId: 2 }],
    })
    signals.push(options.signal as AbortSignal)
    if (url === '/api/v1/drugs/22') return pending
    return Response.json({ data: { productId: 11, name: '이전 품목' } })
  }))
  const { view, router } = await openConsult('/consult?conversationId=55')
  expect(signals).toHaveLength(2)
  await router.push('/consult?mode=interaction')
  finish(Response.json({ data: { productId: 22, name: '늦은 품목' } }))
  await flushPromises()
  expect(signals.every(signal => signal.aborted)).toBe(true)
  expect(view.find('.dur-card').exists()).toBe(false)
  expect(view.findAll('.picker .info')).toHaveLength(0)
  expect(view.text()).not.toContain('늦은 품목')
  view.unmount()
})

it.each([
  { latest: [22, 11], expected: [11, 22] },
  { latest: [22, 33], expected: [11, 22] },
  { latest: [11, 22], expected: undefined },
])('다른 탭의 최신 판정 $latest 과 현재 선택이 다를 때만 두 ID를 다시 전송한다', async ({ latest, expected }) => {
  const room = '/api/v1/ai/conversations/55'
  const messages = [
    { role: 'USER', messageId: 1, jobId: 1, text: '첫 질문' },
    { role: 'ASSISTANT', messageId: 2, jobId: 1, text: '첫 답변' },
  ]
  const results = [{ ...durCard('RULE_MATCHED'), messageId: 2 }]
  const sent: unknown[] = []
  vi.stubGlobal('fetch', vi.fn(async (url: string, options: RequestInit) => {
    if (url === room) return Response.json({ conversationId: 55, mode: 'INTERACTION', messages, results })
    if (url.startsWith('/api/v1/drugs/')) {
      const productId = Number(url.split('/').pop())
      return Response.json({ data: { productId, name: '제품' + productId } })
    }
    if (url === '/api/auth/csrf') return csrfResponse()
    if (url === room + '/messages') {
      sent.push(JSON.parse(String(options.body)))
      return acceptedMessageResponse(5, '근거는?')
    }
    throw new Error(url)
  }))
  const { view } = await openConsult('/consult?conversationId=55')
  // 다른 탭에서 같은 방에 새 판정을 저장한 뒤 이 탭의 SSE 완료 이벤트로 이력을 갱신한다.
  messages.push(
    { role: 'USER', messageId: 3, jobId: 3, text: '다른 탭 질문' },
    { role: 'ASSISTANT', messageId: 4, jobId: 3, text: '다른 탭 답변' },
  )
  results.push({ ...durCard('NO_RULE_FOUND'), messageId: 4, productIds: latest })
  emitReply(TestEventSource.connections[0]!, 'done', 3)
  await flushPromises()
  expect(view.text()).toContain('다른 탭 답변')
  expect(view.findAll('.picker .info').map(row => row.text())).toEqual(['제품11', '제품22'])
  await view.get('#consult-message').setValue('근거는?')
  await view.get('.chat-input').trigger('submit')
  await flushPromises()
  expect(sent).toStrictEqual([{
    mode: 'INTERACTION', text: '근거는?', clientMessageId: expect.any(String),
    ...(expected ? { productIds: expected } : {}),
  }])
  view.unmount()
})
