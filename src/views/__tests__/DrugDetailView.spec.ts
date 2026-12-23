import { mount, flushPromises } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, it, expect, vi } from 'vitest'
import DrugDetailView from '../DrugDetailView.vue'

afterEach(() => vi.unstubAllGlobals())

async function openDetail() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/drugs/:id', component: DrugDetailView },
      { path: '/:pathMatch(.*)*', component: {} },
    ],
  })
  await router.push('/drugs/71?conversationId=12')
  const view = mount(DrugDetailView, { global: { plugins: [router] } })
  await flushPromises()
  return { view, router }
}

it('선택한 품목의 허가 자료만 표시하고 같은 상담방으로 돌아간다', async () => {
  let finish!: (response: Response) => void
  const fetchMock = vi
    .fn()
    .mockReturnValueOnce(
      new Promise<Response>((resolve) => {
        finish = resolve
      }),
    )
    .mockResolvedValueOnce(
      Response.json({
        data: {
          productId: 84,
          name: '두 번째 품목',
          indications: '효능 원문',
          directions: '용법 원문',
          precautions: null,
          adverseEffects: '부작용 원문',
          sourceUrl: 'https://nedrug.mfds.go.kr/',
        },
      }),
    )
  vi.stubGlobal('fetch', fetchMock)
  const { view, router } = await openDetail()
  expect(view.get('[role="status"]').text()).toContain('불러오는 중')
  await router.push('/drugs/84?conversationId=12')
  await flushPromises()
  expect(fetchMock).toHaveBeenLastCalledWith(
    '/api/v1/drugs/84',
    expect.objectContaining({ credentials: 'include' }),
  )
  expect(fetchMock.mock.calls[0]![1].signal.aborted).toBe(true)
  finish(Response.json({ data: { productId: 71, name: '첫 품목' } }))
  await flushPromises()
  expect(view.get('h1').text()).toBe('두 번째 품목')
  expect(view.findAll('details p').map((row) => row.text())).toEqual([
    '효능 원문',
    '용법 원문',
    '부작용 원문',
  ])
  expect(view.text()).not.toContain('주의사항')
  expect(view.get('.source a').attributes('href')).toBe('https://nedrug.mfds.go.kr/')
  await view.get('.actions a').trigger('click')
  await flushPromises()
  expect(router.currentRoute.value.fullPath).toBe('/consult?conversationId=12')
})

it.each([
  [401, '로그인해 주세요'],
  [404, '찾을 수 없어요'],
  [500, '불러오지 못했어요'],
] as const)('상세 조회 %i 응답을 구분한다', async (status, notice) => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(null, { status })),
  )
  const { view } = await openDetail()
  expect(view.get('[role="alert"]').text()).toContain(notice)
  expect(view.find('.drug-layout').exists()).toBe(false)
})
