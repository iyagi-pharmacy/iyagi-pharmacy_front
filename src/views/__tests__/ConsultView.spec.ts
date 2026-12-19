import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, expect, it, vi } from 'vitest'
import ConsultView from '../ConsultView.vue'

async function openConsult(url: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/consult', component: ConsultView },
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
  return { router, view }
}

afterEach(() => vi.unstubAllGlobals())

it('생성 실패 후 입력을 유지하고 재시도에서 받은 ID로 이동한다', async () => {
  const csrf = () => Response.json({ data: { token: 'test-token' } })
  const request = vi
    .fn()
    .mockResolvedValueOnce(csrf())
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(csrf())
    .mockResolvedValueOnce(Response.json({ conversationId: 12 }, { status: 201 }))
  vi.stubGlobal('fetch', request)
  const { router, view } = await openConsult('/consult?q=처음질문')
  expect(view.get('[role="alert"]').text()).toContain('상담방을 만들지 못했어요')
  const input = view.get<HTMLInputElement>('#consult-message')
  await input.setValue('수정한 질문')
  await view.get('[role="alert"] button').trigger('click')
  await flushPromises()
  expect(router.currentRoute.value.query).toEqual({ conversationId: '12' })
  expect(input.element.value).toBe('수정한 질문')
  expect(request).toHaveBeenCalledTimes(4)
  expect(request).toHaveBeenLastCalledWith(
    '/api/v1/ai/conversations',
    expect.objectContaining({
      method: 'POST',
      credentials: 'include',
      body: JSON.stringify({ mode: 'SYMPTOM' }),
      headers: expect.objectContaining({ 'X-XSRF-TOKEN': 'test-token' }),
    }),
  )
})

it('생성 중 같은 유형을 다시 눌러도 요청은 한 번만 보낸다', async () => {
  const request = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ data: { token: 'test-token' } }))
    .mockReturnValueOnce(new Promise(() => {}))
  vi.stubGlobal('fetch', request)
  const { view } = await openConsult('/consult')
  await view.get('.consult-sidebar button').trigger('click')
  expect(request).toHaveBeenCalledTimes(2)
  expect(view.get('.send').attributes('disabled')).toBeDefined()
})

it.each(['/consult?conversationId=12', '/consult?mode=photo', '/consult?mode=interaction'])(
  '%s 진입 시 증상 상담방을 생성하지 않는다',
  async (url) => {
    const request = vi.fn()
    vi.stubGlobal('fetch', request)
    await openConsult(url)
    expect(request).not.toHaveBeenCalled()
  },
)
