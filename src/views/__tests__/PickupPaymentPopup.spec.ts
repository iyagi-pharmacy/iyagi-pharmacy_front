import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import PickupPaymentReturnView from '@/views/PickupPaymentReturnView.vue'
import PickupView from '@/views/PickupView.vue'
import { useAuthStore } from '@/stores/auth'

const preparePickupPayment = vi.hoisted(() => vi.fn())
const confirmKakaoPickupPayment = vi.hoisted(() => vi.fn())

vi.mock('@/lib/pickupPayment', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/lib/pickupPayment')>()
  return { ...original, preparePickupPayment, confirmKakaoPickupPayment }
})

vi.mock('@/lib/usePharmacyDetail', async () => {
  const { computed, ref } = await import('vue')
  const pharmacy = ref({
    externalId: 'kakao-42',
    pharmacyId: 42,
    name: '테스트약국',
    address: '서울시 영등포구',
    phone: '02-1234-5678',
    latitude: 37.5,
    longitude: 126.9,
    partnershipApproved: true,
    todayOpeningHours: { opensAt: '09:00', closesAt: '18:00' },
    openingStatus: 'OPEN' as const,
    openingHours: {
      1: { opensAt: '09:00', closesAt: '18:00' },
      2: { opensAt: '09:00', closesAt: '18:00' },
      3: { opensAt: '09:00', closesAt: '18:00' },
      4: { opensAt: '09:00', closesAt: '18:00' },
      5: { opensAt: '09:00', closesAt: '18:00' },
      6: { opensAt: '09:00', closesAt: '18:00' },
      7: { opensAt: '09:00', closesAt: '18:00' },
    },
    holidayOpeningHours: null,
  })
  return {
    usePharmacyDetail: () => ({
      pharmacy,
      loading: ref(false),
      failed: ref(false),
      retry: ref(0),
      pickupId: computed(() => pharmacy.value.pharmacyId),
    }),
  }
})

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })
  return { promise, resolve, reject }
}

async function mountPickup() {
  const pinia = createPinia()
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/pickup/:pharmacyId', name: 'pickup', component: PickupView },
      { path: '/reservations/:id', name: 'reservation-detail', component: { template: '<div />' } },
    ],
  })
  await router.push('/pickup/42')
  await router.isReady()
  const auth = useAuthStore(pinia)
  auth.user = {
    id: 1,
    loginId: 'consumer',
    email: 'consumer@example.com',
    phoneNumber: '01012345678',
    profileImageUrl: null,
    nickname: '소비자',
    birthDate: null,
    age: null,
    role: 'CONSUMER',
    regionCode: '11560',
    pharmacyId: null,
  }
  const wrapper = mount(PickupView, { global: { plugins: [pinia, router] } })
  const fileInput = wrapper.get<HTMLInputElement>('input[type="file"]')
  const prescription = new File(['prescription'], 'prescription.pdf', { type: 'application/pdf' })
  Object.defineProperty(fileInput.element, 'files', { configurable: true, value: [prescription] })
  await fileInput.trigger('change')
  await wrapper.get<HTMLInputElement>('#pickup-at').setValue('2030-01-01T10:00')
  await wrapper.get('form').trigger('submit')
  return { wrapper, router }
}

function popupStub() {
  const popup = {
    closed: false,
    close: vi.fn(function (this: { closed: boolean }) { this.closed = true }),
    document: { title: '', body: { textContent: '' } },
    location: { replace: vi.fn() },
  }
  return popup
}

describe('카카오페이 팝업 결제', () => {
  beforeEach(() => {
    preparePickupPayment.mockReset()
    confirmKakaoPickupPayment.mockReset()
    sessionStorage.clear()
    vi.restoreAllMocks()
    Object.defineProperty(window, 'opener', { configurable: true, value: null })
  })

  it('결제 준비 응답을 기다리기 전에 팝업을 열고 응답 URL로 이동시킨다', async () => {
    const preparation = deferred<{
      paymentAttemptId: number
      paymentProvider: 'KAKAO_PAY'
      amount: number
      redirectUrl: string
    }>()
    preparePickupPayment.mockReturnValue(preparation.promise)
    const popup = popupStub()
    const open = vi.spyOn(window, 'open').mockReturnValue(popup as unknown as Window)
    const { wrapper } = await mountPickup()

    await wrapper.get('.payment-option--kakao').trigger('click')

    expect(open).toHaveBeenCalledOnce()
    expect(popup.location.replace).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('결제 중...')
    expect(wrapper.text()).toContain('결제창을 준비하고 있어요')
    expect(wrapper.find('.payment-option--kakao').exists()).toBe(false)

    preparation.resolve({
      paymentAttemptId: 101,
      paymentProvider: 'KAKAO_PAY',
      amount: 5000,
      redirectUrl: 'https://payment.example.test/ready',
    })
    await flushPromises()

    expect(popup.location.replace).toHaveBeenCalledWith('https://payment.example.test/ready')
    wrapper.unmount()
  })

  it('팝업이 차단되면 준비 API를 호출하지 않고 안내한다', async () => {
    vi.spyOn(window, 'open').mockReturnValue(null)
    const { wrapper } = await mountPickup()

    await wrapper.get('.payment-option--kakao').trigger('click')

    expect(preparePickupPayment).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('결제 팝업이 차단됐어요')
    wrapper.unmount()
  })

  it('결제 준비가 실패하면 팝업을 닫고 기존 입력값을 유지한다', async () => {
    preparePickupPayment.mockRejectedValue(new Error('결제 준비 실패'))
    const popup = popupStub()
    vi.spyOn(window, 'open').mockReturnValue(popup as unknown as Window)
    const { wrapper } = await mountPickup()

    await wrapper.get('.payment-option--kakao').trigger('click')
    await flushPromises()

    expect(popup.close).toHaveBeenCalledOnce()
    expect(wrapper.get<HTMLInputElement>('#pickup-at').element.value).toBe('2030-01-01T10:00')
    expect(wrapper.text()).toContain('prescription.pdf')
    expect(wrapper.text()).toContain('결제 준비 실패')
    expect(wrapper.find('.payment-option--kakao').exists()).toBe(true)
    wrapper.unmount()
  })

  it('출처와 결제 시도 ID가 일치하는 팝업 메시지만 예약 상세 이동에 사용한다', async () => {
    preparePickupPayment.mockResolvedValue({
      paymentAttemptId: 202,
      paymentProvider: 'KAKAO_PAY',
      amount: 5000,
      redirectUrl: 'https://payment.example.test/ready',
    })
    const popup = popupStub()
    vi.spyOn(window, 'open').mockReturnValue(popup as unknown as Window)
    const { wrapper, router } = await mountPickup()
    await wrapper.get('.payment-option--kakao').trigger('click')
    await flushPromises()

    window.dispatchEvent(new MessageEvent('message', {
      origin: window.location.origin,
      source: popup as unknown as Window,
      data: { type: 'PICKUP_PAYMENT_CONFIRMED', paymentAttemptId: 999, reservationId: 77 },
    }))
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('pickup')

    window.dispatchEvent(new MessageEvent('message', {
      origin: 'https://untrusted.example.test',
      source: popup as unknown as Window,
      data: { type: 'PICKUP_PAYMENT_CONFIRMED', paymentAttemptId: 202, reservationId: 77 },
    }))
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('pickup')

    window.dispatchEvent(new MessageEvent('message', {
      origin: window.location.origin,
      source: popup as unknown as Window,
      data: { type: 'PICKUP_PAYMENT_CONFIRMED', paymentAttemptId: 202, reservationId: 77 },
    }))
    await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/reservations/77')
    wrapper.unmount()
  })

  it('팝업 성공 화면은 승인 결과를 원래 탭에 전달하고 닫힌다', async () => {
    confirmKakaoPickupPayment.mockResolvedValue({
      reservationId: 303,
      status: 'PENDING_CONFIRMATION',
      paymentStatus: 'PAID',
    })
    const opener = { closed: false, postMessage: vi.fn() }
    Object.defineProperty(window, 'opener', { configurable: true, value: opener })
    const close = vi.spyOn(window, 'close').mockImplementation(() => {})
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/pickup/payment/success', name: 'pickup-payment-success', component: PickupPaymentReturnView },
        { path: '/reservations/:id', name: 'reservation-detail', component: { template: '<div />' } },
      ],
    })
    await router.push('/pickup/payment/success?paymentAttemptId=202&pg_token=token')
    await router.isReady()

    const wrapper = mount(PickupPaymentReturnView, { global: { plugins: [router] } })
    await flushPromises()

    expect(confirmKakaoPickupPayment).toHaveBeenCalledWith(202, 'token')
    expect(opener.postMessage).toHaveBeenCalledWith({
      type: 'PICKUP_PAYMENT_CONFIRMED',
      paymentAttemptId: 202,
      reservationId: 303,
    }, window.location.origin)
    expect(close).toHaveBeenCalledOnce()
    wrapper.unmount()
  })
})
