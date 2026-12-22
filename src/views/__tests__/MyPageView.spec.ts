import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { afterEach, expect, it, vi } from 'vitest'
import { useAuthStore, type AuthUser } from '../../stores/auth'
import MyPageView from '../MyPageView.vue'

vi.mock('vue-router', () => ({
  useRoute: () => ({ name: 'mypage' }),
  useRouter: () => ({}),
}))

afterEach(() => vi.unstubAllGlobals())

const photoPath = '/api/auth/me/profile-image'

it.each([
  { flow: '로그인', url: '/api/auth/login', profileImageUrl: photoPath },
  { flow: '로그인', url: '/api/auth/login', profileImageUrl: null },
  { flow: '새로고침', url: '/api/auth/me', profileImageUrl: photoPath },
  { flow: '새로고침', url: '/api/auth/me', profileImageUrl: null },
])('$flow 후 사진 경로가 $profileImageUrl 일 때 프로필을 표시한다', async ({ url, profileImageUrl }) => {
  const user: AuthUser = {
    id: 1,
    loginId: 'consumer',
    fullName: '박소연',
    nickname: '소연',
    email: 'soyeon@example.com',
    phoneNumber: '01012345678',
    profileImageUrl,
    regionCode: '11560',
    role: 'CONSUMER',
    birthDate: null,
    age: null,
  }
  const fetchMock = vi.fn(async (path: string) =>
    new Response(JSON.stringify({ success: true, data: path === url ? user : null })),
  )
  vi.stubGlobal('fetch', fetchMock)
  const pinia = createPinia()
  const auth = useAuthStore(pinia)
  if (url === '/api/auth/login') {
    await auth.login({ loginId: user.loginId, password: 'test', autoLogin: false })
  } else {
    await auth.initialize()
  }

  const wrapper = mount(MyPageView, { global: { plugins: [pinia], stubs: { RouterLink: RouterLinkStub } } })
  try {
    expect(fetchMock).toHaveBeenCalledWith(url, expect.objectContaining({ credentials: 'include' }))
    const card = wrapper.get('.profile-card')
    expect(card.get('h2').text()).toBe(user.nickname)
    expect(wrapper.get('h1').text()).toBe(`${user.nickname}님, 안녕하세요`)
    expect(card.get('p').text()).toBe(user.email)
    expect(wrapper.find('#profile-nickname').exists()).toBe(false)
    if (profileImageUrl) {
      const photo = card.get('img')
      expect(photo.attributes('src')).toBe(photoPath)
      expect(photo.attributes('crossorigin')).toBeUndefined()
      await photo.trigger('error')
    }
    expect(card.find('img').exists()).toBe(false)
    expect(card.get('.avatar').text()).toBe('소')
  } finally {
    wrapper.unmount()
  }
})

it.each([true, false])('프로필을 수정하고 실패 후 재시도한다 (사진 첨부: %s)', async (withPhoto) => {
  const profile = { nickname: withPhoto ? '새닉네임' : '소연', phoneNumber: '01098765432', regionCode: '26110' }
  const user = {
    id: 1, loginId: 'consumer', fullName: '박소연', nickname: '소연', phoneNumber: '01012345678',
    email: 'soyeon@example.com', profileImageUrl: photoPath, regionCode: '11560',
    role: 'CONSUMER', birthDate: null, age: null,
  } satisfies AuthUser
  const failures = withPhoto ? ['AUTH_004', 'AUTH_011', 'AUTH_003', 'COMMON_004'] : []
  const submitted: RequestInit[] = []
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    let data: unknown = null
    if (url === '/api/auth/me') data = user
    if (url.startsWith('/api/auth/nickname-availability?')) {
      const candidate = new URL(url, 'http://localhost').searchParams.get('nickname')
      data = { available: candidate !== '중복닉네임' }
    }
    if (url === '/api/auth/csrf') data = { token: 'csrf-token' }
    if (url === '/api/regions/provinces') data = [{ code: '11', name: '서울' }, { code: '26', name: '부산' }]
    if (url === '/api/regions/districts?provinceCode=11') data = [{ code: '11560', name: '영등포구' }]
    if (url === '/api/regions/districts?provinceCode=26') data = [{ code: '26110', name: '중구' }]
    if (url === '/api/auth/me/profile' && init) {
      submitted.push(init)
      const code = failures.shift()
      if (code) return new Response(JSON.stringify({ code }), { status: 400 })
      data = { ...user, ...profile }
    }
    return new Response(JSON.stringify({ success: true, data }))
  })
  vi.stubGlobal('fetch', fetchMock)
  const pinia = createPinia()
  const auth = useAuthStore(pinia)
  await auth.initialize()
  const wrapper = mount(MyPageView, { global: { plugins: [pinia], stubs: { RouterLink: RouterLinkStub } } })
  try {
    await wrapper.get('.profile-edit-button').trigger('click')
    await flushPromises()
    const form = wrapper.get('form.profile-edit')
    const nickname = form.get<HTMLInputElement>('#profile-nickname')
    const checkNickname = form.get<HTMLButtonElement>('.nickname-action button')
    expect(checkNickname.element.disabled).toBe(true)
    const phone = form.get<HTMLInputElement>('#profile-phone')
    const province = form.get<HTMLSelectElement>('#profile-province')
    const district = form.get<HTMLSelectElement>('#profile-district')
    expect(nickname.element.value).toBe(user.nickname)
    expect(phone.element.value).toBe(user.phoneNumber)
    expect(province.element.value).toBe('11')
    expect(district.element.value).toBe(user.regionCode)
    expect(form.get('.current-photo').attributes('src')).toBe(photoPath)
    if (withPhoto) {
      await nickname.setValue(profile.nickname)
      expect(checkNickname.element.disabled).toBe(false)
      await nickname.setValue(user.nickname)
      expect(checkNickname.element.disabled).toBe(true)
      await checkNickname.trigger('click')
      expect(fetchMock.mock.calls.some(([url]) => url.startsWith('/api/auth/nickname-availability?'))).toBe(false)
    }
    await nickname.setValue(profile.nickname)
    await phone.setValue('010-9876-5432')
    await province.setValue('26')
    await flushPromises()
    expect(district.element.value).toBe('')
    await district.setValue(profile.regionCode)

    if (withPhoto) {
      await form.trigger('submit')
      expect(form.get('#profile-nickname-error').text()).toContain('중복 확인')
      await nickname.setValue('중복닉네임')
      await checkNickname.trigger('click')
      await flushPromises()
      expect(form.get('#profile-nickname-error').text()).toContain('이미 사용 중')
      await nickname.setValue(profile.nickname)
      await checkNickname.trigger('click')
      await flushPromises()
      expect(form.get('.nickname-success').text()).toContain('사용 가능한')
      await nickname.setValue('다른닉네임')
      await nickname.setValue(profile.nickname)
      await form.trigger('submit')
      expect(form.get('#profile-nickname-error').text()).toContain('중복 확인')
      expect(submitted).toHaveLength(0)
      await checkNickname.trigger('click')
      await flushPromises()

      const input = form.get('#profile-image')
      const photo = new File(['photo'], 'profile.png', { type: 'image/png' })
      Object.defineProperty(input.element, 'files', { value: [photo] })
      await input.trigger('change')
      for (const field of ['#profile-nickname-error', '#profile-region-error .error', '.photo-field .error', '.photo-field .error']) {
        await form.trigger('submit')
        await flushPromises()
        expect(form.get(field).attributes('role')).toBe('alert')
        expect(form.text()).toContain('profile.png')
        expect(nickname.element.value).toBe(profile.nickname)
        expect(district.element.value).toBe(profile.regionCode)
        expect(auth.user?.regionCode).toBe(user.regionCode)
        if (field === '#profile-nickname-error') {
          await checkNickname.trigger('click')
          await flushPromises()
        }
      }
    }

    await form.trigger('submit')
    await flushPromises()
    expect(wrapper.find('form.profile-edit').exists()).toBe(false)
    expect(auth.user).toMatchObject(profile)
    expect(wrapper.get('.profile-card h2').text()).toBe(profile.nickname)
    const imageUrl = new URL(wrapper.get('.profile-card img').attributes('src')!, window.location.origin)
    expect(imageUrl.pathname).toBe(photoPath)
    expect(imageUrl.searchParams.has('v')).toBe(withPhoto)
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/csrf', { credentials: 'include' })
    expect(submitted).toHaveLength(withPhoto ? 5 : 1)
    expect(fetchMock.mock.calls.some(([url]) => url.startsWith('/api/auth/nickname-availability?'))).toBe(withPhoto)
    for (const request of submitted) {
      expect(request).toMatchObject({
        method: 'PUT',
        credentials: 'include',
        headers: { 'X-XSRF-TOKEN': 'csrf-token' },
      })
      expect(new Headers(request.headers).has('Content-Type')).toBe(false)
      const payload = request.body as FormData
      const json = payload.get('profile') as Blob
      expect(json.type).toBe('application/json')
      expect(JSON.parse(await json.text())).toEqual(profile)
      expect(payload.has('profileImage')).toBe(withPhoto)
      if (withPhoto) expect((payload.get('profileImage') as File).name).toBe('profile.png')
    }
  } finally {
    wrapper.unmount()
  }
})
