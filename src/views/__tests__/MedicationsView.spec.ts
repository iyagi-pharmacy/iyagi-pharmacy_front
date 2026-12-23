import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { afterEach, expect, it, vi } from 'vitest'
import { hasMedicationEnded } from '../../lib/medicationDates'
import { useAuthStore } from '../../stores/auth'
import MedicationsView from '../MedicationsView.vue'

vi.mock('vue-router', () => ({ useRoute: () => ({ query: {} }) }))

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('반복 진입해도 본인을 한 번만 표시하고 가족 저장 후 목록을 갱신한다', async () => {
  const profiles = [{ profileId: 1, name: '홍길동', relationship: 'SELF' }]
  let failedOnce = false
  const response = (data: unknown, status = 200) => new Response(JSON.stringify({ data }), { status })
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith('/doses/next')) return response({ next: null })
    if (url === '/api/auth/csrf') return response({ token: 'test-token' })
    if (url === '/api/medication-profiles/1/medications') return response([{
      medicationId: 10, imageUrl: '/api/medications/10/image', drugName: '공식 품목', enteredName: null, startedOn: '2026-12-22', endedOn: null,
      prescribedDays: null, expiresOn: null,
    }])
    if (url === '/api/medication-profiles/2/medications') return response([{
      medicationId: 11, imageUrl: null, drugName: null, enteredName: '가족 복용약', startedOn: '2026-12-22', endedOn: '2099-01-01',
      prescribedDays: null, expiresOn: null,
    }])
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
  expect(first.get('.medication-image img').attributes('src')).toBe('/api/medications/10/image')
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
    expect(page.get('.medication-grid').text()).toContain('공식 품목')
    expect(page.get('.medication-grid').text()).toContain('장기 복용')
    expect(page.find('.medication-card--ended').exists()).toBe(false)
    const summary = page.get('.medication-summary')
    expect(summary.attributes('aria-expanded')).toBe('false')
    await summary.trigger('click')
    expect(summary.attributes('aria-expanded')).toBe('true')
    expect(page.get('.medication-details').isVisible()).toBe(true)
    expect(page.get('.medication-details').text()).toContain('복용 시작일2026-12-22')
    const medicationPhoto = page.get('.medication-image img')
    expect(medicationPhoto.attributes('src')).toBe('/api/medications/10/image')
    expect(medicationPhoto.attributes('crossorigin')).toBeUndefined()
    await medicationPhoto.trigger('error')
    expect(page.find('.medication-image img').exists()).toBe(false)
    expect(page.find('.default-image').exists()).toBe(true)
    await page.get('.profiles button:nth-child(2)').trigger('click')
    await flushPromises()
    expect(page.get('.medication-grid').text()).toContain('가족 복용약')
    expect(page.get('.medication-summary').attributes('aria-expanded')).toBe('false')
    await page.get('.medication-summary').trigger('click')
    expect(page.get('.medication-details').text()).toContain('복약 대상김영희')
    expect(page.find('.default-image').exists()).toBe(true)
    expect(page.get('.medication-grid').text()).toContain('복용 종료 예정일 2099-01-01')
    expect(page.get('.medication-grid').text()).not.toContain('공식 품목')
    expect(page.getComponent(RouterLinkStub).props('to')).toEqual({ name: 'medication-new', query: { profileId: 2 } })
  } finally {
    page.unmount()
  }
})

it.each([1, 2])('대상 %s의 복용약만 삭제하고 재진입 후에도 목록에서 제외한다', async (profileId) => {
  const firstId = profileId * 10
  const entries = new Map([1, 2].map((id) => [id, [id * 10, id * 10 + 1]]))
  const response = (data: unknown, status = 200) => new Response(JSON.stringify({ data }), { status })
  let finishDelete: ((result: Response) => void) | undefined
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith('/doses/next')) return response({ next: null })
    if (url === '/api/auth/csrf') return response({ token: 'token' })
    if (url === '/api/medication-profiles') return response([
      { profileId: 1, name: '본인', relationship: 'SELF' },
      { profileId: 2, name: '가족', relationship: 'PARENT' },
    ])
    if (url === `/api/medications/${firstId}` && init?.method === 'DELETE') {
      return new Promise<Response>((resolve) => { finishDelete = resolve })
    }
    const path = url.match(/^\/api\/medication-profiles\/(\d+)\/medications$/)
    if (!path) throw new Error('예상하지 못한 요청')
    return response(entries.get(Number(path[1]))?.map((medicationId) => ({
      medicationId, enteredName: `복용약 ${medicationId}`, startedOn: '2026-12-22',
      endedOn: '2000-01-01', prescribedDays: null, expiresOn: null,
    })))
  })
  vi.stubGlobal('fetch', fetchMock)
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValue(true)
  const mountPage = () => mount(MedicationsView, {
    global: { plugins: [createPinia()], stubs: { RouterLink: RouterLinkStub } },
  })
  const selectProfile = async (page: ReturnType<typeof mountPage>) => {
    await flushPromises()
    await page.get(`.profiles button:nth-child(${profileId})`).trigger('click')
    await flushPromises()
  }
  const page = mountPage()
  try {
    await selectProfile(page)
    const [firstSummary, secondSummary] = page.findAll('.medication-summary')
    if (!firstSummary || !secondSummary) throw new Error('복용약 카드 두 개가 필요해요.')
    await firstSummary.trigger('click')
    await secondSummary.trigger('click')
    expect(firstSummary.get('.medication-ended-badge').text()).toBe('복용 종료')
    expect(page.findAll('.medication-card--ended')).toHaveLength(2)
    expect(firstSummary.attributes('aria-expanded')).toBe('true')
    expect(secondSummary.attributes('aria-expanded')).toBe('true')
    expect(page.get('.medication-details').getComponent(RouterLinkStub).props('to'))
      .toEqual({ name: 'medication-edit', params: { id: firstId } })
    await firstSummary.trigger('click')
    expect(secondSummary.attributes('aria-expanded')).toBe('true')

    const remove = page.get<HTMLButtonElement>('.medication-delete')
    await remove.trigger('click')
    expect(page.get('.medication-summary').attributes('aria-expanded')).toBe('false')
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(false)
    await remove.trigger('click')
    await flushPromises()
    expect(remove.element.disabled).toBe(true)
    finishDelete?.(new Response(JSON.stringify({ code: 'MEDICATION_NOT_FOUND' }), { status: 404 }))
    await flushPromises()
    expect(page.get('[role="alert"]').text()).toContain('찾을 수 없거나 접근할 수 없어요')
    expect(page.findAll('.medication-card')).toHaveLength(2)

    await remove.trigger('click')
    await flushPromises()
    entries.set(profileId, [firstId + 1])
    finishDelete?.(new Response(null, { status: 204 }))
    await flushPromises()
    expect(fetchMock).toHaveBeenCalledWith(`/api/medications/${firstId}`, expect.objectContaining({
      method: 'DELETE', credentials: 'include', headers: { 'X-XSRF-TOKEN': 'token' },
    }))
    expect(fetchMock).toHaveBeenLastCalledWith(`/api/medication-profiles/${profileId}/medications`, expect.anything())
    expect(page.findAll('.medication-summary strong').map((heading) => heading.text())).toEqual([`복용약 ${firstId + 1}`])

    const reopened = mountPage()
    try {
      await selectProfile(reopened)
      expect(reopened.findAll('.medication-summary strong').map((heading) => heading.text())).toEqual([`복용약 ${firstId + 1}`])
    } finally {
      reopened.unmount()
    }
  } finally {
    page.unmount()
    confirm.mockRestore()
  }
})

it('한국 날짜 기준으로 종료일에는 복용 종료로 표시하지 않는다', () => {
  expect(hasMedicationEnded('2026-12-22', new Date('2026-12-22T14:59:59Z'))).toBe(false)
  expect(hasMedicationEnded('2026-12-22', new Date('2026-12-22T15:00:00Z'))).toBe(true)
  expect(hasMedicationEnded(null, new Date('2026-12-22T15:00:00Z'))).toBe(false)
})

function mountSchedule(load: (url: string, init?: RequestInit) => Promise<Response>) {
  const response = (data: unknown) => new Response(JSON.stringify({ data }))
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/api/auth/csrf') return response({ token: 'csrf' })
    if (url === '/api/medication-profiles') return response([
      { profileId: 1, name: '본인', relationship: 'SELF' },
      { profileId: 2, name: '아버지', relationship: 'PARENT' },
    ])
    if (url.endsWith('/medications')) return response([])
    return load(url, init)
  }))
  return mount(MedicationsView, {
    global: { plugins: [createPinia()], stubs: { RouterLink: RouterLinkStub } },
  })
}

const dose = { reminderId: 21, medicationId: 12, medicationName: '비타민 D', scheduledAt: '2026-12-23T00:00:00Z' }
const scheduleResponse = (next: typeof dose | null) => new Response(JSON.stringify({ data: { next } }))

it('오늘의 한 회차만 표시하고 저장 실패 후 재시도, 다음 회차, 재진입과 마지막 완료를 처리한다', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-22T23:00:00Z'))
  const queue = [dose, { ...dose, reminderId: 22, scheduledAt: '2026-12-23T09:00:00Z' }]
  let failed = false
  const load = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith('/next')) return scheduleResponse(queue[0] ?? null)
    if (!failed) {
      failed = true
      return new Response(null, { status: 503 })
    }
    if (init?.method !== 'PUT') throw new Error('예상하지 못한 요청')
    queue.shift()
    return new Response(null, { status: 204 })
  })
  const page = mountSchedule(load)
  await flushPromises()
  const card = page.get('.today-card')
  expect(card.text()).toContain('비타민 D · 오늘 09:00')
  expect(card.text()).not.toContain('18:00')
  const take = card.get('button')
  await take.trigger('click')
  await flushPromises()
  expect(card.get('[role=alert]').text()).toContain('다시 시도')
  expect(card.text()).toContain('09:00')
  await Promise.all([take.trigger('click'), take.trigger('click')])
  await flushPromises()
  expect(load.mock.calls.filter(([, init]) => init?.method === 'PUT')).toHaveLength(2)
  expect(load).toHaveBeenCalledWith('/api/medication-profiles/1/doses/21/taken', expect.objectContaining({
    method: 'PUT', credentials: 'include', headers: expect.objectContaining({ 'X-XSRF-TOKEN': 'csrf' }),
    body: JSON.stringify({ scheduledAt: dose.scheduledAt }),
  }))
  expect(card.text()).toContain('18:00')
  page.unmount()
  const reopened = mountSchedule(load)
  await flushPromises()
  expect(reopened.get('.today-card').text()).toContain('18:00')
  await reopened.get('.today-card button').trigger('click')
  await flushPromises()
  expect(reopened.get('.today-card').text()).toContain('예정된 복약 일정이 없어요')
  expect(reopened.get<HTMLButtonElement>('.today-card button').element.disabled).toBe(true)
})

it('대상을 바꾸면 늦게 도착한 본인 일정을 무시하고 가족 일정만 표시한다', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-22T23:00:00Z'))
  let finish: (result: Response) => void = () => {}
  const page = mountSchedule(async (url) => {
    if (url === '/api/medication-profiles/1/doses/next') return new Promise<Response>(resolve => { finish = resolve })
    if (url === '/api/medication-profiles/2/doses/next') return scheduleResponse({ ...dose, medicationName: '가족 약' })
    throw new Error('예상하지 못한 요청')
  })
  await flushPromises()
  await page.get('.profiles button:nth-child(2)').trigger('click')
  await flushPromises()
  finish(scheduleResponse(dose))
  await flushPromises()
  const text = page.get('.today-card').text()
  expect(text).toContain('아버지님의 다음 알림')
  expect(text).toContain('가족 약')
  expect(text).not.toContain('비타민 D')
})

it('조회 실패와 빈 일정을 구분하고 자정과 알림 시각 다음 분에 일정을 갱신한다', async () => {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
  vi.setSystemTime(new Date('2026-12-22T14:59:59Z'))
  const load = vi.fn()
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(scheduleResponse(null))
    .mockResolvedValueOnce(scheduleResponse({ ...dose, scheduledAt: '2026-12-22T15:00:00Z' }))
    .mockResolvedValueOnce(scheduleResponse(null))
  const page = mountSchedule(load)
  try {
    await flushPromises()
    expect(page.get('.today-card [role=alert]').text()).toContain('불러오지 못했어요')
    await page.get('.today-card button').trigger('click')
    await flushPromises()
    expect(page.get('.today-card').text()).toContain('예정된 복약 일정이 없어요')
    await vi.advanceTimersByTimeAsync(1000)
    await flushPromises()
    expect(page.get('.today-card time').text()).toBe('00:00')
    await vi.advanceTimersByTimeAsync(60_000)
    await flushPromises()
    expect(page.get('.today-card').text()).toContain('예정된 복약 일정이 없어요')
  } finally {
    page.unmount()
    vi.useRealTimers()
  }
})

it('목록 아래에서 오늘 완료 후 내일 일정을 보여 주고 한국 시간 자정부터 완료를 허용한다', async () => {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
  vi.setSystemTime(new Date('2026-12-23T14:59:59Z'))
  const tonight = { ...dose, scheduledAt: '2026-12-23T14:59:00Z' }
  const tomorrow = { ...dose, scheduledAt: '2026-12-24T14:59:00Z' }
  const load = vi.fn()
    .mockResolvedValueOnce(scheduleResponse(tonight))
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockResolvedValueOnce(scheduleResponse(tomorrow))
    .mockResolvedValueOnce(scheduleResponse(tomorrow))
  const page = mountSchedule(load)
  await flushPromises()
  const card = page.get('.medication-section + .today-card')
  const button = card.get<HTMLButtonElement>('button')
  expect(card.text()).toContain('다가오는 복약 일정')
  expect(card.text()).toContain('오늘 23:59')
  await button.trigger('click')
  await flushPromises()
  expect(card.text()).toContain('내일 23:59')
  expect(button.element.disabled).toBe(true)
  await button.trigger('click')
  expect(load).toHaveBeenCalledTimes(3)
  await vi.advanceTimersByTimeAsync(1000)
  await flushPromises()
  expect(card.text()).toContain('오늘 23:59')
  expect(button.element.disabled).toBe(false)
  page.unmount()
})

it('다음 반복일이 모레 이후라면 날짜와 요일을 표시하고 완료를 막는다', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-22T23:00:00Z'))
  const page = mountSchedule(async () => scheduleResponse({ ...dose, scheduledAt: '2026-12-30T00:00:00Z' }))
  await flushPromises()
  expect(page.get('.today-card').text()).toMatch(/12월 30일.*수.*09:00/)
  expect(page.get<HTMLButtonElement>('.today-card button').element.disabled).toBe(true)
})
