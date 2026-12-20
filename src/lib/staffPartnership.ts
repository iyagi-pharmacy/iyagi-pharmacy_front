export const STAFF_PARTNERSHIP_TERMINATION_API = '/api/pharmacy-partnerships/me/terminate'

async function getCsrfToken() {
  const response = await fetch('/api/auth/csrf', { credentials:'include' })
  const body = (await response.json().catch(() => ({}))) as { data?:{ token?:string }; message?:string }
  if (!response.ok || !body.data?.token) throw new Error(body.message || '요청 보안 정보를 가져오지 못했어요.')
  return body.data.token
}

export async function terminateStaffPartnership() {
  const csrfToken = await getCsrfToken()
  const response = await fetch(STAFF_PARTNERSHIP_TERMINATION_API, {
    method:'POST',
    credentials:'include',
    headers:{ 'X-XSRF-TOKEN':csrfToken },
  })
  if (response.status === 204) return
  const body = (await response.json().catch(() => ({}))) as { success?:boolean; message?:string }
  if (!response.ok || body.success === false) {
    throw new Error(body.message || (response.status === 409
      ? '진행 중인 픽업 예약이 있어 제휴를 해지할 수 없어요.'
      : '약국 제휴를 해지하지 못했어요.'))
  }
}
