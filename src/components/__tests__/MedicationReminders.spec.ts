import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import MedicationReminders from '../MedicationReminders.vue'
import type { MedicationReminder } from '../../types/contracts'

afterEach(() => vi.unstubAllGlobals())

it('저장 실패 시 선택을 유지하고, 아침·저녁 알림을 각각 등록한다', async () => {
  const reminders: MedicationReminder[] = []
  const payloads: unknown[] = []
  const response = (data: unknown, status = 200) => new Response(JSON.stringify({ data }), { status })
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/api/auth/csrf') return response({ token: 'csrf' })
    if (url !== '/api/medications/12/reminders') throw new Error('예상하지 못한 요청')
    if (init?.method !== 'POST') return response(reminders)

    expect(init).toMatchObject({ credentials: 'include', headers: { 'X-XSRF-TOKEN': 'csrf', 'Content-Type': 'application/json' } })
    const input = JSON.parse(String(init.body)) as { localTime: string; weekdays: number[] }
    payloads.push(input)
    if (payloads.length === 1) {
      return new Response(JSON.stringify({ code: 'COMMON_001' }), { status: 400 })
    }
    const created: MedicationReminder = {
      ...input, reminderId: payloads.length, medicationId: 12, reminderType: 'DOSE',
      timeZone: 'Asia/Seoul', active: true, nextTriggerAt: input.localTime === '08:30' ? '2026-12-22T23:30:00Z' : null,
    }
    reminders.push(created)
    return response(created, 201)
  })
  vi.stubGlobal('fetch', fetchMock)
  const wrapper = mount(MedicationReminders, { props: { medicationId: 12 } })
  try {
    await flushPromises()
    const time = wrapper.get<HTMLInputElement>('#medication-reminder-time')
    const buttons = wrapper.findAll('.weekday-buttons button')
    const form = wrapper.get('form')
    await time.setValue('08:30')
    await form.trigger('submit')
    expect(wrapper.get('[role="alert"]').text()).toContain('요일을 하나 이상')
    expect(payloads).toHaveLength(0)
    for (const index of [4, 0, 2]) await buttons[index]?.trigger('click')
    await form.trigger('submit')
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('확인해 주세요')
    expect(time.element.value).toBe('08:30')
    expect(buttons[2]?.attributes('aria-pressed')).toBe('true')

    await form.trigger('submit')
    await flushPromises()
    expect(wrapper.get('.reminder-list').text()).toContain('월 · 수 · 금')
    expect(wrapper.get('.reminder-list').text()).toContain('2026. 12. 23.')
    expect(wrapper.get('.reminder-list').text()).toContain('오전 8:30')
    expect(fetchMock).toHaveBeenLastCalledWith('/api/medications/12/reminders', expect.objectContaining({ credentials: 'include' }))

    await time.setValue('20:00')
    await buttons[7]?.trigger('click')
    await form.trigger('submit')
    await flushPromises()
    expect(payloads).toEqual([
      { localTime: '08:30', weekdays: [1, 3, 5] },
      { localTime: '08:30', weekdays: [1, 3, 5] },
      { localTime: '20:00', weekdays: [1, 2, 3, 4, 5, 6, 7] },
    ])
    expect(wrapper.findAll('.reminder-list li')).toHaveLength(2)
    expect(wrapper.get('.reminder-list').text()).toContain('예정된 알림 없음')
  } finally {
    wrapper.unmount()
  }
})

it('접근할 수 없는 복용약의 알림 조회 오류를 표시한다', async () => {
  vi.stubGlobal('fetch', vi.fn(async () =>
    new Response(JSON.stringify({ code: 'MEDICATION_NOT_FOUND' }), { status: 404 }),
  ))
  const wrapper = mount(MedicationReminders, { props: { medicationId: 12 } })
  try {
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('접근할 수 없어요')
  } finally {
    wrapper.unmount()
  }
})

it('수정 취소와 실패 시 입력을 보존하고 확인한 알림만 삭제한다', async () => {
  const first: MedicationReminder = {
    medicationId: 12, reminderId: 5, reminderType: 'DOSE', localTime: '08:00', weekdays: [1],
    timeZone: 'Asia/Seoul', active: true, nextTriggerAt: null,
  }
  const second = { ...first, reminderId: 6, localTime: '21:00' }
  let current = first
  let failEdit = true
  let failDelete = true
  const response = (data: unknown) => new Response(JSON.stringify({ data }))
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/api/auth/csrf') return response({ token: 'csrf' })
    if (url === '/api/medications/12/reminders') return response([current, second])
    if (url !== '/api/reminders/5') throw new Error('잘못된 대상')
    if (init?.method === 'PATCH') {
      if (failEdit) return new Response(JSON.stringify({ message: '수정 실패' }), { status: 400 })
      current = { ...current, ...JSON.parse(String(init.body)) }
      return response(current)
    }
    if (init?.method === 'DELETE') {
      if (failDelete) return new Response(JSON.stringify({ message: '삭제 실패' }), { status: 403 })
      return new Response(null, { status: 204 })
    }
    throw new Error('잘못된 요청')
  })
  vi.stubGlobal('fetch', fetchMock)
  const wrapper = mount(MedicationReminders, { props: { medicationId: 12 } })
  try {
    await flushPromises()
    const input = wrapper.get<HTMLInputElement>('input[type=time]')
    await input.setValue('12:00')
    await wrapper.get('.edit').trigger('click')
    expect(input.element.value).toBe('08:00')
    await input.setValue('09:00')
    await wrapper.get('form .btn--secondary').trigger('click')
    expect(input.element.value).toBe('12:00')
    await wrapper.get('.edit').trigger('click')
    await input.setValue('10:15')
    await wrapper.get('.weekday-buttons button:nth-child(3)').trigger('click')
    await wrapper.get('input[type=checkbox]').setValue(false)
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(wrapper.get('form [role=alert]').text()).toBe('수정 실패')
    expect(input.element.value).toBe('10:15')
    expect(wrapper.get('.reminder-list').text()).toContain('08:00')
    failEdit = false
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(fetchMock).toHaveBeenCalledWith('/api/reminders/5', expect.objectContaining({
      method: 'PATCH', credentials: 'include', headers: expect.objectContaining({ 'X-XSRF-TOKEN': 'csrf' }),
      body: JSON.stringify({ localTime: '10:15', weekdays: [1, 3], active: false }),
    }))
    expect(wrapper.get('.reminder-list li').text()).toContain('비활성')
    expect(input.element.value).toBe('12:00')
    const dialog = wrapper.get<HTMLDialogElement>('dialog')
    dialog.element.showModal = vi.fn()
    dialog.element.close = vi.fn()
    await wrapper.get('.delete').trigger('click')
    expect(dialog.element.showModal).toHaveBeenCalled()
    expect(dialog.text()).toContain('10:15')
    await dialog.get('.btn--secondary').trigger('click')
    expect(dialog.element.close).toHaveBeenCalledOnce()
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(false)
    await wrapper.get('.delete').trigger('click')
    await dialog.get('.confirm').trigger('click')
    await flushPromises()
    expect(dialog.get('[role=alert]').text()).toBe('삭제 실패')
    expect(wrapper.findAll('.reminder-list li')).toHaveLength(2)
    failDelete = false
    await dialog.get('.confirm').trigger('click')
    await flushPromises()
    expect(fetchMock).toHaveBeenLastCalledWith('/api/reminders/5', expect.objectContaining({
      method: 'DELETE', credentials: 'include', headers: { 'X-XSRF-TOKEN': 'csrf' },
    }))
    expect(wrapper.findAll('.reminder-list li')).toHaveLength(1)
    expect(wrapper.get('.reminder-list').text()).toContain('21:00')
    expect(dialog.element.close).toHaveBeenCalledTimes(2)
  } finally {
    wrapper.unmount()
  }
})
