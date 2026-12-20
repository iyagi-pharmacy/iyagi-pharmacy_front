import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  completeStaffPickupReservation,
  confirmStaffPickupReservation,
  getActivePickupReservation,
  getPickupReservation,
  getPickupReservations,
  getStaffPickupReservations,
  PickupReservationError,
} from '../pickupReservations'

const detail = {
  reservationId: 8,
  reservationNumber: 'DL-0008',
  status: 'PENDING_CONFIRMATION',
  pharmacy: { pharmacyId: 3, name: '한빛약국', address: '서울 영등포구', phone: '02-1234-5678' },
  consumer: { consumerId: 10, name: '김하늘' },
  pickupAt: '2026-12-21T10:00:00+09:00',
  prescription: { fileName: 'prescription.pdf' },
  requestMemo: '마스크 추가 요청',
  payment: { paymentId: 12, provider: 'KAKAO_PAY', amount: 5000, status: 'PAID' },
  confirmedAt: null,
  completedAt: null,
  createdAt: '2026-12-20T21:10:00+09:00',
}

describe('픽업 예약 상세 API', () => {
  beforeEach(() => vi.restoreAllMocks())

  it('로그인 세션으로 숫자형 예약 ID의 상세를 조회한다', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
      success: true,
      data: detail,
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }))

    await expect(getPickupReservation(8)).resolves.toEqual(detail)
    expect(fetchMock).toHaveBeenCalledWith('/api/pickup-reservations/8', {
      credentials: 'include',
      signal: undefined,
    })
  })

  it.each([
    [403, 'RESERVATION_ACCESS_DENIED', '예약에 접근할 권한이 없습니다.'],
    [404, 'RESERVATION_NOT_FOUND', '예약 정보를 찾을 수 없습니다.'],
  ])('%i 오류의 코드와 메시지를 보존한다', async (status, code, message) => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
      success: false,
      code,
      message,
    }), { status, headers: { 'Content-Type': 'application/json' } }))

    const error = await getPickupReservation(8).catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(PickupReservationError)
    expect(error).toMatchObject({ status, code, message })
  })

  it('소비자 목록·진행 예약과 담당자 목록을 각각의 API에서 조회한다', async () => {
    const page = { content: [], page: 0, size: 20, totalElements: 0, totalPages: 0 }
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify({
      success: true,
      data: page,
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }))

    await getPickupReservations({ status: 'CONFIRMED', page: 0, size: 20 })
    await getStaffPickupReservations({ page: 0, size: 50 })
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ success:true, data:null }), {
      status:200, headers:{ 'Content-Type':'application/json' },
    }))
    await expect(getActivePickupReservation()).resolves.toBeNull()

    expect(fetchMock).toHaveBeenNthCalledWith(1, '/api/pickup-reservations?page=0&size=20&status=CONFIRMED', {
      credentials:'include', signal:undefined,
    })
    expect(fetchMock).toHaveBeenNthCalledWith(2, '/api/staff/pickup-reservations?page=0&size=50', {
      credentials:'include', signal:undefined,
    })
    expect(fetchMock).toHaveBeenNthCalledWith(3, '/api/pickup-reservations/active', {
      credentials:'include', signal:undefined,
    })
  })

  it('담당자 확정과 완료 요청에 CSRF 토큰과 완료 금액을 전송한다', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      if (input === '/api/auth/csrf') return new Response(JSON.stringify({
        success:true, data:{ token:'csrf-token' },
      }), { status:200, headers:{ 'Content-Type':'application/json' } })
      const action = String(input).endsWith('/confirm')
        ? { reservationId:8, status:'CONFIRMED', confirmedAt:'2026-12-20T22:00:00+09:00', chatRoomId:15 }
        : { reservationId:8, status:'COMPLETED', additionalPaymentAmount:8000, completedAt:'2026-12-21T10:20:00+09:00' }
      return new Response(JSON.stringify({ success:true, data:action }), {
        status:200, headers:{ 'Content-Type':'application/json' },
      })
    })

    await confirmStaffPickupReservation(8)
    await completeStaffPickupReservation(8, 8000)

    expect(fetchMock).toHaveBeenCalledWith('/api/staff/pickup-reservations/8/confirm', expect.objectContaining({
      method:'POST', credentials:'include', headers:{ 'X-XSRF-TOKEN':'csrf-token' },
    }))
    expect(fetchMock).toHaveBeenCalledWith('/api/staff/pickup-reservations/8/complete', expect.objectContaining({
      method:'POST',
      headers:{ 'X-XSRF-TOKEN':'csrf-token', 'Content-Type':'application/json' },
      body:JSON.stringify({ additionalPaymentAmount:8000 }),
    }))
  })
})
