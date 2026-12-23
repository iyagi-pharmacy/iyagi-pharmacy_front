export type PickupReservationStatus =
  | 'PENDING_CONFIRMATION'
  | 'CONFIRMED'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'REJECTED'

export type PickupPaymentStatus = 'READY' | 'PAID' | 'FAILED' | 'REFUNDED'

export interface PickupRejectionFields {
  cancelledBy?: 'CONSUMER' | 'PHARMACY_STAFF' | null
  statusReason?: string | null
  closedAt?: string | null
  paymentStatus?: PickupPaymentStatus
  refundStatus?: 'PENDING' | 'COMPLETED' | 'FAILED' | null
  refundAmount?: number | null
  refundedAt?: string | null
}

export interface PickupReservationDetail extends PickupRejectionFields {
  additionalPaymentAmount?: number | null
  reservationId: number
  reservationNumber: string
  status: PickupReservationStatus
  pharmacy: { pharmacyId: number; name: string; address: string | null; phone: string | null }
  consumer: { consumerId: number; name: string }
  pickupAt: string
  prescription: { fileName: string }
  requestMemo?: string | null
  payment: {
    paymentId: number
    provider: 'KAKAO_PAY'
    amount: number
    status: PickupPaymentStatus
    paidAt?: string | null
  }
  confirmedAt?: string | null
  completedAt?: string | null
  createdAt: string
}

export interface PickupReservationListItem extends PickupRejectionFields {
  additionalPaymentAmount?: number | null
  reservationId: number
  reservationNumber: string
  pharmacyId: number
  pharmacyName: string
  pickupAt: string
  status: PickupReservationStatus
  prescriptionFileName: string
  requestMemo?: string | null
  paymentAmount: number
  paymentStatus: PickupPaymentStatus
  createdAt: string
}

export interface StaffPickupReservationListItem extends PickupRejectionFields {
  additionalPaymentAmount?: number | null
  reservationId: number
  reservationNumber: string
  consumerId: number
  consumerName: string
  pickupAt: string
  status: PickupReservationStatus
  prescriptionFileName: string
  requestMemo?: string | null
  paymentAmount: number
  paymentStatus: PickupPaymentStatus
  createdAt: string
}

export interface StaffPickupReservationDetail extends PickupRejectionFields {
  reservationId: number
  reservationNumber: string
  status: PickupReservationStatus
  consumer: { consumerId: number; name: string; phone?: string | null }
  pharmacy: { pharmacyId: number; name: string }
  pickupAt: string
  prescription: { fileName: string }
  requestMemo?: string | null
  payment: PickupReservationDetail['payment']
  additionalPaymentAmount?: number | null
  confirmedAt?: string | null
  completedAt?: string | null
  createdAt: string
}

export interface PickupReservationPage<T> {
  content: T[]
  page: number
  size: number
  totalElements: number
  totalPages: number
}

interface ApiEnvelope<T> { success: boolean; data?: T; code?: string; message?: string }

export class PickupReservationError extends Error {
  constructor(message: string, public status: number, public code?: string) {
    super(message)
    this.name = 'PickupReservationError'
  }
}

export async function getPickupReservation(reservationId: number, signal?: AbortSignal) {
  const response = await fetch(`/api/pickup-reservations/${reservationId}`, {
    credentials: 'include', signal,
  })
  const body = (await response.json().catch(() => ({}))) as ApiEnvelope<PickupReservationDetail>
  if (!response.ok || !body.success || !body.data) {
    const fallback = response.status === 403
      ? '예약에 접근할 권한이 없습니다.'
      : response.status === 404
        ? '예약 정보를 찾을 수 없습니다.'
        : '예약 정보를 불러오지 못했어요.'
    throw new PickupReservationError(body.message || fallback, response.status, body.code)
  }
  return body.data
}

async function readEnvelope<T>(response: Response): Promise<T> {
  const body = (await response.json().catch(() => ({}))) as ApiEnvelope<T>
  if (!response.ok || !body.success || body.data === undefined) {
    const fallback = response.status === 403
      ? '예약에 접근할 권한이 없습니다.'
      : response.status === 404
        ? '예약 정보를 찾을 수 없습니다.'
        : response.status === 409
          ? '현재 예약 상태에서는 처리할 수 없습니다.'
          : '예약 요청을 처리하지 못했어요.'
    throw new PickupReservationError(body.message || fallback, response.status, body.code)
  }
  return body.data
}

function pageQuery(options: { status?: PickupReservationStatus; page?: number; size?: number }) {
  const query = new URLSearchParams({
    page: String(options.page ?? 0),
    size: String(options.size ?? 20),
  })
  if (options.status) query.set('status', options.status)
  return query
}

export async function getPickupReservations(
  options: { status?: PickupReservationStatus; page?: number; size?: number } = {},
  signal?: AbortSignal,
) {
  const response = await fetch(`/api/pickup-reservations?${pageQuery(options)}`, {
    credentials: 'include', signal,
  })
  return readEnvelope<PickupReservationPage<PickupReservationListItem>>(response)
}

export async function getActivePickupReservation(signal?: AbortSignal) {
  const response = await fetch('/api/pickup-reservations/active', {
    credentials: 'include', signal,
  })
  return readEnvelope<PickupReservationListItem | null>(response)
}

export async function getStaffPickupReservations(
  options: { status?: PickupReservationStatus; page?: number; size?: number } = {},
  signal?: AbortSignal,
) {
  const response = await fetch(`/api/staff/pickup-reservations?${pageQuery(options)}`, {
    credentials: 'include', signal,
  })
  return readEnvelope<PickupReservationPage<StaffPickupReservationListItem>>(response)
}

export async function getStaffPickupReservation(reservationId: number, signal?: AbortSignal) {
  const response = await fetch(`/api/staff/pickup-reservations/${reservationId}`, {
    credentials: 'include', signal,
  })
  return readEnvelope<StaffPickupReservationDetail>(response)
}

export async function getStaffPickupPrescription(reservationId: number) {
  const response = await fetch(`/api/staff/pickup-reservations/${reservationId}/prescription`, {
    credentials: 'include',
  })
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as ApiEnvelope<never>
    throw new PickupReservationError(body.message || '처방전을 불러오지 못했어요.', response.status, body.code)
  }
  return response.blob()
}

async function getCsrfToken(signal?: AbortSignal) {
  const response = await fetch('/api/auth/csrf', { credentials: 'include', signal })
  const body = (await response.json().catch(() => ({}))) as ApiEnvelope<{ token?: string }>
  if (!response.ok || !body.data?.token) {
    throw new PickupReservationError(body.message || '요청 보안 정보를 가져오지 못했어요.', response.status)
  }
  return body.data.token
}

async function postReservationAction<T>(reservationId: number, action: 'confirm' | 'complete' | 'reject' | 'cancel', body?: object, signal?: AbortSignal, audience: 'consumer' | 'staff' = 'staff') {
  const csrfToken = await getCsrfToken(signal)
  const response = await fetch(`/api/${audience === 'staff' ? 'staff/' : ''}pickup-reservations/${reservationId}/${action}`, {
    method: 'POST',
    credentials: 'include',
    ...(signal ? { signal } : {}),
    headers: {
      'X-XSRF-TOKEN': csrfToken,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  return readEnvelope<T>(response)
}

export function confirmStaffPickupReservation(reservationId: number) {
  return postReservationAction<{
    reservationId: number
    status: 'CONFIRMED'
    confirmedAt: string
    chatRoomId: number
  }>(reservationId, 'confirm')
}

export function completeStaffPickupReservation(reservationId: number, additionalPaymentAmount: number) {
  return postReservationAction<{
    reservationId: number
    status: 'COMPLETED'
    additionalPaymentAmount: number
    completedAt: string
  }>(reservationId, 'complete', { additionalPaymentAmount })
}

export function rejectStaffPickupReservation(reservationId: number, statusReason: string, signal?: AbortSignal) {
  return postReservationAction<PickupRejectionFields & {
    reservationId: number
    status: 'REJECTED'
  }>(reservationId, 'reject', { statusReason }, signal)
}


export type PickupCancellationResult = PickupRejectionFields & {
  reservationId: number
  status: 'CANCELLED'
}

export function cancelPickupReservation(
  reservationId: number, statusReason: string, audience: 'consumer' | 'staff', signal?: AbortSignal,
) {
  return postReservationAction<PickupCancellationResult>(reservationId, 'cancel', { statusReason }, signal, audience)
}

export function pickupReservationStatusLabel(
  status: PickupReservationStatus,
  cancelledBy?: PickupRejectionFields['cancelledBy'],
  audience: 'consumer' | 'staff' = 'consumer',
) {
  if (status === 'CANCELLED') {
    if (audience === 'staff' && cancelledBy === 'CONSUMER') return '고객 취소'
    if (audience === 'consumer' && cancelledBy === 'PHARMACY_STAFF') return '약국 취소'
    return '예약 취소됨'
  }
  return { PENDING_CONFIRMATION: '확인 대기', CONFIRMED: '예약 확정', COMPLETED: '수령 완료', REJECTED: '거절됨' }[status]
}

export async function updateStaffPickupRequestMemo(reservationId: number, requestMemo: string, signal?: AbortSignal) {
  const csrfToken = await getCsrfToken(signal)
  const response = await fetch(`/api/staff/pickup-reservations/${reservationId}/request-memo`, {
    method: 'PATCH',
    credentials: 'include',
    signal,
    headers: { 'X-XSRF-TOKEN': csrfToken, 'Content-Type': 'application/json' },
    body: JSON.stringify({ requestMemo }),
  })
  return readEnvelope<{ requestMemo: string | null }>(response)
}
