import { describe, expect, it } from 'vitest'
import { formatConsultationText } from '../consultationText'

describe('상담 답변 문단', () => {
  it('긴 공식 문장을 분리하고 수치와 출처 주소를 보존한다', () => {
    const sentence = '공식 문서에 표시된 0.5 mg과 4,000 mg의 표기를 확인하십시오.'
    const source = '출처: 식약처 https://nedrug.mfds.go.kr/example?itemSeq=1'
    expect(formatConsultationText([sentence, sentence, sentence].join(' ') + '\n' + source))
      .toBe([sentence, sentence, sentence, source].join('\n\n'))
  })

  it('짧은 답변에서도 출처 앞에 빈 줄을 하나만 둔다', () => {
    expect(formatConsultationText('품목명\n공식 원문\n\n출처: 식약처')).toBe('품목명\n공식 원문\n\n출처: 식약처')
    expect(formatConsultationText('품목명\n공식 원문\n출처: 식약처')).toBe('품목명\n공식 원문\n\n출처: 식약처')
  })
})
