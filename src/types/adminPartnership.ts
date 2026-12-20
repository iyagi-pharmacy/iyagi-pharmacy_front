import type { PartnershipStatus } from './contracts'
import type { OpeningHourRequest, WeekdayKey } from '../lib/partnershipApplication'

// 관리자 API의 경로와 응답 envelope는 백엔드 계약 확정 후 별도 API 모듈에 정의한다.
export interface AdminPartnershipListItem {
  id: number
  pharmacyName: string
  pharmacyAddress: string
  ownerName: string
  status: PartnershipStatus
  submittedAt: string
}

export interface AdminPartnershipDetail extends AdminPartnershipListItem {
  applicantUserId: number
  externalCode: string
  pharmacyPhone: string
  pharmacistLicenseNumber: string
  openingHours: Partial<Record<WeekdayKey, OpeningHourRequest>>
  holidayOpeningHours?: OpeningHourRequest | null
  rejectionReason?: string | null
  reviewedAt?: string | null
}

export interface RejectPartnershipRequest {
  rejectionReason: string
}

export const rejectionReasonMaxLength = 500

export function validateRejectionReason(value: string) {
  const reason = value.trim()
  if (!reason) return '반려 사유를 입력해 주세요.'
  if (reason.length > rejectionReasonMaxLength) return '반려 사유는 500자 이하로 입력해 주세요.'
  return ''
}
