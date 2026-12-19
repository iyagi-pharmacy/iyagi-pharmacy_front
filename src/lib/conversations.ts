export async function createSymptomConversation(signal: AbortSignal): Promise<string> {
  // 세션 쿠키와 함께 발급받은 CSRF 토큰을 상태 변경 요청에 전달한다.
  const csrf = await fetch('/api/auth/csrf', { credentials: 'include', signal })
  if (!csrf.ok) throw new Error('보안 정보를 가져오지 못했어요.')
  const token = (await csrf.json()).data?.token
  if (typeof token !== 'string' || !token) throw new Error('보안 정보를 확인할 수 없어요.')

  const response = await fetch('/api/v1/ai/conversations', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', 'X-XSRF-TOKEN': token },
    body: JSON.stringify({ mode: 'SYMPTOM' }),
    signal,
  })
  if (response.status === 401) throw new Error('로그인 후 상담을 시작해 주세요.')
  if (!response.ok) throw new Error('상담방을 만들지 못했어요.')

  const { conversationId } = await response.json()
  if (!Number.isSafeInteger(conversationId) || conversationId <= 0) {
    throw new Error('상담방 번호를 확인할 수 없어요.')
  }
  return String(conversationId)
}
