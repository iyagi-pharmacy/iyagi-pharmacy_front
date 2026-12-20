import type { PartnershipStatus } from '../types/contracts'
import type { AdminPartnershipDetail, AdminPartnershipListItem, RejectPartnershipRequest } from '../types/adminPartnership'

export const ADMIN_PARTNERSHIP_API = '/api/admin/pharmacy-partnerships'

export interface AdminPartnershipPage {
  content: AdminPartnershipListItem[]
  page: number
  size: number
  totalElements: number
  totalPages: number
}

interface ApiEnvelope<T> { success: boolean; data?: T; message?: string }

async function readEnvelope<T>(response: Response): Promise<T> {
  const body = (await response.json().catch(() => ({}))) as ApiEnvelope<T>
  if (!response.ok || !body.success || body.data === undefined) throw new Error(body.message || '요청을 처리하지 못했어요.')
  return body.data
}

async function getCsrfToken() {
  const response = await fetch('/api/auth/csrf', { credentials:'include' })
  const body = (await response.json().catch(() => ({}))) as { data?: { token?: string }; message?: string }
  if (!response.ok || !body.data?.token) throw new Error(body.message || '요청 보안 정보를 가져오지 못했어요.')
  return body.data.token
}

export async function getAdminPartnerships(options: { status?: PartnershipStatus; page:number; size:number }, signal?: AbortSignal) {
  const query = new URLSearchParams({ page:String(options.page), size:String(options.size) })
  if (options.status) query.set('status', options.status)
  const response = await fetch(`${ADMIN_PARTNERSHIP_API}?${query}`, { credentials:'include', signal })
  return readEnvelope<AdminPartnershipPage>(response)
}

export async function getAdminPartnership(id: number, signal?: AbortSignal) {
  const response = await fetch(`${ADMIN_PARTNERSHIP_API}/${id}`, { credentials:'include', signal })
  return readEnvelope<AdminPartnershipDetail>(response)
}

export async function getAdminPartnershipDocument(id: number, type: 'pharmacist-license' | 'pharmacy-registration') {
  const response = await fetch(`${ADMIN_PARTNERSHIP_API}/${id}/documents/${type}`, { credentials:'include' })
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { message?: string }
    throw new Error(body.message || '서류를 불러오지 못했어요.')
  }
  return response.blob()
}

async function reviewPartnership(id: number, action: 'approve' | 'reject', body?: RejectPartnershipRequest) {
  const csrfToken = await getCsrfToken()
  const response = await fetch(`${ADMIN_PARTNERSHIP_API}/${id}/${action}`, {
    method:'POST', credentials:'include', headers:{
      'X-XSRF-TOKEN':csrfToken,
      ...(body ? { 'Content-Type':'application/json' } : {}),
    },
    body:body ? JSON.stringify(body) : undefined,
  })
  return readEnvelope<{ id:number; status:PartnershipStatus; rejectionReason?:string|null; reviewedAt?:string|null }>(response)
}

export const approveAdminPartnership = (id: number) => reviewPartnership(id, 'approve')
export const rejectAdminPartnership = (id: number, rejectionReason: string) => reviewPartnership(id, 'reject', { rejectionReason })
