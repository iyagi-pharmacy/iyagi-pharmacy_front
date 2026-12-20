import { afterEach, describe, expect, it, vi } from 'vitest'
import { cancelPartnershipApplication, createPartnershipApplication, getMyPartnershipApplication, PARTNERSHIP_API, updatePartnershipApplication } from '../partnershipApplication'

afterEach(() => vi.unstubAllGlobals())

describe('제휴 신청 API 계약', () => {
  it('신청 이력이 없으면 data null을 반환한다', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ success:true, data:null }), {
      status:200, headers:{ 'Content-Type':'application/json' },
    }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(getMyPartnershipApplication()).resolves.toBeNull()
    expect(fetchMock).toHaveBeenCalledWith(PARTNERSHIP_API.myApplication, { credentials:'include', signal:undefined })
  })

  it('JSON 신청 정보와 증빙 파일을 multipart 요청으로 전송한다', async () => {
    const fetchMock = vi.fn((url: string) => Promise.resolve(new Response(JSON.stringify(url === '/api/auth/csrf'
      ? { data: { token: 'csrf-token' } }
      : { success: true, data: { status: 'PENDING' } }
    ), { status: 200, headers: { 'Content-Type': 'application/json' } })))
    vi.stubGlobal('fetch', fetchMock)
    const license = new File(['license'], 'license.pdf', { type: 'application/pdf' })
    const registration = new File(['registration'], 'registration.pdf', { type: 'application/pdf' })

    await createPartnershipApplication({
      externalCode: 'kakao-1', pharmacyName: '대림약국', pharmacyAddress: '서울 영등포구',
      pharmacyPhone: '02-000-0000', ownerName: '김하늘', pharmacistLicenseNumber: '12345',
      ownerConfirmed: true,
      holidayOpeningHours: null,
      openingHours: {
        '1': { opensAt:'09:00', closesAt:'18:00' },
        '2': { opensAt:'09:00', closesAt:'18:00' },
        '3': { opensAt:'09:00', closesAt:'18:00' },
        '4': { opensAt:'09:00', closesAt:'18:00' },
        '5': { opensAt:'09:00', closesAt:'18:00' },
        '6': { opensAt:'09:00', closesAt:'13:00' },
      },
    }, license, registration)

    const [url, options] = fetchMock.mock.calls[1] as unknown as [string, RequestInit]
    expect(url).toBe(PARTNERSHIP_API.application)
    expect(options.credentials).toBe('include')
    expect(options.method).toBe('POST')
    expect((options.headers as Record<string, string>)['X-XSRF-TOKEN']).toBe('csrf-token')
    const body = options.body as FormData
    expect(body.get('pharmacistLicense')).toBe(license)
    expect(body.get('pharmacyRegistration')).toBe(registration)
    const application = JSON.parse(await (body.get('application') as Blob).text())
    expect(application.externalCode).toBe('kakao-1')
    expect(application.pharmacyAddress).toBe('서울 영등포구')
    expect(application.pharmacyPhone).toBe('02-000-0000')
    expect(application.openingHours['7']).toBeUndefined()
    expect(application.holidayOpeningHours).toBeNull()
  })

  it('재신청 시 선택한 파일만 전송하고 기존 서류는 유지한다', async () => {
    const fetchMock = vi.fn((url: string) => Promise.resolve(new Response(JSON.stringify(url === '/api/auth/csrf'
      ? { data:{ token:'csrf-token' } }
      : { success:true, data:{ status:'PENDING' } }), { status:200, headers:{'Content-Type':'application/json'} })))
    vi.stubGlobal('fetch', fetchMock)
    const replacement = new File(['new-license'], 'new-license.pdf', { type:'application/pdf' })
    await updatePartnershipApplication({
      externalCode:'1', pharmacyName:'미소약국', pharmacyAddress:'대전 유성구', pharmacyPhone:'042-000-0000',
      ownerName:'박진우', pharmacistLicenseNumber:'1234', openingHours:{'1':{opensAt:'09:00',closesAt:'18:00'}},
      holidayOpeningHours:{opensAt:'10:00',closesAt:'14:00'}, ownerConfirmed:true,
    }, replacement, null)

    const [url, options] = fetchMock.mock.calls[1] as unknown as [string, RequestInit]
    const body = options.body as FormData
    expect(url).toBe(PARTNERSHIP_API.myApplication)
    expect(options.method).toBe('PUT')
    expect(body.get('pharmacistLicense')).toBe(replacement)
    expect(body.has('pharmacyRegistration')).toBe(false)
  })

  it('신청 취소 요청에 CSRF 토큰을 포함한다', async () => {
    const fetchMock = vi.fn((url: string) => url === '/api/auth/csrf'
      ? Promise.resolve(new Response(JSON.stringify({ data:{ token:'csrf-token' } }), { status:200 }))
      : Promise.resolve(new Response(null, { status:204 })))
    vi.stubGlobal('fetch', fetchMock)
    await cancelPartnershipApplication()
    expect(fetchMock).toHaveBeenLastCalledWith(PARTNERSHIP_API.myApplication, {
      method:'DELETE', credentials:'include', headers:{ 'X-XSRF-TOKEN':'csrf-token' },
    })
  })
})
