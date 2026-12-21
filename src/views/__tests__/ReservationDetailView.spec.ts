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
