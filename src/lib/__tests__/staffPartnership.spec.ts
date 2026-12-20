import { afterEach, describe, expect, it, vi } from 'vitest'
import { STAFF_PARTNERSHIP_TERMINATION_API, terminateStaffPartnership } from '../staffPartnership'

afterEach(() => vi.unstubAllGlobals())

describe('약국 담당자 제휴 해지 API', () => {
  it('CSRF 토큰과 로그인 쿠키를 포함해 해지한다', async () => {
    const fetchMock = vi.fn((url:string) => url === '/api/auth/csrf'
      ? Promise.resolve(new Response(JSON.stringify({ data:{ token:'csrf-token' } }), { status:200 }))
      : Promise.resolve(new Response(null, { status:204 })))
    vi.stubGlobal('fetch', fetchMock)

    await terminateStaffPartnership()

    expect(fetchMock).toHaveBeenLastCalledWith(STAFF_PARTNERSHIP_TERMINATION_API, {
      method:'POST',
      credentials:'include',
      headers:{ 'X-XSRF-TOKEN':'csrf-token' },
    })
  })

  it('진행 중 예약 충돌 메시지를 전달한다', async () => {
    const fetchMock = vi.fn((url:string) => url === '/api/auth/csrf'
      ? Promise.resolve(new Response(JSON.stringify({ data:{ token:'csrf-token' } }), { status:200 }))
      : Promise.resolve(new Response(JSON.stringify({ success:false, message:'진행 중인 예약이 있습니다.' }), { status:409 })))
    vi.stubGlobal('fetch', fetchMock)

    await expect(terminateStaffPartnership()).rejects.toThrow('진행 중인 예약이 있습니다.')
  })
})
