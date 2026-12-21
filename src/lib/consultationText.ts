// 저장된 원문은 그대로 두고, 말풍선과 카드에서 읽을 때만 문단 공백을 넣는다.
export function formatConsultationText(text: string): string {
  return text.replace(/\r\n?/g, '\n').split('\n').map((line) => {
    if (line.trimStart().startsWith('출처:') || line.length < 100) return line
    // 한글 문장 종결 뒤에서만 나눠 소수점, 용량, 번호 목록의 숫자를 보존한다.
    return line.replace(/([가-힣][.!?。！？])[ \t]*(?=[가-힣A-Za-z0-9(])/g, '$1\n\n')
  }).join('\n').replace(/\n+[ \t]*(?=출처:|\d+\. [^\n]+ — )/g, '\n\n')
}
