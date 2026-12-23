import closedPharmacy from '../assets/map/type2/closed.svg'
import closedPartnerPharmacy from '../assets/map/type2/closed-partner.svg'
import latePharmacy from '../assets/map/type2/late.svg'
import latePartnerPharmacy from '../assets/map/type2/late-partner.svg'
import openPharmacy from '../assets/map/type2/open.svg'
import openPartnerPharmacy from '../assets/map/type2/open-partner.svg'
import unknownPharmacy from '../assets/map/type2/unknown.svg'
import unknownPartnerPharmacy from '../assets/map/type2/unknown-partner.svg'

export interface MapPharmacy {
  externalId: string
  pharmacyId: number | null
  name: string
  address?: string | null
  phone?: string | null
  latitude: number
  longitude: number
  partnershipApproved: boolean
  todayOpeningHours: { opensAt: string; closesAt: string } | null
  openingStatus: 'OPEN' | 'CLOSED' | 'UNKNOWN'
  openingHours?: Record<number, { opensAt: string; closesAt: string } | null> | null
}

export const openingStatusLabels = {
  OPEN: '영업 중',
  CLOSED: '영업 종료',
  UNKNOWN: '영업 상태 미확인',
}

type OpeningStatusSource = Pick<MapPharmacy, 'openingStatus' | 'todayOpeningHours' | 'partnershipApproved' | 'openingHours'>

export function getEffectiveOpeningStatus(pharmacy: OpeningStatusSource): MapPharmacy['openingStatus'] {
  if (pharmacy.openingStatus !== 'UNKNOWN' || pharmacy.todayOpeningHours) return pharmacy.openingStatus
  if (pharmacy.partnershipApproved && !Object.prototype.hasOwnProperty.call(pharmacy, 'openingHours')) return 'CLOSED'
  if (!pharmacy.openingHours) return 'UNKNOWN'
  const day = new Date().getDay()
  const weekdayKey = day === 0 ? 7 : day
  return pharmacy.openingHours[weekdayKey] ? 'UNKNOWN' : 'CLOSED'
}

export const pharmacyMarkerStyles = {
  open: {
    label: '영업 중',
    color: '#28D6AE',
    image: openPharmacy,
    partnerImage: openPartnerPharmacy,
  },
  late: {
    label: '오후 6시 이후까지 영업',
    color: '#9682FF',
    image: latePharmacy,
    partnerImage: latePartnerPharmacy,
  },
  closed: {
    label: '영업 종료',
    color: '#B6C3D1',
    image: closedPharmacy,
    partnerImage: closedPartnerPharmacy,
  },
  unknown: {
    label: '영업 상태 미확인',
    color: '#615b51',
    image: unknownPharmacy,
    partnerImage: unknownPartnerPharmacy,
  },
}

export function getPharmacyMarkerStyle(pharmacy: MapPharmacy) {
  const openingStatus = getEffectiveOpeningStatus(pharmacy)
  if (openingStatus === 'CLOSED') return pharmacyMarkerStyles.closed
  if (openingStatus === 'UNKNOWN') return pharmacyMarkerStyles.unknown

  const hours = pharmacy.todayOpeningHours
  if (hours && (hours.closesAt > '18:00' || hours.closesAt < hours.opensAt)) {
    return pharmacyMarkerStyles.late
  }
  return pharmacyMarkerStyles.open
}

export const lastPharmacyPage = 3

export async function searchPharmacies(regionCode: string, page: number, signal: AbortSignal) {
  const query = new URLSearchParams({ regionCode, page: String(page) })
  const response = await fetch(`/api/pharmacies?${query}`, { credentials: 'include', signal })
  const body = (await response.json()) as {
    success: boolean
    data?: { regionName: string; isEnd: boolean; pharmacies: MapPharmacy[] }
    message?: string
  }
  if (!response.ok || !body.success || !body.data) {
    throw new Error(body.message || '약국을 불러오지 못했어요.')
  }
  return body.data
}

export interface PharmacyDetail extends Omit<MapPharmacy, 'externalId' | 'latitude' | 'longitude'> {
  externalId: string | null
  latitude: number | null
  longitude: number | null
  address: string | null
  phone: string | null
  openingHours: Record<number, MapPharmacy['todayOpeningHours']> | null
  holidayOpeningHours?: MapPharmacy['todayOpeningHours']
}

export function normalizePharmacyDetailOpeningStatus(detail: PharmacyDetail): PharmacyDetail {
  const openingStatus = getEffectiveOpeningStatus(detail)
  return openingStatus === detail.openingStatus ? detail : { ...detail, openingStatus }
}

export function pharmacyDetailRoute(pharmacy: MapPharmacy, regionCode: string) {
  const name = 'pharmacy-detail'
  return pharmacy.partnershipApproved && pharmacy.pharmacyId !== null
    ? { name, params: { id: pharmacy.pharmacyId } }
    : { name, params: { id: `kakao-${pharmacy.externalId}` }, query: { regionCode } }
}

export async function getPharmacyDetail(id: string, regionCode: unknown, signal: AbortSignal) {
  let path: string
  if (/^[1-9]\d*$/.test(id)) {
    path = id
  } else if (
    /^kakao-\d{1,80}$/.test(id) &&
    typeof regionCode === 'string' &&
    /^\d{5}$/.test(regionCode)
  ) {
    path = `kakao/${id.slice(6)}?regionCode=${regionCode}`
  } else return null

  const response = await fetch(`/api/pharmacies/${path}`, { credentials: 'include', signal })
  if (response.status === 404 || response.status === 400) return null
  const body = (await response.json()) as { success: boolean; data?: PharmacyDetail }
  if (!response.ok || !body.success || !body.data) throw new Error('약국 조회 실패')
  return normalizePharmacyDetailOpeningStatus(body.data)
}
