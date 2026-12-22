import type { MedicationProfileSummary, FamilyRelationship } from '../types/contracts'

const PROFILE_URL = '/api/medication-profiles'

async function readData<T>(response: Response, status: number, fallback: string): Promise<T> {
  const body = (await response.json().catch(() => ({}))) as { data?: T; message?: string }
  if (response.status !== status || body.data == null) {
    throw new Error(body.message || fallback)
  }
  return body.data
}

export async function getMedicationProfiles(signal: AbortSignal) {
  const response = await fetch(PROFILE_URL, { credentials: 'include', signal })
  const profiles = await readData<MedicationProfileSummary[]>(response, 200, '복약 대상 목록을 불러오지 못했어요.')
  if (!Array.isArray(profiles)) throw new Error('복약 대상 목록을 확인할 수 없어요.')
  return profiles
}

export async function createFamilyProfile(name: string, relationship: FamilyRelationship, signal: AbortSignal) {
  const csrfResponse = await fetch('/api/auth/csrf', { credentials: 'include', signal })
  const { token } = await readData<{ token?: string }>(csrfResponse, 200, '보안 정보를 가져오지 못했어요.')
  if (!token) throw new Error('보안 정보를 확인할 수 없어요.')

  const response = await fetch(PROFILE_URL, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', 'X-XSRF-TOKEN': token },
    body: JSON.stringify({ name, relationship }),
    signal,
  })
  return readData<MedicationProfileSummary>(response, 201, '가족을 추가하지 못했어요.')
}
