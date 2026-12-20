export const PICKUP_PAYMENT_API = {
  preparations: '/api/pickup-reservations/payment-preparations',
  confirm: (paymentAttemptId: number) =>
    `/api/pickup-reservations/payment-attempts/${paymentAttemptId}/confirm`,
} as const

export type PaymentProvider = 'KAKAO_PAY'

export interface PaymentPreparationRequest {
  pharmacyId: number
  prescription: File
  pickupAt: string
  requestMemo?: string
  paymentProvider: PaymentProvider
}

export interface PaymentPreparation {
  paymentAttemptId: number
  paymentProvider: PaymentProvider
  amount: number
  redirectUrl: string
}

export interface PaymentConfirmation {
  reservationId: number
  status: 'PENDING_CONFIRMATION'
  paymentStatus: 'PAID'
}

interface ApiEnvelope<T> {
  success: boolean
  data?: T
  message?: string
}

async function readEnvelope<T>(response: Response): Promise<T> {
  const body = (await response.json().catch(() => ({}))) as ApiEnvelope<T>
  if (!response.ok || !body.success || body.data === undefined) {
    throw new Error(body.message || '결제 요청을 처리하지 못했어요.')
  }
  return body.data
}

async function getCsrfToken() {
  const response = await fetch('/api/auth/csrf', { credentials: 'include' })
  const body = (await response.json().catch(() => ({}))) as {
    data?: { token?: string }
    message?: string
  }
  if (!response.ok || !body.data?.token) {
    throw new Error(body.message || '요청 보안 정보를 가져오지 못했어요.')
  }
  return body.data.token
}

export async function preparePickupPayment(request: PaymentPreparationRequest) {
  const formData = new FormData()
  formData.append('pharmacyId', String(request.pharmacyId))
  formData.append('prescription', request.prescription)
  formData.append('pickupAt', request.pickupAt)
  if (request.requestMemo?.trim()) formData.append('requestMemo', request.requestMemo.trim())
  formData.append('paymentProvider', request.paymentProvider)

  const csrfToken = await getCsrfToken()
  const response = await fetch(PICKUP_PAYMENT_API.preparations, {
    method: 'POST',
    credentials: 'include',
    headers: { 'X-XSRF-TOKEN': csrfToken },
    body: formData,
  })
  return readEnvelope<PaymentPreparation>(response)
}

export async function confirmKakaoPickupPayment(paymentAttemptId: number, pgToken: string) {
  const csrfToken = await getCsrfToken()
  const response = await fetch(PICKUP_PAYMENT_API.confirm(paymentAttemptId), {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-XSRF-TOKEN': csrfToken,
    },
    body: JSON.stringify({ pgToken }),
  })
  return readEnvelope<PaymentConfirmation>(response)
}
