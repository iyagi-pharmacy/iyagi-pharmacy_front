import { ref, type Ref } from 'vue'
import { getDistricts, getProvinces, type RegionOption } from './regions'

export function useRegionSelection(regionCode: Ref<string>) {
  const provinces = ref<RegionOption[]>([])
  const districts = ref<RegionOption[]>([])
  const selectedProvinceCode = ref(regionCode.value.slice(0, 2))
  const isLoadingProvinces = ref(false)
  const isLoadingDistricts = ref(false)
  const provinceError = ref('')
  const districtError = ref('')
  let districtRequestGeneration = 0

  // 시·도 목록은 화면 진입 시 조회하고 실패하면 사용자가 같은 단계에서 다시 요청할 수 있게 한다.
  const loadProvinces = async () => {
    isLoadingProvinces.value = true
    provinceError.value = ''
    try {
      provinces.value = await getProvinces()
    } catch (requestError) {
      provinces.value = []
      provinceError.value = requestError instanceof Error ? requestError.message : '시·도 목록을 불러오지 못했어요.'
    } finally { isLoadingProvinces.value = false }
  }

  const loadDistricts = async () => {
    const requestGeneration = ++districtRequestGeneration
    const provinceCode = selectedProvinceCode.value
    districts.value = []
    districtError.value = ''
    if (!provinceCode) {
      isLoadingDistricts.value = false
      return
    }
    isLoadingDistricts.value = true
    try {
      const requestedDistricts = await getDistricts(provinceCode)
      // 늦게 도착한 이전 시·도의 응답은 현재 선택의 목록을 덮어쓰지 않는다.
      if (requestGeneration !== districtRequestGeneration || selectedProvinceCode.value !== provinceCode) return
      districts.value = requestedDistricts
      if (requestedDistricts.length === 0) districtError.value = '선택한 시·도에 등록된 시·군·구가 없어요.'
    } catch (requestError) {
      if (requestGeneration !== districtRequestGeneration || selectedProvinceCode.value !== provinceCode) return
      districtError.value = requestError instanceof Error ? requestError.message : '시·군·구 목록을 불러오지 못했어요.'
    } finally {
      if (requestGeneration === districtRequestGeneration && selectedProvinceCode.value === provinceCode) isLoadingDistricts.value = false
    }
  }

  // 초기 조회와 재시도에서는 기존 지역을 유지하고 시·도를 바꿀 때만 초기화한다.
  const onProvinceChange = () => {
    regionCode.value = ''
    return loadDistricts()
  }

  return { provinces, districts, selectedProvinceCode, isLoadingProvinces, isLoadingDistricts, provinceError, districtError, loadProvinces, loadDistricts, onProvinceChange }
}
