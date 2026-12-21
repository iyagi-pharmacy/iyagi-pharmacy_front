import { flushPromises, mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import ReservationsView from '../ReservationsView.vue'

it('수령 완료 목록에서 응답에 들어 있는 현장 결제액만 표시한다', async () => {
  const row = { pharmacyName: '한빛약국', pickupAt: '2026-12-21T14:30:00+09:00', reservationNumber: 'R-08' }
  const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(Response.json({
    success: true, data: { content: [
      { ...row, reservationId: 1, status: 'COMPLETED', additionalPaymentAmount: 8000 },
      { ...row, reservationId: 2, status: 'COMPLETED', additionalPaymentAmount: 0 },
      { ...row, reservationId: 3, status: 'COMPLETED' },
      { ...row, reservationId: 4, status: 'CONFIRMED', additionalPaymentAmount: 8000 },
    ] },
  }))
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { path: '/reservations', component: ReservationsView },
    { path: '/reservations/:id', component: { template: '<div />' } },
    { path: '/chat', name: 'pickup-chat-rooms', component: { template: '<div />' } },
  ] })
  await router.push('/reservations')
  const wrapper = mount(ReservationsView, { global: { plugins: [router] } })
  try {
    await flushPromises()
    expect(wrapper.get('[href="/reservations/1"] .row-payment').text()).toContain('8,000원')
    expect(wrapper.get('[href="/reservations/2"] .row-payment').text()).toContain('0원')
    expect(wrapper.find('[href="/reservations/3"] .row-payment').exists()).toBe(false)
    expect(wrapper.find('[href="/reservations/4"] .row-payment').exists()).toBe(false)
  } finally {
    wrapper.unmount()
    fetchMock.mockRestore()
  }
})
