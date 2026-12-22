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
