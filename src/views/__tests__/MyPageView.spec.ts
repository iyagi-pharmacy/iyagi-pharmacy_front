import { mount, RouterLinkStub } from '@vue/test-utils'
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
    expect(card.get('h2').text()).toBe(user.fullName)
    expect(card.get('p').text()).toBe(user.email)
    expect(wrapper.text()).not.toContain('프로필 수정')
    if (profileImageUrl) {
      const photo = card.get('img')
      expect(photo.attributes('src')).toBe(photoPath)
      expect(photo.attributes('crossorigin')).toBeUndefined()
      await photo.trigger('error')
    }
    expect(card.find('img').exists()).toBe(false)
    expect(card.get('.avatar').text()).toBe('박')
  } finally {
    wrapper.unmount()
  }
})
