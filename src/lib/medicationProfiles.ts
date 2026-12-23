import type { MedicationProfileSummary, FamilyRelationship, UserMedicationSummary, MedicationReminder, MedicationDose } from '../types/contracts'

const PROFILE_URL = '/api/medication-profiles'

export class MedicationApiError extends Error {
  constructor(message: string, public readonly code?: string) {
    super(message)
  }
}

async function readData<T>(response: Response, status: number, fallback: string): Promise<T> {
  const body = (await response.json().catch(() => ({}))) as { data?: T; message?: string; code?: string }
  if (response.status !== status || body.data == null) {
    const message = body.code === 'MEDICATION_NOT_FOUND'
      ? '복용약을 찾을 수 없거나 접근할 수 없어요.'
      : body.message || fallback
    throw new MedicationApiError(message, body.code)
  }
  return body.data
}

export async function getMedicationProfiles(signal: AbortSignal) {
  const response = await fetch(PROFILE_URL, { credentials: 'include', signal })
  const profiles = await readData<MedicationProfileSummary[]>(response, 200, '복약 대상 목록을 불러오지 못했어요.')
  if (!Array.isArray(profiles)) throw new Error('복약 대상 목록을 확인할 수 없어요.')
  return profiles
}

async function getCsrfToken(signal: AbortSignal) {
  const csrfResponse = await fetch('/api/auth/csrf', { credentials: 'include', signal })
  const { token } = await readData<{ token?: string }>(csrfResponse, 200, '보안 정보를 가져오지 못했어요.')
  if (!token) throw new Error('보안 정보를 확인할 수 없어요.')
  return token
}

async function writeWithCsrf(method: 'POST' | 'PUT' | 'PATCH', url: string, body: object, signal: AbortSignal) {
  const token = await getCsrfToken(signal)
  const multipart = body instanceof FormData
  const headers: Record<string, string> = multipart
    ? { 'X-XSRF-TOKEN': token }
    : { 'Content-Type': 'application/json', 'X-XSRF-TOKEN': token }
  return fetch(url, {
    method,
    credentials: 'include',
    headers,
    body: multipart ? body : JSON.stringify(body),
    signal,
  })
}

export async function createFamilyProfile(name: string, relationship: FamilyRelationship, signal: AbortSignal) {
  const response = await writeWithCsrf('POST', PROFILE_URL, { name, relationship }, signal)
  return readData<MedicationProfileSummary>(response, 201, '가족을 추가하지 못했어요.')
}

type MedicationInput = (
  | { drugId: number; enteredName?: never }
  | { enteredName: string; drugId?: never }
) & {
  startedOn: string
  endedOn: string | null
  prescribedDays?: number
  expiresOn?: string
}

const medicationsUrl = (profileId: number) => `${PROFILE_URL}/${profileId}/medications`

export async function getNextDose(profileId: number, signal: AbortSignal) {
  const response = await fetch(`${PROFILE_URL}/${profileId}/doses/next`, { credentials: 'include', signal })
  const data = await readData<{ next: MedicationDose | null }>(response, 200, '복약 일정을 불러오지 못했어요.')
  return data.next
}

export async function markDoseTaken(profileId: number, dose: MedicationDose, signal: AbortSignal) {
  const url = `${PROFILE_URL}/${profileId}/doses/${dose.reminderId}/taken`
  const response = await writeWithCsrf('PUT', url, { scheduledAt: dose.scheduledAt }, signal)
  if (response.status === 204) return
  if (response.status === 400 || response.status === 404) {
    throw new MedicationApiError('일정이 변경되었거나 시간이 지났어요.', 'STALE_DOSE')
  }
  throw new MedicationApiError('복용 기록을 저장하지 못했어요. 다시 시도해 주세요.')
}

export async function getProfileMedications(profileId: number, signal: AbortSignal) {
  const response = await fetch(medicationsUrl(profileId), { credentials: 'include', signal })
  const medications = await readData<UserMedicationSummary[]>(response, 200, '복용약을 불러오지 못했어요.')
  if (!Array.isArray(medications)) throw new Error('복용약 목록을 확인할 수 없어요.')
  return medications
}

function medicationBody(medication: object, image: File | null) {
  if (!image) return medication
  const multipart = new FormData()
  multipart.append('medication', new Blob([JSON.stringify(medication)], { type: 'application/json' }))
  multipart.append('image', image)
  return multipart
}

export async function registerMedication(
  profileId: number, medication: MedicationInput, signal: AbortSignal, image: File | null = null,
) {
  const response = await writeWithCsrf('POST', medicationsUrl(profileId), medicationBody(medication, image), signal)
  return readData<UserMedicationSummary>(response, 201, '복용약을 등록하지 못했어요.')
}

const medicationUrl = (medicationId: number) => `/api/medications/${medicationId}`

export async function getMedication(medicationId: number, signal: AbortSignal) {
  const response = await fetch(medicationUrl(medicationId), { credentials: 'include', signal })
  return readData<UserMedicationSummary>(response, 200, '복용약을 불러오지 못했어요.')
}

type MedicationUpdate = Omit<MedicationInput, 'prescribedDays' | 'expiresOn'> & (
  | { drugId: number; enteredName?: never }
  | { enteredName: string; drugId?: never }
) & { prescribedDays: number | null; expiresOn: string | null; removeImage?: true }

const imageVersions = new Map<string, number>()

export function getMedicationImageUrl(path: string | null) {
  if (!path) return null
  const version = imageVersions.get(path)
  if (version === undefined) return path
  const url = new URL(path, window.location.origin)
  url.searchParams.set('v', String(version))
  return url.href
}

export async function updateMedication(
  medicationId: number, medication: MedicationUpdate, signal: AbortSignal, image: File | null,
) {
  const response = await writeWithCsrf('PUT', medicationUrl(medicationId), medicationBody(medication, image), signal)
  const updated = await readData<UserMedicationSummary>(response, 200, '복용약을 수정하지 못했어요.')
  if (image && updated.imageUrl) {
    const previous = imageVersions.get(updated.imageUrl) ?? 0
    imageVersions.set(updated.imageUrl, Math.max(Date.now(), previous + 1))
  }
  return updated
}

export async function deleteMedication(medicationId: number, signal: AbortSignal) {
  const token = await getCsrfToken(signal)
  const response = await fetch(medicationUrl(medicationId), {
    method: 'DELETE',
    credentials: 'include',
    headers: { 'X-XSRF-TOKEN': token },
    signal,
  })
  if (response.status === 204) return

  const body = (await response.json().catch(() => ({}))) as { code?: string; message?: string }
  if (response.status === 404 && body.code === 'MEDICATION_NOT_FOUND') {
    throw new Error('복용약을 찾을 수 없거나 접근할 수 없어요.')
  }
  throw new Error(body.message || '복용약을 삭제하지 못했어요. 다시 시도해 주세요.')
}

export interface DrugSearchItem {
  productId: number
  name: string
  manufacturer: string | null
  strength: string | null
}

export async function searchMedicationDrugs(query: string, page: number, signal: AbortSignal) {
  const params = new URLSearchParams({ query, page: String(page) })
  const response = await fetch(`/api/v1/drugs?${params}`, { credentials: 'include', signal })
  const result = await readData<{ items: DrugSearchItem[]; hasNext: boolean }>(response, 200, '공식 품목을 검색하지 못했어요.')
  if (!Array.isArray(result.items)) throw new Error('공식 품목 검색 결과를 확인할 수 없어요.')
  return result
}

const remindersUrl = (medicationId: number) => `${medicationUrl(medicationId)}/reminders`

export async function getMedicationReminders(medicationId: number, signal: AbortSignal) {
  const response = await fetch(remindersUrl(medicationId), { credentials: 'include', signal })
  const reminders = await readData<MedicationReminder[]>(response, 200, '복약 알림을 불러오지 못했어요.')
  if (!Array.isArray(reminders)) throw new Error('복약 알림 목록을 확인할 수 없어요.')
  return reminders
}

export async function createMedicationReminder(
  medicationId: number, reminder: { localTime: string; weekdays: number[] }, signal: AbortSignal,
) {
  const response = await writeWithCsrf('POST', remindersUrl(medicationId), reminder, signal)
  return readData<MedicationReminder>(response, 201, '복약 알림을 등록하지 못했어요.')
}

export async function updateMedicationReminder(
  reminderId: number, changes: Pick<MedicationReminder, 'localTime' | 'weekdays' | 'active'>, signal: AbortSignal,
) {
  const response = await writeWithCsrf('PATCH', `/api/reminders/${reminderId}`, changes, signal)
  return readData<MedicationReminder>(response, 200, '복약 알림을 수정하지 못했어요.')
}

export async function deleteMedicationReminder(reminderId: number, signal: AbortSignal) {
  const response = await fetch(`/api/reminders/${reminderId}`, {
    method: 'DELETE', credentials: 'include', signal,
    headers: { 'X-XSRF-TOKEN': await getCsrfToken(signal) },
  })
  if (response.status === 204) return
  const body = await response.json().catch(() => ({}))
  throw new MedicationApiError(body.message || '복약 알림을 삭제하지 못했어요.', body.code)
}
