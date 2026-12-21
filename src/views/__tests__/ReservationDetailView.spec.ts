import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import ReservationDetailView from '../ReservationDetailView.vue'

const detail = {
  reservationId: 8,
  reservationNumber: 'DL-0008',
  status: 'PENDING_CONFIRMATION' as const,
  pharmacy: { pharmacyId: 3, name: '한빛약국', address: '서울 영등포구', phone: '02-1234-5678' },
  consumer: { consumerId: 10, name: '김하늘' },
  pickupAt: '2026-12-21T10:00:00+09:00',
  prescription: { fileName: 'prescription.pdf' },
  requestMemo: '마스크 추가 요청',
  payment: {
    paymentId: 12,
    provider: 'KAKAO_PAY' as const,
    amount: 5000,
    status: 'PAID' as const,
    paidAt: '2026-12-20T21:10:00+09:00',
  },
  confirmedAt: null,
  completedAt: null,
  createdAt: '2026-12-20T21:10:00+09:00',
}

async function mountDetail(id = '8') {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/reservations/:id', name: 'reservation-detail', component: ReservationDetailView },
      { path: '/reservations', name: 'reservations', component: { template: '<div />' } },
      { path: '/chat/:id', name: 'chat', component: { template: '<div />' } },
    ],
  })
  await router.push(`/reservations/${id}`)
  await router.isReady()
  const wrapper = mount(ReservationDetailView, { global: { plugins: [router] } })
  await flushPromises()
  return wrapper
}

describe('소비자 예약 상세', () => {
  beforeEach(() => vi.restoreAllMocks())

  it('결제 승인으로 생성된 숫자형 예약의 상세 정보를 표시한다', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
      success: true,
      data: detail,
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    const wrapper = await mountDetail()

    expect(fetchMock).toHaveBeenCalledWith('/api/pickup-reservations/8', {
      credentials: 'include',
      signal: expect.any(AbortSignal),
    })
    expect(wrapper.text()).toContain('한빛약국')
    expect(wrapper.text()).toContain('DL-0008')
    expect(wrapper.text()).toContain('확인 대기')
    expect(wrapper.text()).toContain('prescription.pdf')
    expect(wrapper.text()).toContain('5,000원')
    expect(wrapper.text()).toContain('카카오페이')
    expect(wrapper.text()).toContain('마스크 추가 요청')
    expect(wrapper.find('a[href="/chat/8"]').exists()).toBe(false)
  })

  it.each([
    ['PENDING', '환불 처리 중'],
    ['COMPLETED', '환불 완료'],
    ['FAILED', '환불 처리 실패'],
    [null, ''],
  ])('거절된 예약에서 환불 상태 %s를 별도로 표시한다', async (refundStatus, label) => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({
      success: true,
      data: {
        ...detail,
        status: 'REJECTED',
        statusReason: '<b>조제 불가</b>',
        closedAt: detail.pickupAt,
        paymentStatus: 'REFUNDED',
        refundStatus,
        refundAmount: refundStatus === 'COMPLETED' ? 4500 : null,
        refundedAt: refundStatus === 'COMPLETED' ? detail.pickupAt : null,
      },
    }))
    const wrapper = await mountDetail()
    expect(wrapper.text()).toContain('거절됨')
    expect(wrapper.text()).toContain('<b>조제 불가</b>')
    expect(wrapper.text()).toContain('prescription.pdf')
    expect(wrapper.find('a[href="/chat/8"]').exists()).toBe(false)
    if (label) expect(wrapper.text()).toContain(label)
    else expect(wrapper.text()).not.toContain('환불 상태')
    if (refundStatus === 'COMPLETED') {
      expect(wrapper.text()).toContain('4,500원')
      expect(wrapper.text()).toContain('환불 완료 시각')
    } else {
      expect(wrapper.text()).not.toContain('환불 완료')
    }
  })

  it('확인 대기 예약을 취소하고 서버가 반환한 환불 상태를 표시한다', async () => {
    const cancellation = {
      reservationId: 8, status: 'CANCELLED', cancelledBy: 'CONSUMER',
      statusReason: '방문 불가', refundStatus: 'PENDING', closedAt: detail.pickupAt,
    }
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(Response.json({ success: true, data: detail }))
      .mockResolvedValueOnce(Response.json({ success: true, data: { token: 'csrf' } }))
      .mockResolvedValueOnce(Response.json({ success: true, data: cancellation }))
      .mockResolvedValueOnce(Response.json({ success: true, data: { ...detail, ...cancellation } }))
    const wrapper = await mountDetail()
    await wrapper.get('.cancel-trigger').trigger('click')
    const input = wrapper.get('textarea')
    await input.setValue('   ')
    expect(wrapper.get('button[type=submit]').attributes('disabled')).toBeDefined()
    await input.setValue('가'.repeat(501))
    expect(wrapper.get('button[type=submit]').attributes('disabled')).toBeDefined()
    await input.setValue(' 방문 불가 ')
    await wrapper.get('form').trigger('submit')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(fetchMock.mock.calls.filter(([path]) => path === '/api/pickup-reservations/8/cancel')).toHaveLength(1)
    expect(fetchMock).toHaveBeenCalledWith('/api/pickup-reservations/8/cancel', expect.objectContaining({
      method: 'POST', credentials: 'include', body: JSON.stringify({ statusReason: '방문 불가' }),
      headers: { 'Content-Type': 'application/json', 'X-XSRF-TOKEN': 'csrf' },
    }))
    expect(wrapper.text()).toContain('예약 취소됨')
    expect(wrapper.text()).toContain('환불 처리 중')
    expect(wrapper.text()).not.toContain('환불 완료')
    expect(wrapper.text()).toContain('prescription.pdf')
    expect(wrapper.find('.cancel-trigger').exists()).toBe(false)
    wrapper.unmount()
  })

  it('취소 경합으로 확정된 예약이 조회되면 취소 버튼을 숨긴다', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(Response.json({ success: true, data: detail }))
      .mockResolvedValueOnce(Response.json({ success: true, data: { token: 'csrf' } }))
      .mockResolvedValueOnce(Response.json({ success: false }, { status: 409 }))
      .mockResolvedValueOnce(Response.json({ success: true, data: { ...detail, status: 'CONFIRMED' } }))
    const wrapper = await mountDetail()
    await wrapper.get('.cancel-trigger').trigger('click')
    await wrapper.get('textarea').setValue('방문 불가')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(wrapper.text()).toContain('예약 상태가 변경되어 취소할 수 없습니다.')
    expect(wrapper.find('.cancel-trigger').exists()).toBe(false)
    expect(wrapper.get('a[href="/chat/8"]').text()).toBe('약국과 채팅')
    wrapper.unmount()
  })

  it.each([
    ['COMPLETED', 8000, '8,000원'],
    ['COMPLETED', 0, '0원'],
    ['COMPLETED', undefined, ''],
    ['CONFIRMED', 8000, ''],
  ])('예약 상태 %s와 현장 결제액 %s에 맞게 금액을 표시한다', async (status, amount, expected) => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(Response.json({
      success: true, data: { ...detail, status, additionalPaymentAmount: amount },
    })).mockResolvedValueOnce(Response.json({}, { status: 404 }))
    const wrapper = await mountDetail()
    const field = wrapper.findAll('dt').find(label => label.text() === '현장 결제 금액')
    if (expected) expect(field?.element.nextElementSibling?.textContent).toBe(expected)
    else expect(field).toBeUndefined()
    wrapper.unmount()
  })

  it('권한이 없는 예약은 접근 오류 화면으로 구분한다', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
      success: false,
      code: 'RESERVATION_ACCESS_DENIED',
      message: '예약에 접근할 권한이 없습니다.',
    }), { status: 403, headers: { 'Content-Type': 'application/json' } }))
    const wrapper = await mountDetail()

    expect(wrapper.get('h1').text()).toBe('예약을 열 수 없어요')
    expect(wrapper.text()).toContain('예약에 접근할 권한이 없습니다.')
    expect(wrapper.find('button').exists()).toBe(false)
    expect(wrapper.find('a[href="/reservations"]').exists()).toBe(true)
  })
})
