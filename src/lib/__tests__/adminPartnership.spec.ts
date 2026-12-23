import { afterEach, describe, expect, it, vi } from 'vitest'
import { approveAdminPartnership, getAdminPartnerships, rejectAdminPartnership } from '../adminPartnership'

afterEach(() => vi.unstubAllGlobals())
const response = (data: unknown) => Promise.resolve(new Response(JSON.stringify({ success:true, data }), { status:200, headers:{'Content-Type':'application/json'} }))

describe('관리자 제휴 심사 API', () => {
  it('상태와 페이지 조건으로 목록을 조회한다', async () => {
    const fetchMock = vi.fn().mockImplementation(() => response({ content:[], page:0, size:20, totalElements:0, totalPages:0 }))
    vi.stubGlobal('fetch', fetchMock)
    await getAdminPartnerships({ status:'PENDING', page:0, size:20 })
    expect(fetchMock).toHaveBeenCalledWith('/api/admin/pharmacy-partnerships?page=0&size=20&status=PENDING', { credentials:'include', signal:undefined })
  })

  it('승인과 반려 요청에 CSRF 토큰을 포함한다', async () => {
    const fetchMock = vi.fn((url: string) => url === '/api/auth/csrf'
      ? response({ token:'csrf-token' })
      : response({ id:7, status:'APPROVED' }))
    vi.stubGlobal('fetch', fetchMock)
    await approveAdminPartnership(7)
    await rejectAdminPartnership(8, '서류 확인 불가')
    const approve = fetchMock.mock.calls[1] as unknown as [string, RequestInit]
    const reject = fetchMock.mock.calls[3] as unknown as [string, RequestInit]
    expect(approve[0]).toBe('/api/admin/pharmacy-partnerships/7/approve')
    expect((approve[1].headers as Record<string,string>)['X-XSRF-TOKEN']).toBe('csrf-token')
    expect(reject[0]).toBe('/api/admin/pharmacy-partnerships/8/reject')
    expect(reject[1].body).toBe(JSON.stringify({ rejectionReason:'서류 확인 불가' }))
  })
})
