import unknownPin from '@/assets/map/type2/unknown.svg'
import latePartnerPin from '@/assets/map/type2/late-partner.svg'
import closedPin from '@/assets/map/type2/closed.svg'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { loadKakaoMaps } from '@/lib/kakaoMaps'
import { getEffectiveOpeningStatus, normalizePharmacyDetailOpeningStatus } from '@/lib/pharmacySearch'
import { useAuthStore } from '@/stores/auth'
import PharmacyMapView from '@/views/PharmacyMapView.vue'
import HomeView from '@/views/HomeView.vue'
import PickupView from '@/views/PickupView.vue'
import PharmacyDetailView from '@/views/PharmacyDetailView.vue'

vi.mock('@/lib/kakaoMaps', () => ({ loadKakaoMaps: vi.fn() }))

const response = (data: unknown, status = 200, message?: string) =>
  new Response(JSON.stringify({ success: status === 200, data, message }), { status })

const partner = {
  externalId: 'ext-42',
  pharmacyId: 42,
  name: '서울제휴약국',
  latitude: 37.52,
  longitude: 126.91,
  partnershipApproved: true,
  todayOpeningHours: { opensAt: '08:30', closesAt: '19:00' },
  openingStatus: 'OPEN',
}

describe('약국 영업 상태 보정', () => {
  it('목록의 제휴 약국이 오늘 운영시간 없이 미확인으로 오면 영업 종료로 처리한다', () => {
    expect(getEffectiveOpeningStatus({
      ...partner,
      todayOpeningHours:null,
      openingStatus:'UNKNOWN',
    })).toBe('CLOSED')
  })

  it('운영시간 자료는 있지만 오늘 요일이 빠졌으면 영업 종료로 처리한다', () => {
    const detail = normalizePharmacyDetailOpeningStatus({
      ...partner,
      externalId:'ext-42',
      address:'서울 영등포구',
      phone:'02-123-4567',
      todayOpeningHours:null,
      openingStatus:'UNKNOWN',
      openingHours:{ 8:{ opensAt:'10:00', closesAt:'14:00' } },
    })
    expect(detail.openingStatus).toBe('CLOSED')
  })
})

async function mountHome(
  regionCode: string,
  search: (page: number, region: string) => Promise<Response>,
  initialLevel = 4,
) {
  const pinia = createPinia()
  const auth = useAuthStore(pinia)
  const user = { id: 7, loginId: 'fixture', nickname: '테스트', regionCode, role: 'CONSUMER' }
  let restore!: (value: Response) => void
  const session = new Promise<Response>((resolve) => {
    restore = resolve
  })
  const fetchMock = vi.fn((url: string) => {
    if (url === '/api/auth/me') return session
    if (url === '/api/auth/login') return Promise.resolve(response(user))
    if (url === '/api/regions/provinces')
      return Promise.resolve(
        response([
          { code: '11', name: '서울특별시' },
          { code: '26', name: '부산광역시' },
        ]),
      )
    if (url === '/api/regions/districts?provinceCode=11')
      return Promise.resolve(response([{ code: '11560', name: '영등포구' }]))
    if (url === '/api/regions/districts?provinceCode=26')
      return Promise.resolve(response([{ code: '26110', name: '중구' }]))
    const { pathname, searchParams } = new URL(url, 'http://localhost')
    // 로그인 직후 예약과 약국을 함께 조회하므로 각 API에 독립적인 응답을 준다.
    if (pathname === '/api/pickup-reservations/active') return Promise.resolve(response(null))
    if (pathname === '/api/pickup-reservations')
      return Promise.resolve(response({ content: [], page: 0, size: 50, totalElements: 0, totalPages: 0 }))
    if (pathname === '/api/pharmacies')
      return search(Number(searchParams.get('page')), searchParams.get('regionCode') ?? '')
    throw new Error(`모의 응답이 없는 요청: ${url}`)
  })
  vi.stubGlobal('fetch', fetchMock)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  const createMap = vi.fn()
  const createMarker = vi.fn()
  const setMarkerZIndex = vi.fn()
  const setOverlayMap = vi.fn()
  let level = initialLevel
  let onIdle: (() => void) | undefined
  const changeZoom = vi.fn((nextLevel: number) => {
    level = nextLevel
    onIdle?.()
  })
  const addressSearch = vi.fn((name: string, callback) => {
    callback(
      [name.startsWith('서울') ? { x: '126.9', y: '37.5' } : { x: '129.0', y: '35.1' }],
      'OK',
    )
  })
  vi.mocked(loadKakaoMaps).mockResolvedValue({
    Map: class {
      constructor(container: HTMLElement, options: object) {
        createMap(container, options)
      }
      panTo() {}
      relayout() {}
      setCenter() {}
      setLevel = changeZoom
      getLevel() {
        return level
      }
      getProjection() {
        return {
          containerPointFromCoords: (position: object) => {
            const { latitude, longitude } = position as { latitude: number; longitude: number }
            return { x: longitude * 1000, y: latitude * 1000 }
          },
        }
      }
    },
    LatLng: class {
      constructor(
        public latitude: number,
        public longitude: number,
      ) {}
    },
    CustomOverlay: class {
      constructor(private options: { content: HTMLElement }) {
        createMarker(options)
      }
      setMap(map: object | null) {
        setOverlayMap(this.options.content, map)
      }
      setZIndex = setMarkerZIndex
    },
    event: {
      addListener: (_map, _event, listener) => {
        onIdle = listener
      },
      removeListener: () => {
        onIdle = undefined
      },
    },
    load: () => {},
    services: {
      Geocoder: class {
        addressSearch = addressSearch
      },
      Status: { OK: 'OK' },
    },
  })

  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: HomeView },
      { path: '/pickup/:pharmacyId', name: 'pickup', component: PickupView },
      { path: '/pharmacies/:id', name: 'pharmacy-detail', component: PharmacyDetailView },
      { path: '/pharmacies', name: 'pharmacies', component: HomeView },
    ],
  })
  await router.push('/')
  const wrapper = mount(HomeView, { global: { plugins: [pinia, router] } })
  return {
    wrapper,
    auth,
    pinia,
    router,
    restore: () => restore(response(user)),
    fetchMock,
    createMap,
    createMarker,
    setMarkerZIndex,
    setOverlayMap,
    changeZoom,
    addressSearch,
  }
}

function pharmacies(...items: object[]) {
  return { pharmacies: items, isEnd: false }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe('메인 약국 지도', () => {
  it('세션 복원 후 가입 지역에 마커를 표시하고 제휴 약국을 픽업으로 연결한다', async () => {
    const {
      wrapper,
      auth,
      pinia,
      router,
      restore,
      fetchMock,
      createMap,
      createMarker,
      setMarkerZIndex,
      addressSearch,
    } = await mountHome('11560', async () => response(pharmacies(partner)))
    const initialization = auth.initialize()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(loadKakaoMaps).not.toHaveBeenCalled()

    restore()
    await initialization
    await flushPromises()

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/pharmacies?regionCode=11560&page=1',
      expect.objectContaining({ credentials: 'include' }),
    )
    expect(addressSearch).toHaveBeenCalledWith('서울특별시 영등포구', expect.any(Function))
    expect(createMap.mock.calls[0]?.[1].center).toMatchObject({ latitude: 37.5, longitude: 126.9 })
    expect(createMarker.mock.calls[0]?.[0].position).toMatchObject({
      latitude: 37.52,
      longitude: 126.91,
    })
    const latePin: HTMLButtonElement = createMarker.mock.calls[0]?.[0].content
    expect(latePin.querySelector('img')?.getAttribute('src')).toBe(latePartnerPin)
    expect(latePin.title).toContain('오후 6시 이후까지 영업')
    latePin.click()
    await wrapper.vm.$nextTick()

    expect(wrapper.get('.map .map-pharmacy').text()).toContain('승인된 제휴 약국')
    expect(latePin.getAttribute('aria-pressed')).toBe('true')
    expect(setMarkerZIndex).toHaveBeenLastCalledWith(2)
    expect(wrapper.get('.map-pharmacy').text()).toContain('영업 중')
    expect(wrapper.get('.map-pharmacy').text()).toContain('08:30–19:00')
    expect(wrapper.get('.map-pharmacy').text()).toContain('등록된 운영시간 기준')
    expect(wrapper.find('a[href="/pharmacies/42"]').exists()).toBe(true)
    await wrapper.get('a[href="/pickup/42"]').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.params.pharmacyId).toBe('42')
    vi.mocked(fetch).mockResolvedValueOnce(response(partner))
    const pickup = mount(PickupView, { global: { plugins: [pinia, router] } })
    await flushPromises()
    expect(pickup.text()).toContain('서울제휴약국 픽업 예약')
  })

  it('다른 가입 지역을 사용하고 정보가 없는 약국도 표시하며 3페이지에서 멈춘다', async () => {
    const { wrapper, auth, createMap, createMarker, fetchMock } = await mountHome(
      '26110',
      async (page) =>
        response(
          pharmacies({
            ...partner,
            externalId: String(page),
            name: '부산약국 ' + page,
            pharmacyId: null,
            latitude: 35.12,
            longitude: 129.03,
            partnershipApproved: false,
            todayOpeningHours: null,
            openingStatus: page === 3 ? 'CLOSED' : 'UNKNOWN',
          }),
        ),
    )
    await auth.login({ loginId: 'fixture', password: 'fixture', autoLogin: false })
    await flushPromises()
    expect(createMap.mock.calls[0]?.[1].center).toMatchObject({ latitude: 35.1, longitude: 129 })
    await wrapper.get('#home-map-pharmacy').trigger('click')
    await wrapper.get('#home-map-pharmacy-options [data-code="1"]').trigger('click')
    expect(wrapper.get('.map-pharmacy').text()).toContain('일반 약국')
    expect(wrapper.get('.map-pharmacy').text()).toContain('영업 상태 미확인')
    expect(wrapper.get('.map-pharmacy').text()).toContain('운영시간 정보 없음')
    expect(wrapper.find('.map-pharmacy a[href^="/pickup"]').exists()).toBe(false)
    for (const page of [2, 3]) {
      await wrapper.get('.map-heading .map-more').trigger('click')
      await flushPromises()
      expect(fetchMock).toHaveBeenCalledWith(
        `/api/pharmacies?regionCode=26110&page=${page}`,
        expect.any(Object),
      )
    }
    expect(createMarker).toHaveBeenCalledTimes(3)
    expect(createMarker.mock.calls[0]?.[0].content.querySelector('img')?.getAttribute('src')).toBe(
      unknownPin,
    )
    expect(createMarker.mock.calls[2]?.[0].content.querySelector('img')?.getAttribute('src')).toBe(
      closedPin,
    )
    await wrapper.get('#home-map-pharmacy').trigger('click')
    await wrapper.get('#home-map-pharmacy-options [data-code="3"]').trigger('click')
    expect(wrapper.get('.map-pharmacy').text()).toContain('영업 종료')
    expect(wrapper.find('.map-heading .map-more').exists()).toBe(false)
    await wrapper.get('button[aria-label="약국 상세 닫기"]').trigger('click')
    expect(wrapper.find('.map-pharmacy').exists()).toBe(false)
    expect(wrapper.get('.map #home-map-pharmacy').text()).toBe('약국 선택')
  })

  it('제목 옆에서 지역을 바꾸면 새 지역의 첫 페이지와 지도 내 약국 선택을 갱신한다', async () => {
    const { wrapper, auth, createMap, fetchMock } = await mountHome(
      '11560',
      async (_page, region) =>
        response(pharmacies(region === '11560' ? partner : { ...partner, name: '부산약국' })),
    )
    await auth.login({ loginId: 'fixture', password: 'fixture', autoLogin: false })
    await flushPromises()
    await wrapper.get('#home-map-pharmacy').trigger('keydown', { key: 'ArrowDown' })
    await wrapper.get('#home-map-pharmacy').trigger('keydown', { key: 'ArrowDown' })
    await wrapper.get('#home-map-pharmacy').trigger('keydown', { key: 'Enter' })
    expect(wrapper.find('.map-pharmacy').exists()).toBe(true)

    await wrapper.get('#home-map-province').trigger('click')
    await wrapper.get('#home-map-province-options [data-code="26"]').trigger('click')
    await flushPromises()
    await wrapper.get('#home-map-district').trigger('click')
    await wrapper.get('#home-map-district-options [data-code="26110"]').trigger('click')
    await flushPromises()

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/pharmacies?regionCode=26110&page=1',
      expect.any(Object),
    )
    expect(createMap.mock.lastCall?.[1].center).toMatchObject({ latitude: 35.1, longitude: 129 })
    expect(wrapper.get('.map #home-map-pharmacy').text()).toBe('약국 선택')
    await wrapper.get('#home-map-pharmacy').trigger('click')
    expect(wrapper.get('#home-map-pharmacy-options').text()).toContain('부산약국')
    await wrapper.get('#home-map-pharmacy').trigger('keydown', { key: 'Escape' })
    expect(wrapper.find('#home-map-pharmacy-options').exists()).toBe(false)
    expect(wrapper.find('.map-pharmacy').exists()).toBe(false)
  })

  it('마커 상세에서 일반 약국의 실제 상세 화면으로 이동한다', async () => {
    const pharmacy = {
      ...partner,
      externalId: '99',
      pharmacyId: null,
      partnershipApproved: false,
      name: '정약국',
    }
    const { wrapper, auth, router, pinia } = await mountHome('11560', async (page) =>
      response(page === 1 ? pharmacies(partner) : { ...pharmacies(pharmacy), isEnd: true }),
    )
    await auth.login({ loginId: 'fixture', password: 'fixture', autoLogin: false })
    await flushPromises()
    await wrapper.get('.map-heading .map-more').trigger('click')
    await flushPromises()
    await wrapper.get('#home-map-pharmacy').trigger('click')
    await wrapper.get('#home-map-pharmacy-options [data-code="99"]').trigger('click')
    await wrapper.get('.map-pharmacy a').trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.fullPath).toBe('/pharmacies/kakao-99?regionCode=11560')
    vi.mocked(fetch).mockResolvedValueOnce(
      response({
        ...pharmacy,
        address: '서울 영등포구',
        phone: '02-123-4567',
        openingHours: { 8: { opensAt: '10:00', closesAt: '14:00' } },
      }),
    )
    const detail = mount(PharmacyDetailView, { global: { plugins: [pinia, router] } })
    await flushPromises()
    expect(fetch).toHaveBeenLastCalledWith(
      '/api/pharmacies/kakao/99?regionCode=11560',
      expect.objectContaining({ credentials: 'include' }),
    )
    expect(detail.text()).toContain('공휴일10:00–14:00')
    expect(detail.text()).toContain('월요일휴무')
    expect(detail.text()).toContain('서울 영등포구')
    expect(detail.get('a[href^="tel:"]').text()).toBe('02-123-4567')
    expect(detail.get('h1').text()).toBe('정약국')
    expect(detail.text()).toContain('08:30–19:00')
    expect(detail.text()).toContain('일반 약국')
    expect(detail.find('a[href^="/pickup"]').exists()).toBe(false)
  })

  it('넓은 지도에서 겹친 약국 수를 표시하고 숫자를 누르면 개별 핀을 다시 표시한다', async () => {
    const { auth, createMarker, setOverlayMap, changeZoom } = await mountHome(
      '11560',
      async () =>
        response(
          pharmacies(
            partner,
            { ...partner, externalId: 'nearby', name: '가까운 약국', longitude: 126.92 },
            { ...partner, externalId: 'far', name: '멀리 있는 약국', longitude: 127.12 },
          ),
        ),
      6,
    )
    await auth.login({ loginId: 'fixture', password: 'fixture', autoLogin: false })
    await flushPromises()

    const [first, second, far, cluster] = createMarker.mock.calls.map(
      ([options]) => options.content as HTMLButtonElement,
    )
    expect(cluster?.textContent).toBe('2')
    expect(setOverlayMap).toHaveBeenCalledWith(first, null)
    expect(setOverlayMap).toHaveBeenCalledWith(second, null)
    expect(setOverlayMap).not.toHaveBeenCalledWith(far, null)

    cluster?.click()

    expect(changeZoom).toHaveBeenLastCalledWith(4, expect.objectContaining({ animate: true }))
    expect(setOverlayMap).toHaveBeenCalledWith(cluster, null)
    expect(setOverlayMap).toHaveBeenCalledWith(first, expect.any(Object))
    expect(setOverlayMap).toHaveBeenCalledWith(second, expect.any(Object))
  })

  it('조회 중 상태를 표시하고 실패 후 재시도하여 빈 결과를 안내한다', async () => {
    let finishFirstRequest!: (value: Response) => void
    const pending = new Promise<Response>((resolve) => {
      finishFirstRequest = resolve
    })
    const search = vi
      .fn()
      .mockReturnValueOnce(pending)
      .mockResolvedValueOnce(response({ ...pharmacies(), isEnd: true }))
    const { wrapper, auth, createMarker } = await mountHome('11560', search)
    await auth.login({ loginId: 'fixture', password: 'fixture', autoLogin: false })
    await flushPromises()
    expect(wrapper.text()).toContain('약국을 불러오는 중이에요')
    finishFirstRequest(response(null, 503, '약국 서비스 오류'))
    await flushPromises()

    expect(wrapper.get('[role="alert"]').text()).toBe('약국 서비스 오류')
    await wrapper.get('.map-message button').trigger('click')
    await flushPromises()
    expect(search.mock.calls).toEqual([
      [1, '11560'],
      [1, '11560'],
    ])
    expect(wrapper.text()).toContain('선택한 지역에서 조회된 약국이 없어요')
    expect(createMarker).not.toHaveBeenCalled()
  })
})

describe('약국 상세 직접 접근', () => {
  it('제휴 약국 상세 조회 후 픽업 진입 시 승인이 해제되면 신청을 차단한다', async () => {
    const { router, pinia, fetchMock } = await mountHome('11560', async () =>
      response(pharmacies()),
    )
    await router.push('/pharmacies/42')
    fetchMock.mockResolvedValueOnce(
      response({
        ...partner,
        latitude: null,
        longitude: null,
        openingHours: null,
        todayOpeningHours: null,
        openingStatus: 'UNKNOWN',
      }),
    )
    const detail = mount(PharmacyDetailView, { global: { plugins: [pinia, router] } })
    await flushPromises()
    expect(fetchMock).toHaveBeenLastCalledWith(
      '/api/pharmacies/42',
      expect.objectContaining({ credentials: 'include' }),
    )
    expect(detail.text()).toContain('운영시간 정보 없음')
    expect(detail.text()).toContain('지도 위치 정보가 없어요')
    await detail.get('a[href="/pickup/42"]').trigger('click')
    await flushPromises()
    detail.unmount()
    fetchMock.mockResolvedValueOnce(
      response({ ...partner, partnershipApproved: false, pharmacyId: null }),
    )
    const pickup = mount(PickupView, { global: { plugins: [pinia, router] } })
    await flushPromises()
    expect(pickup.text()).toContain('픽업을 예약할 수 없어요')
    expect(pickup.find('form').exists()).toBe(false)
  })

  it('지역 코드 누락은 요청하지 않고 일시 오류만 재시도한다', async () => {
    const { router, pinia, fetchMock } = await mountHome('11560', async () =>
      response(pharmacies()),
    )
    await router.push('/pharmacies/kakao-99')
    fetchMock.mockClear()
    const detail = mount(PharmacyDetailView, { global: { plugins: [pinia, router] } })
    await flushPromises()
    expect(fetchMock).not.toHaveBeenCalled()
    expect(detail.text()).toContain('찾을 수 없어요')
    fetchMock.mockResolvedValueOnce(response(null, 503)).mockResolvedValueOnce(response(null, 404))
    await router.push('/pharmacies/kakao-99?regionCode=11560')
    await flushPromises()
    await detail.get('button').trigger('click')
    await flushPromises()
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(detail.text()).toContain('찾을 수 없어요')
    expect(detail.find('button').exists()).toBe(false)
  })
})

it('약국 찾기에서 이름과 제휴 여부로 필터링하고 유형별 상세 링크를 제공한다', async () => {
  const regular = {
    ...partner,
    name: '영등포약국',
    externalId: '99',
    pharmacyId: null,
    partnershipApproved: false,
  }
  const { router, pinia, auth, wrapper } = await mountHome('11560', async () =>
    response(pharmacies(partner, regular)),
  )
  wrapper.unmount()
  await auth.login({ loginId: 'fixture', password: 'fixture', autoLogin: false })
  const view = mount(PharmacyMapView, { global: { plugins: [pinia, router] } })
  await flushPromises()
  expect(view.get('.results a[href="/pharmacies/42"]').text()).toContain(partner.name)
  await view.get('input[type="search"]').setValue('영등포')
  expect(view.get('.results a').attributes('href')).toBe('/pharmacies/kakao-99?regionCode=11560')
  await view.get('input[type="checkbox"]').setValue(true)
  expect(view.text()).toContain('조건에 맞는 약국이 없어요')
  await view.get('input[type="search"]').setValue('')
  expect(view.findAll('.results a')).toHaveLength(1)
  expect(view.get('.results a').text()).toContain(partner.name)
})

it('목록만 5개씩 나누고 다음 서버 결과를 합친 뒤 필터 변경 시 첫 페이지로 돌아간다', async () => {
  const items = Array.from({ length: 17 }, (_, i) => ({
    ...partner,
    externalId: String(i + 1),
    pharmacyId: i + 1,
    name: `약국 ${i + 1}호`,
  }))
  const { router, pinia, auth, wrapper, createMarker } = await mountHome('11560', async (page) =>
    response({ pharmacies: page === 1 ? items.slice(0, 15) : items.slice(15), isEnd: page === 2 }),
  )
  wrapper.unmount()
  await auth.login({ loginId: 'fixture', password: 'fixture', autoLogin: false })
  const view = mount(PharmacyMapView, { global: { plugins: [pinia, router] } })
  await flushPromises()
  const next = () => view.get('button[aria-label="다음 페이지"]').trigger('click')
  expect(view.findAll('.results li')).toHaveLength(5)
  expect(createMarker).toHaveBeenCalledTimes(15)
  expect(view.get('.results').text()).toContain('오늘 08:30–19:00')
  await next()
  expect(view.get('.results strong').text()).toBe('약국 6호')
  expect(createMarker).toHaveBeenCalledTimes(15)
  await next()
  await flushPromises()
  expect(createMarker).toHaveBeenCalledTimes(17)
  await next()
  expect(view.findAll('.results li')).toHaveLength(2)
  expect(view.get('button[aria-label="다음 페이지"]').attributes('disabled')).toBeDefined()
  await view.get('input[type="checkbox"]').setValue(true)
  expect(view.get('[aria-current="page"]').text()).toBe('1')
  await view.get('input[type="search"]').setValue('17호')
  expect(view.get('.results strong').text()).toBe('약국 17호')
  expect(view.find('nav[aria-label="약국 목록 페이지"]').exists()).toBe(false)
})
