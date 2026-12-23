export type RegionOption = { code: string; name: string }

async function getRegions(url: string, key: 'provinces' | 'districts', signal?: AbortSignal) {
  const response = await fetch(url, { signal })
  const body = (await response.json()) as {
    success?: boolean
    data?: RegionOption[] | Partial<Record<typeof key, RegionOption[]>>
    message?: string
  }
  const data = Array.isArray(body.data) ? body.data : body.data?.[key]
  if (!response.ok || body.success !== true || !Array.isArray(data)) {
    throw new Error(body.message || '지역 목록을 불러오지 못했어요.')
  }
  return data.filter((item) => typeof item.code === 'string' && typeof item.name === 'string')
}

export function getProvinces(signal?: AbortSignal) {
  return getRegions('/api/regions/provinces', 'provinces', signal)
}

export function getDistricts(provinceCode: string, signal?: AbortSignal) {
  return getRegions(
    `/api/regions/districts?provinceCode=${encodeURIComponent(provinceCode)}`,
    'districts',
    signal,
  )
}
