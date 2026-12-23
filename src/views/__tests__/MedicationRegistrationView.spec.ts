import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { afterEach, expect, it, vi } from 'vitest'
import MedicationDetailView from '../MedicationDetailView.vue'
import { getMedicationImageUrl } from '../../lib/medicationProfiles'
import MedicationRegistrationView from '../MedicationRegistrationView.vue'

const { push, route } = vi.hoisted(() => ({ push: vi.fn(), route: { query: { profileId: '2' }, params: {} as { id?: string } } }))

vi.mock('vue-router', () => ({
  useRoute: () => route,
  useRouter: () => ({ push }),
}))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  push.mockClear()
  route.params = {}
})

it.each([
  { mode: 'official', withPhoto: true },
  { mode: 'official', withPhoto: false },
  { mode: 'manual', withPhoto: true },
  { mode: 'manual', withPhoto: false },
] as const)('복용약 $mode 입력을 등록한다 (사진: $withPhoto)', async ({ mode, withPhoto }) => {
  const createPreview = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test-image')
  const revokePreview = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})

  const payloads: unknown[] = []
  const response = (data: unknown, status = 200) => new Response(JSON.stringify({ data }), { status })
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/api/medication-profiles') return response([
      { profileId: 1, name: '본인', relationship: 'SELF' },
      { profileId: 2, name: '김영희', relationship: 'PARENT' },
    ])
    if (url.startsWith('/api/v1/drugs?')) {
      return response({ items: [{ productId: 73, name: '공식 약', manufacturer: '제약사', strength: null }], hasNext: false })
    }
    if (url === '/api/auth/csrf') return response({ token: 'csrf' })
    if (url === '/api/medication-profiles/2/medications') {
      expect(init).toMatchObject({ method: 'POST', credentials: 'include', headers: { 'X-XSRF-TOKEN': 'csrf' } })
      const headers = new Headers(init?.headers)
      if (withPhoto) {
        expect(headers.has('Content-Type')).toBe(false)
        const multipart = init?.body as FormData
        const medication = multipart.get('medication') as Blob
        expect(medication.type).toBe('application/json')
        expect((multipart.get('image') as File).name).toBe('pill.png')
        payloads.push(JSON.parse(await medication.text()))
      } else {
        expect(headers.get('Content-Type')).toBe('application/json')
        payloads.push(JSON.parse(String(init?.body)))
      }
      if (payloads.length === 1) {
        return new Response(JSON.stringify({ message: '잠시 후 다시 시도해 주세요.' }), { status: 503 })
      }
      return response({ medicationId: 10 }, 201)
    }
    throw new Error('예상하지 못한 요청')
  })
  vi.stubGlobal('fetch', fetchMock)
  const wrapper = mount(MedicationRegistrationView, { global: { plugins: [createPinia()] } })
  try {
    await flushPromises()
    expect(wrapper.get<HTMLSelectElement>('#med-profile').element.value).toBe('2')
    const start = wrapper.get<HTMLInputElement>('#med-start')
    await start.setValue('2026-12-22')

    if (mode === 'official') {
      await wrapper.get('#drug-query').setValue('공식 약')
      await wrapper.get('.search-control button').trigger('click')
      await flushPromises()
      await wrapper.get('input[name="official-drug"]').setValue(true)
      await wrapper.get('input[value="fixed"]').setValue(true)
      await wrapper.get('#med-end').setValue('2026-12-21')
      await wrapper.get('form').trigger('submit')
      expect(wrapper.get('[role="alert"]').text()).toContain('시작일과 같거나 이후')
      expect(payloads).toHaveLength(0)
      await wrapper.get('#med-end').setValue('2026-12-22')
      await wrapper.get('#med-days').setValue('30')
      await wrapper.get('#med-expiry').setValue('2027-01-01')
    } else {
      await wrapper.get('input[value="manual"]').setValue(true)
      await wrapper.get('#med-name').setValue('혈압약')
      expect(wrapper.find('#med-end').exists()).toBe(false)
    }

    const input = wrapper.get<HTMLInputElement>('#med-image')
    async function choose(file: File) {
      Object.defineProperty(input.element, 'files', { configurable: true, value: [file] })
      await input.trigger('change')
    }

    await choose(new File(['pdf'], 'pill.pdf', { type: 'application/pdf' }))
    expect(wrapper.get('[role="alert"]').text()).toContain('JPG 또는 PNG')
    await choose(new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'oversize.png', { type: 'image/png' }))
    expect(wrapper.get('[role="alert"]').text()).toContain('최대 5MB')
    expect(createPreview).not.toHaveBeenCalled()
    await choose(new File(['photo'], 'pill.png', { type: 'image/png' }))
    expect(wrapper.get('.image-preview').attributes('src')).toBe('blob:test-image')
    if (!withPhoto) {
      await wrapper.get('.file-remove').trigger('click')
      expect(wrapper.find('.image-preview').exists()).toBe(false)
      expect(revokePreview).toHaveBeenCalledWith('blob:test-image')
    }

    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('다시 시도')
    expect(start.element.value).toBe('2026-12-22')
    expect(wrapper.find('.image-preview').exists()).toBe(withPhoto)
    expect(push).not.toHaveBeenCalled()
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    const expected = mode === 'official'
      ? { drugId: 73, startedOn: '2026-12-22', endedOn: '2026-12-22', prescribedDays: 30, expiresOn: '2027-01-01' }
      : { enteredName: '혈압약', startedOn: '2026-12-22', endedOn: null }
    expect(payloads).toEqual([expected, expected])
    expect(push).toHaveBeenCalledWith({ name: 'medications', query: { profileId: 2 } })
  } finally {
    wrapper.unmount()
  }
})

it.each(['keep', 'replace', 'remove'] as const)('상세를 조회하고 수정한다 (사진: %s)', async (photoAction) => {
  route.params = { id: '12' }
  const imageUrl = `/api/medications/12/image?case=${photoAction}`
  const medication = {
    medicationId: 12, profileId: 2, drugId: 73, drugName: '공식 약', enteredName: null,
    startedOn: '2026-12-22', endedOn: '2027-01-01', prescribedDays: 10, expiresOn: '2027-02-01',
    status: 'ACTIVE', imageUrl,
  }
  const payloads: unknown[] = []
  const response = (data: unknown, status = 200) => new Response(JSON.stringify({ data }), { status })
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/api/medication-profiles') return response([{ profileId: 2, name: '김영희', relationship: 'PARENT' }])
    if (url === '/api/auth/csrf') return response({ token: 'csrf' })
    if (url === '/api/medications/12/reminders') return response([])
    if (url !== '/api/medications/12') throw new Error('예상하지 못한 요청')
    if (init?.method !== 'PUT') return response(medication)
    expect(init.credentials).toBe('include')
    const headers = new Headers(init.headers)
    expect(headers.get('X-XSRF-TOKEN')).toBe('csrf')
    if (photoAction === 'replace') {
      expect(headers.has('Content-Type')).toBe(false)
      const multipart = init.body as FormData
      expect((multipart.get('image') as File).name).toBe('new.png')
      payloads.push(JSON.parse(await (multipart.get('medication') as Blob).text()))
      if (payloads.length === 1) return new Response(JSON.stringify({ code: 'COMMON_004' }), { status: 413 })
    } else {
      expect(headers.get('Content-Type')).toBe('application/json')
      payloads.push(JSON.parse(String(init.body)))
    }
    return response({ ...medication, imageUrl: photoAction === 'remove' ? null : imageUrl })
  })
  vi.stubGlobal('fetch', fetchMock)
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:edit-image')
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
  const options = { global: { plugins: [createPinia()], stubs: { RouterLink: RouterLinkStub } } }
  const detail = mount(MedicationDetailView, options)
  await flushPromises()
  expect(detail.get('h1').text()).toBe('공식 약')
  expect(detail.text()).toContain('김영희')
  detail.unmount()
  const wrapper = mount(MedicationRegistrationView, options)
  try {
    await flushPromises()
    expect(wrapper.get('.edit-target').text()).toContain('김영희')
    expect(wrapper.find('#med-profile').exists()).toBe(false)
    expect(wrapper.get('.current-image img').attributes('src')).toBe(imageUrl)
    expect(wrapper.get<HTMLInputElement>('#med-end').element.value).toBe('2027-01-01')
    await wrapper.get('input[value="long"]').setValue(true)
    await wrapper.get('#med-days').setValue('')
    await wrapper.get('#med-expiry').setValue('')
    if (photoAction === 'remove') {
      await wrapper.get('.current-image button').trigger('click')
      expect(wrapper.find('.current-image img').exists()).toBe(false)
    }
    if (photoAction === 'replace') {
      const input = wrapper.get('#med-image')
      Object.defineProperty(input.element, 'files', { value: [new File(['image'], 'new.png', { type: 'image/png' })] })
      await input.trigger('change')
      await wrapper.get('form').trigger('submit')
      await flushPromises()
      expect(wrapper.get('[role="alert"]').text()).toContain('최대 5MB')
      expect(wrapper.get('.image-preview').attributes('src')).toBe('blob:edit-image')
    }
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(payloads.at(-1)).toEqual({
      drugId: 73, startedOn: '2026-12-22', endedOn: null, prescribedDays: null, expiresOn: null,
      ...(photoAction === 'remove' ? { removeImage: true } : {}),
    })
    expect(push).toHaveBeenCalledWith({ name: 'medications', query: { profileId: 2 } })
    expect(getMedicationImageUrl(imageUrl)?.includes('&v=')).toBe(photoAction === 'replace')
    expect(fetchMock.mock.calls.filter(([url, init]) => url === '/api/medications/12' && !init?.method)).toHaveLength(2)
  } finally {
    wrapper.unmount()
  }
})
