export const PARTNERSHIP_API = {
  application: '/api/pharmacy-partnerships',
  myApplication: '/api/pharmacy-partnerships/me',
} as const

export type PartnershipApplicationStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'TERMINATED'
export type WeekdayKey = '1' | '2' | '3' | '4' | '5' | '6' | '7'

export interface OpeningHourRequest {
  opensAt: string
  closesAt: string
}

export interface PartnershipApplicationRequest {
  externalCode: string
  pharmacyName: string
  pharmacyAddress: string
  pharmacyPhone: string
  ownerName: string
  pharmacistLicenseNumber: string
  openingHours: Partial<Record<WeekdayKey, OpeningHourRequest>>
  holidayOpeningHours: OpeningHourRequest | null
  ownerConfirmed: true
}

export interface PartnershipApplicationSummary {
  status: PartnershipApplicationStatus
  rejectionReason?: string | null
  externalCode?: string
  pharmacyName?: string
  pharmacyAddress?: string
  pharmacyPhone?: string
  ownerName?: string
  pharmacistLicenseNumber?: string
  openingHours?: Partial<Record<WeekdayKey, OpeningHourRequest>>
  holidayOpeningHours?: OpeningHourRequest | null
  hasPharmacistLicense?: boolean
  hasPharmacyRegistration?: boolean
}

interface ApiEnvelope<T> { success: boolean; data?: T; message?: string }

async function readEnvelope<T>(response: Response): Promise<T> {
  const body = (await response.json().catch(() => ({}))) as ApiEnvelope<T>
  if (!response.ok || !body.success || body.data === undefined) throw new Error(body.message || '요청을 처리하지 못했어요.')
  return body.data
}

export async function getMyPartnershipApplication(signal?: AbortSignal) {
  const response = await fetch(PARTNERSHIP_API.myApplication, { credentials: 'include', signal })
  return readEnvelope<PartnershipApplicationSummary | null>(response)
}

async function getCsrfToken() {
  const response = await fetch('/api/auth/csrf', { credentials: 'include' })
  const body = (await response.json().catch(() => ({}))) as { data?: { token?: string }; message?: string }
  if (!response.ok || !body.data?.token) throw new Error(body.message || '요청 보안 정보를 가져오지 못했어요.')
  return body.data.token
}

export async function createPartnershipApplication(
  application: PartnershipApplicationRequest,
  pharmacistLicense: File,
  pharmacyRegistration: File,
) {
  const formData = new FormData()
  formData.append('application', new Blob([JSON.stringify(application)], { type: 'application/json' }))
  formData.append('pharmacistLicense', pharmacistLicense)
  formData.append('pharmacyRegistration', pharmacyRegistration)
  const csrfToken = await getCsrfToken()
  const response = await fetch(PARTNERSHIP_API.application, {
    method: 'POST', credentials: 'include', headers: { 'X-XSRF-TOKEN': csrfToken }, body: formData,
  })
  return readEnvelope<PartnershipApplicationSummary>(response)
}

export async function updatePartnershipApplication(
  application: PartnershipApplicationRequest,
  pharmacistLicense?: File | null,
  pharmacyRegistration?: File | null,
) {
  const formData = new FormData()
  formData.append('application', new Blob([JSON.stringify(application)], { type:'application/json' }))
  if (pharmacistLicense) formData.append('pharmacistLicense', pharmacistLicense)
  if (pharmacyRegistration) formData.append('pharmacyRegistration', pharmacyRegistration)
  const csrfToken = await getCsrfToken()
  const response = await fetch(PARTNERSHIP_API.myApplication, {
    method:'PUT', credentials:'include', headers:{ 'X-XSRF-TOKEN':csrfToken }, body:formData,
  })
  return readEnvelope<PartnershipApplicationSummary>(response)
}

export async function cancelPartnershipApplication() {
  const csrfToken = await getCsrfToken()
  const response = await fetch(PARTNERSHIP_API.myApplication, {
    method:'DELETE', credentials:'include', headers:{ 'X-XSRF-TOKEN':csrfToken },
  })
  if (response.status === 204) return
  const body = (await response.json().catch(() => ({}))) as { success?:boolean; message?:string }
  if (!response.ok || body.success === false) throw new Error(body.message || '제휴 신청을 취소하지 못했어요.')
}
