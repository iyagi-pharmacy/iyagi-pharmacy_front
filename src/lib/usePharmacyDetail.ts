import { computed, ref, watch } from 'vue'
import { getPharmacyDetail, type PharmacyDetail } from './pharmacySearch'

export function usePharmacyDetail(id: () => string, regionCode: () => unknown = () => undefined) {
  const pharmacy = ref<PharmacyDetail | null>(null)
  const loading = ref(false)
  const failed = ref(false)
  const retry = ref(0)
  const pickupId = computed(() =>
    pharmacy.value?.partnershipApproved ? pharmacy.value.pharmacyId : null,
  )

  watch(
    [id, regionCode, retry],
    async ([key, region], _, onCleanup) => {
      const request = new AbortController()
      onCleanup(() => request.abort())
      pharmacy.value = null
      loading.value = true
      failed.value = false
      try {
        const detail = await getPharmacyDetail(key, region, request.signal)
        if (!request.signal.aborted) pharmacy.value = detail
      } catch {
        if (!request.signal.aborted) failed.value = true
      } finally {
        if (!request.signal.aborted) loading.value = false
      }
    },
    { immediate: true },
  )

  return { pharmacy, loading, failed, retry, pickupId }
}
