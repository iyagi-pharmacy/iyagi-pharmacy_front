export interface MapInstance {
  panTo(position: object): void
  setCenter(position: object): void
  getLevel(): number
  setLevel(level: number, options?: { animate: boolean; anchor: object }): void
  getProjection(): { containerPointFromCoords(position: object): { x: number; y: number } }
  relayout(): void // 지도 크기 변경 시 호출
}

export interface MarkerInstance {
  setMap(map: MapInstance | null): void
  setZIndex(zIndex: number): void
}

export interface MapsSdk {
  event: {
    addListener(map: MapInstance, event: 'idle', listener: () => void): void
    removeListener(map: MapInstance, event: 'idle', listener: () => void): void
  }
  CustomOverlay: new (options: {
    map: MapInstance
    position: object
    content: HTMLElement
    clickable: boolean
    yAnchor: number
    zIndex?: number
  }) => MarkerInstance
  services: {
    Status: { OK: string }
    Geocoder: new () => {
      addressSearch(
        address: string,
        callback: (results: { x: string; y: string }[], status: string) => void,
      ): void
    }
  }
  load(callback: () => void): void // SDK 초기화 후 콜백 호출
  LatLng: new (latitude: number, longitude: number) => object // 위도 경도 객체 생성
  Map: new (container: HTMLElement, options: { center: object; level: number }) => MapInstance // 지도 객체 생성
}

const getMaps = () => (window as Window & { kakao?: { maps?: MapsSdk } }).kakao?.maps
let sdkPromise: Promise<MapsSdk> | undefined // SDK 로딩 Promise 캐시

// 카카오 지도 SDK를 불러옴
// SDK를 불러오지 못하면 Promise가 reject되며, 실패한 Promise는 재사용하지 않아 화면 재진입 시 다시 시도
export function loadKakaoMaps(): Promise<MapsSdk> {
  if (sdkPromise) return sdkPromise

  const appKey = import.meta.env.VITE_KAKAO_MAP_APP_KEY?.trim() // 키 확인
  if (!appKey) return Promise.reject(new Error('카카오 지도 키가 설정되지 않았습니다.'))

  sdkPromise = new Promise<MapsSdk>((resolve, reject) => {
    const script = document.createElement('script')
    let settled = false

    // 작업 종료 시 정리
    const cleanup = () => {
      window.clearTimeout(timeout)
      script.onload = null
      script.onerror = null
    }

    const fail = () => {
      if (settled) return
      settled = true
      cleanup()
      script.remove()
      reject(new Error('카카오 지도 SDK를 불러오지 못했습니다.'))
    }

    // SDK 초기화
    const initialize = () => {
      if (settled) return

      // SDK 객체 확인
      const maps = getMaps()
      if (typeof maps?.load !== 'function') return fail()

      // SDK 초기화 후 콜백 호출
      try {
        maps.load(() => {
          if (settled) return
          if (typeof maps.Map !== 'function' || typeof maps.LatLng !== 'function') return fail()
          settled = true
          cleanup()
          resolve(maps)
        })
      } catch {
        fail()
      }
    }

    // 스크립트 다운로드와 maps.load() 초기화를 합쳐 최대 15초 대기
    const timeout = window.setTimeout(fail, 15000)
    if (getMaps()) {
      initialize()
      return
    }

    script.async = true
    script.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${encodeURIComponent(appKey)}&autoload=false&libraries=services`
    script.onload = initialize
    script.onerror = fail
    document.head.appendChild(script)
  }).catch((error: unknown) => {
    // 실패한 Promise를 계속 재사용하지 않아 화면 재진입 시 다시 시도
    sdkPromise = undefined
    throw error
  })

  return sdkPromise
}

/*
컴포넌트에서 호출
  → 기존 Promise가 있으면 공유
  → 키 확인
  → SDK 비동기 요청
  → load 이벤트
  → 전역 객체 확인
  → maps.load() 완료
  → resolve(maps)
  → 컴포넌트에서 지도 생성

오류 또는 15초 초과
  → reject()
  → 컴포넌트에서 오류 안내
  → 다음 호출 시 재시도 가능
*/
