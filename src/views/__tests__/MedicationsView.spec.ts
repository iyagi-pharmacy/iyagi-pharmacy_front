import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { afterEach, expect, it, vi } from 'vitest'
import { useAuthStore } from '../../stores/auth'
import MedicationsView from '../MedicationsView.vue'

afterEach(() => vi.unstubAllGlobals())

it('반복 진입해도 본인을 한 번만 표시하고 가족 저장 후 목록을 갱신한다', async () => {
  const profiles = [{ profileId: 1, name: '홍길동', relationship: 'SELF' }]
  let failedOnce = false
  const response = (data: unknown, status = 200) => new Response(JSON.stringify({ data }), { status })
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/api/auth/csrf') return response({ token: 'test-token' })
    if (url !== '/api/medication-profiles') throw new Error('예상하지 못한 요청')
    if (init?.method !== 'POST') return response(profiles)
    if (!failedOnce) {
      failedOnce = true
      return new Response(JSON.stringify({ message: '잠시 후 다시 시도해 주세요.' }), { status: 503 })
    }
    const created = { profileId: 2, name: '김영희', relationship: 'PARENT' }
    profiles.push(created)
    return response(created, 201)
  })
  vi.stubGlobal('fetch', fetchMock)
  const pinia = createPinia()
  useAuthStore(pinia).user = {
    id: 1, loginId: 'consumer', nickname: '길동이', email: 'test@example.com', profileImageUrl: null,
    phoneNumber: '01012345678', birthDate: null, age: null, role: 'CONSUMER', regionCode: '11560',
  }
  const mountPage = () => mount(MedicationsView, {
    global: { plugins: [pinia], stubs: { RouterLink: RouterLinkStub } },
  })

  const first = mountPage()
  await flushPromises()
  expect(first.findAll('.profiles button').map((button) => button.text())).toEqual(['길동이', '+ 가족 추가'])
  first.unmount()

  const page = mountPage()
  try {
    await flushPromises()
    expect(page.findAll('.profiles button').map((button) => button.text())).toEqual(['길동이', '+ 가족 추가'])
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(0)
    await page.get('.profiles button:last-child').trigger('click')
    const form = page.get('form')
    const name = form.get<HTMLInputElement>('#family-name')
    const relationship = form.get<HTMLSelectElement>('#family-relationship')
    expect(Array.from(relationship.element.options, (option) => option.value))
      .toEqual(['', 'PARENT', 'SPOUSE', 'CHILD', 'SIBLING', 'OTHER'])
    await relationship.setValue('PARENT')
    await name.setValue('   ')
    await form.trigger('submit')
    expect(form.get('[role="alert"]').text()).toContain('100자')
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(0)
    await name.setValue(' 김영희 ')
    await form.trigger('submit')
    await flushPromises()
    expect(form.get('[role="alert"]').text()).toContain('다시 시도')
    expect(name.element.value).toBe(' 김영희 ')
    expect(relationship.element.value).toBe('PARENT')

    await form.trigger('submit')
    await flushPromises()
    expect(page.find('form').exists()).toBe(false)
    expect(page.findAll('.profiles button').map((button) => button.text())).toEqual(['길동이', '김영희', '+ 가족 추가'])
    expect(fetchMock).toHaveBeenLastCalledWith('/api/medication-profiles', expect.objectContaining({ credentials: 'include' }))
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/csrf', expect.objectContaining({ credentials: 'include' }))
    expect(fetchMock).toHaveBeenCalledWith('/api/medication-profiles', expect.objectContaining({
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'X-XSRF-TOKEN': 'test-token' },
      body: JSON.stringify({ name: '김영희', relationship: 'PARENT' }),
    }))
    await page.get('.profiles button:nth-child(2)').trigger('click')
    expect(page.getComponent(RouterLinkStub).props('to')).toEqual({ name: 'medication-new', query: { profileId: 2 } })
  } finally {
    page.unmount()
  }
})
