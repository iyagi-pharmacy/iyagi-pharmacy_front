import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import PickupChatRequestMemo from '../../components/PickupChatRequestMemo.vue'

const endpoint = '/api/staff/pickup-reservations/8/request-memo'
const csrf = () => Response.json({ success: true, data: { token: 'csrf' } })

afterEach(() => vi.restoreAllMocks())

it('읽기 전용 메모는 현재 값을 표시하고 다시 조회한 값으로 갱신한다', async () => {
  const wrapper = mount(PickupChatRequestMemo, { props: { reservationId: 8, memo: '기존 메모', canEdit: false } })
  expect(wrapper.text()).toContain('기존 메모')
  expect(wrapper.find('button').exists()).toBe(false)
  await wrapper.setProps({ memo: '새 메모' })
  expect(wrapper.text()).toContain('새 메모')
})

it('실패하면 입력을 유지하고 재시도 성공 시 서버 메모를 전달한다', async () => {
  const fetchMock = vi.spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(csrf())
    .mockResolvedValueOnce(Response.json({ success: false, message: '저장 오류' }, { status: 500 }))
    .mockResolvedValueOnce(csrf())
    .mockResolvedValueOnce(Response.json({ success: true, data: { requestMemo: '반영된 메모' } }))
  const wrapper = mount(PickupChatRequestMemo, { props: { reservationId: 8, memo: '기존 메모', canEdit: true } })
  expect(wrapper.get('textarea').element.value).toBe('기존 메모')
  expect(wrapper.get('button[type=submit]').attributes('disabled')).toBeDefined()
  await wrapper.get('textarea').setValue('편집한 메모')
  await wrapper.get('form').trigger('submit')
  await flushPromises()

  expect(wrapper.get('textarea').element.value).toBe('편집한 메모')
  expect(wrapper.get('[role=alert]').text()).toBe('저장 오류')

  await wrapper.get('form').trigger('submit')
  await flushPromises()
  expect(fetchMock).toHaveBeenLastCalledWith(endpoint, expect.objectContaining({
    method: 'PATCH', credentials: 'include',
    headers: { 'X-XSRF-TOKEN': 'csrf', 'Content-Type': 'application/json' },
    body: JSON.stringify({ requestMemo: '편집한 메모' }),
  }))
  expect(wrapper.emitted('saved')).toEqual([['반영된 메모']])
  expect(wrapper.get('textarea').element.value).toBe('반영된 메모')
})
