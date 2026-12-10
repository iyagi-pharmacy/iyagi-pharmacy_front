import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import FilePicker from '@/components/FilePicker.vue'

describe('FilePicker', () => {
  it('선택 전에는 안내 문구를 표시하고 삭제 버튼을 숨긴다', () => {
    const wrapper = mount(FilePicker, {
      props: { id: 'prescription', accept: 'image/*,.pdf' },
    })

    expect(wrapper.text()).toContain('파일 선택')
    expect(wrapper.text()).toContain('파일 한 개를 선택할 수 있어요.')
    expect(wrapper.get('input').attributes('accept')).toBe('image/*,.pdf')
    expect(wrapper.find('button[aria-label]').exists()).toBe(false)
    expect(wrapper.emitted('change')).toBeUndefined()
  })

  it('선택한 파일명을 표시하고 파일을 전달한 뒤 삭제하면 초기 상태로 돌아간다', async () => {
    const wrapper = mount(FilePicker, { props: { id: 'prescription' } })
    const input = wrapper.get('input')
    const file = new File(['example prescription'], 'prescription.pdf', {
      type: 'application/pdf',
    })

    // 읽기 전용 files 속성 재정의를 통한 파일 선택 재현
    Object.defineProperty(input.element, 'files', { value: [file], configurable: true })
    await input.trigger('change')

    expect(wrapper.text()).toContain('prescription.pdf')
    expect(wrapper.emitted('change')).toEqual([[file]])

    await wrapper.get('button[aria-label="prescription.pdf 삭제"]').trigger('click')

    expect(wrapper.text()).toContain('파일 선택')
    expect(wrapper.text()).not.toContain('prescription.pdf')
    expect(wrapper.find('button[aria-label]').exists()).toBe(false)
    expect(input.element.value).toBe('')
    expect(wrapper.emitted('change')).toEqual([[file], [null]])
  })
})
