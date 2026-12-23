import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { afterEach, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import StaffReservationView from '../StaffReservationView.vue'

const url = '/api/staff/pickup-reservations/8'
const detail = {
  reservationId: 8,
  reservationNumber: 'DL-0008',
  status: 'PENDING_CONFIRMATION',
  pharmacy: { pharmacyId: 3, name: '한빛약국' },
  consumer: { consumerId: 10, name: '김하늘' },
  pickupAt: '2026-12-21T10:00:00+09:00',
  prescription: { fileName: 'prescription.pdf' },
  payment: { amount: 5000, status: 'PAID' },
}
const rejected = {
  reservationId: 8,
  status: 'REJECTED',
  statusReason: '재고 부족',
  refundStatus: 'FAILED',
}

async function mountDetail() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/staff/reservations/:id', component: StaffReservationView },
      { path: '/staff', component: { template: '<div />' } },
      { path: '/staff/chat/:id', component: { template: '<div />' } },
    ],
  })
  await router.push('/staff/reservations/8')
  const wrapper = mount(StaffReservationView, { global: { plugins: [createPinia(), router] } })
  await flushPromises()
  return wrapper
}

afterEach(() => vi.restoreAllMocks())

it('사유를 검증하고 한 번만 제출한 뒤 거절 및 환불 결과를 표시한다', async () => {
  let respond: (response: Response) => void = () => {}
  const result = new Promise<Response>((resolve) => { respond = resolve })
  const fetchMock = vi.spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(Response.json({ success: true, data: detail }))
    .mockResolvedValueOnce(Response.json({ success: true, data: { token: 'csrf' } }))
    .mockReturnValueOnce(result)
    .mockResolvedValueOnce(Response.json({ success: true, data: { ...detail, ...rejected } }))
  const wrapper = await mountDetail()
  await wrapper.get('.rejection-button').trigger('click')
  const input = wrapper.get('textarea')
  const submit = wrapper.get('button[type=submit]')
  expect(input.attributes('maxlength')).toBe('500')
  await input.setValue('   ')
  expect(submit.attributes('disabled')).toBeDefined()
  await input.setValue('가'.repeat(501))
  expect(submit.attributes('disabled')).toBeDefined()
  await input.setValue(' 재고 부족 ')
  expect(wrapper.text()).toContain('7 / 500')
  await wrapper.get('form').trigger('submit')
  await wrapper.get('form').trigger('submit')
  await flushPromises()
  expect(fetchMock.mock.calls.filter(([path]) => path === `${url}/reject`)).toHaveLength(1)
  expect(fetchMock).toHaveBeenCalledWith(`${url}/reject`, expect.objectContaining({
    credentials: 'include',
    headers: { 'X-XSRF-TOKEN': 'csrf', 'Content-Type': 'application/json' },
    body: JSON.stringify({ statusReason: '재고 부족' }),
  }))
  respond(Response.json({ success: true, data: rejected }))
  await flushPromises()
  expect(wrapper.find('[role=dialog]').exists()).toBe(false)
  expect(wrapper.find('.rejection-button').exists()).toBe(false)
  expect(wrapper.text()).not.toContain('처방전 확인')
  expect(wrapper.text()).not.toContain('소비자와 채팅')
  expect(wrapper.text()).toContain('거절됨')
  expect(wrapper.text()).toContain('재고 부족')
  expect(wrapper.text()).toContain('환불 처리 실패')
  wrapper.unmount()
})

it.each(['conflict', 'network'])('%s 오류 뒤 예약을 재조회한다', async (failure) => {
  const fetchMock = vi.spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(Response.json({ success: true, data: detail }))
    .mockResolvedValueOnce(Response.json({ success: true, data: { token: 'csrf' } }))
  if (failure === 'conflict') {
    fetchMock.mockResolvedValueOnce(Response.json({ success: false }, { status: 409 }))
  } else {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
  }
  fetchMock.mockResolvedValueOnce(Response.json({
    success: true,
    data: failure === 'conflict' ? { ...detail, ...rejected } : detail,
  }))
  const wrapper = await mountDetail()
  await wrapper.get('.rejection-button').trigger('click')
  await wrapper.get('textarea').setValue('재고 부족')
  await wrapper.get('form').trigger('submit')
  await flushPromises()
  expect(fetchMock).toHaveBeenNthCalledWith(4, url, expect.anything())
  if (failure === 'conflict') {
    expect(wrapper.text()).toContain('이미 처리된 예약')
    expect(wrapper.find('[role=dialog]').exists()).toBe(false)
  } else {
    expect(wrapper.get('textarea').element.value).toBe('재고 부족')
    expect(wrapper.get('button[type=submit]').attributes('disabled')).toBeUndefined()
  }
  wrapper.unmount()
})


it('담당자는 확정된 예약을 취소할 수 있고 이후 처방전과 수령 완료 동작이 사라진다', async () => {
  const confirmed = { ...detail, status: 'CONFIRMED' }
  const cancelled = {
    reservationId: 8, status: 'CANCELLED', cancelledBy: 'PHARMACY_STAFF',
    statusReason: '수급 문제', refundStatus: 'COMPLETED', refundAmount: 5000,
  }
  const fetchMock = vi.spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(Response.json({ success: true, data: confirmed }))
    .mockResolvedValueOnce(Response.json({ success: true, data: { token: 'csrf' } }))
    .mockResolvedValueOnce(Response.json({ success: true, data: cancelled }))
    .mockResolvedValueOnce(Response.json({ success: true, data: { ...detail, ...cancelled } }))
  const wrapper = await mountDetail()
  expect(wrapper.find('.rejection-button').exists()).toBe(false)
  await wrapper.get('.cancel-trigger').trigger('click')
  await wrapper.get('textarea').setValue('수급 문제')
  await wrapper.get('form').trigger('submit')
  await flushPromises()

  expect(fetchMock).toHaveBeenCalledWith(`${url}/cancel`, expect.objectContaining({
    body: JSON.stringify({ statusReason: '수급 문제' }),
  }))
  expect(wrapper.text()).toContain('예약 취소됨')
  expect(wrapper.text()).toContain('수급 문제')
  expect(wrapper.text()).toContain('환불 완료')
  expect(wrapper.text()).not.toContain('픽업 완료 처리')
  expect(wrapper.text()).not.toContain('처방전 확인')
  wrapper.unmount()
})

it('현장 결제 금액 8,000원을 전송하고 실패 후 같은 값을 다시 보낼 수 있다', async () => {
  const csrf = () => Response.json({ success: true, data: { token: 'csrf' } })
  const fetchMock = vi.spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(Response.json({ success: true, data: { ...detail, status: 'CONFIRMED' } }))
    .mockResolvedValueOnce(csrf())
    .mockResolvedValueOnce(Response.json({ success: false, message: '완료 처리 오류' }, { status: 500 }))
    .mockResolvedValueOnce(csrf())
    .mockResolvedValueOnce(Response.json({ success: true, data: { status: 'COMPLETED', additionalPaymentAmount: 8000 } }))
    .mockResolvedValueOnce(Response.json({}, { status: 404 }))
  const wrapper = await mountDetail()
  await wrapper.findAll('button').find(button => button.text() === '픽업 완료 처리')!.trigger('click')
  const input = wrapper.get<HTMLInputElement>('#payment-amount')
  const submit = wrapper.get('.btn--wide')
  expect(input.element.value).toBe('0')
  expect(submit.attributes('disabled')).toBeUndefined()
  await input.setValue('1.5')
  expect(submit.attributes('disabled')).toBeDefined()
  await input.setValue('8000')
  await submit.trigger('click')
  await flushPromises()
  expect(input.element.value).toBe('8000')
  expect(wrapper.get('[role=dialog]').text()).toContain('완료 처리 오류')
  await submit.trigger('click')
  await flushPromises()

  const requests = fetchMock.mock.calls.filter(([path]) => path === `${url}/complete`)
  expect(requests.map(([, options]) => options?.body)).toEqual([
    JSON.stringify({ additionalPaymentAmount: 8000 }), JSON.stringify({ additionalPaymentAmount: 8000 }),
  ])
  expect(wrapper.text()).toContain('현장 결제 금액 8,000원')
  wrapper.unmount()
})
