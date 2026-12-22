// crsf 토큰을 가져오는 함수
async function fetchCsrfToken(signal: AbortSignal): Promise<string> {
  const response = await fetch('/api/auth/csrf', {
    credentials: 'include',
    signal,
  })

  if (!response.ok) throw new Error('보안 정보를 가져오지 못했어요.')

  const token = (await response.json()).data?.token
  if (typeof token !== 'string' || !token) {
    throw new Error('보안 정보를 확인할 수 없어요.')
  }

  return token
}

export async function createConversation(mode: ConsultationRequest['mode'], signal: AbortSignal): Promise<string> {
  // 세션 쿠키와 함께 발급받은 CSRF 토큰을 상태 변경 요청에 전달한다.
  const token = await fetchCsrfToken(signal)
  if (typeof token !== 'string' || !token) throw new Error('보안 정보를 확인할 수 없어요.')

  const response = await fetch('/api/v1/ai/conversations', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', 'X-XSRF-TOKEN': token },
    body: JSON.stringify({ mode }),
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

export async function renameConversation(id: number, title: string, signal: AbortSignal) {
  const token = await fetchCsrfToken(signal)
  const response = await fetch(`/api/v1/ai/conversations/${id}/title`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', 'X-XSRF-TOKEN': token },
    credentials: 'include',
    body: JSON.stringify({ title }),
    signal,
  })
  if (!response.ok) throw new Error('제목을 저장하지 못했어요.')
  return ((await response.json()) as { title: string }).title
}

export interface ConversationSummary {
  title?: string | null
  conversationId: number
  mode: string
  updatedAt: string // JSON에서는 날짜가 문자열로 전달된다.
}

interface ConversationListResponse {
  items: ConversationSummary[]
  nextCursor: string | null
}

// 이전 상담 목록을 조회한다.
// 서버가 제공하는 페이지네이션을 따른다.
export async function fetchConversations(
  signal: AbortSignal,
  cursor?: string,
): Promise<ConversationListResponse> {
  const url = new URL('/api/v1/ai/conversations', window.location.origin)

  // 첫 조회에서는 cursor를 생략하고, 다음 페이지부터 서버가 준 값을 보낸다.
  if (cursor) url.searchParams.set('cursor', cursor)

  const response = await fetch(url, {
    credentials: 'include', // 서버가 로그인 세션으로 내 상담 목록을 식별한다.
    signal, // 화면을 떠나면 호출한 쪽에서 조회를 취소할 수 있다.
  })

  if (response.status === 401) throw new Error('로그인 후 이전 상담을 확인해 주세요.')
  if (!response.ok) throw new Error('이전 상담 목록을 불러오지 못했어요.')

  // 빈 items도 정상 응답이다. 화면에서 ‘이전 대화가 없어요’를 표시할 때 사용한다.
  const data = (await response.json()) as ConversationListResponse

  return data
}

// 상담방의 상세 조회 함수
interface ConversationDetail extends ConversationSummary {
  messages: {
    selectedProductId?: number | null
    replyErrorCode?: string | null
    jobId?: number | null
    messageId: number
    role: 'USER' | 'ASSISTANT'
    text: string
    createdAt: string
    attachments: { fileName: string }[]
  }[]
  results: {
    matchedClues?: { field: string; value: string }[] | null
    productId?: number | null
    messageId: number
    title: string
    description: string
    sourceName: string
    sourceUrl: string
  }[]
}

interface AcceptedMessageResponse {
  jobId: number
  message: {
    messageId: number
    role: 'USER'
    text: string
    createdAt: string
  }
}

// 상담방의 상세 내용을 조회
export async function fetchConversationDetail(
  id: string,
  signal: AbortSignal,
): Promise<ConversationDetail> {
  const response = await fetch(`/api/v1/ai/conversations/${encodeURIComponent(id)}`, {
    credentials: 'include',
    signal,
  })

  // 서버가 로그인 세션으로 내 상담방 접근 권한을 확인한다.
  if (response.status === 401) throw new Error('로그인 후 상담을 확인해 주세요.')
  if (response.status === 403) throw new Error('이 상담에 접근할 권한이 없어요.')

  // 백엔드는 다른 소비자의 방과 존재하지 않는 방 모두에 404를 반환한다.
  if (response.status === 404) throw new Error('상담이 없거나 접근할 수 없어요.')
  if (!response.ok) throw new Error('상담 내용을 불러오지 못했어요.')

  return (await response.json()) as ConversationDetail
}

// 파일 등록 → 서명된 URL로 원본 전송 → 검증 완료 순서가 끝난 파일만 상담에 첨부한다.
export async function uploadConsultationPhoto(file: File, mimeType: string, signal: AbortSignal): Promise<number> {
  const token = await fetchCsrfToken(signal)
  const options = { credentials: 'include', signal } as const
  const headers = { 'X-XSRF-TOKEN': token }
  const ticket = await fetch('/api/v1/files/upload-requests', {
    ...options, method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ purpose: 'AI_CONSULTATION_PHOTO', mimeType, sizeBytes: file.size }),
  })
  if (!ticket.ok) throw new Error('사진 업로드를 시작하지 못했어요.')
  const { fileId, uploadUrl } = await ticket.json()
  if (!Number.isSafeInteger(fileId) || fileId <= 0 || typeof uploadUrl !== 'string') {
    throw new Error('사진 업로드 정보를 확인할 수 없어요.')
  }
  const url = new URL(uploadUrl, window.location.origin)
  if (url.origin !== window.location.origin || url.pathname !== `/api/v1/files/${fileId}/content`) {
    throw new Error('사진 업로드 주소를 확인할 수 없어요.')
  }
  const uploaded = await fetch(url, {
    ...options, method: 'PUT', headers: { ...headers, 'Content-Type': mimeType }, body: file,
  })
  if (!uploaded.ok) throw new Error('사진을 업로드하지 못했어요. 파일을 확인해 주세요.')
  const completed = await fetch(`/api/v1/files/${fileId}/complete`, {
    ...options, method: 'POST', headers,
  })
  if (!completed.ok) throw new Error('사진 업로드 완료를 확인하지 못했어요.')
  const result = await completed.json()
  if (result.fileId !== fileId || result.status !== 'VERIFIED') {
    throw new Error('사진 검증이 완료되지 않았어요.')
  }
  return fileId
}

type ConsultationRequest =
  | { mode: 'SYMPTOM' }
  | { mode: 'PHOTO'; fileId?: number; selectedProductId?: number }
  // 두 ID를 생략하면 서버가 같은 방의 마지막 병용 판정을 사용한다.
  | { mode: 'INTERACTION'; productIds?: [number, number] }

export async function sendConsultationMessage(
  conversationId: string,
  request: ConsultationRequest,
  text: string,
  clientMessageId: string, // 클라이언트에서 생성한 메시지 ID
  signal: AbortSignal, // 요청 취소를 위한 AbortSignal
): Promise<AcceptedMessageResponse> {
  const token = await fetchCsrfToken(signal)

  // 첫 질문과 후속 질문 모두 현재 상담방 ID로 전송한다.
  const response = await fetch(
    `/api/v1/ai/conversations/${encodeURIComponent(conversationId)}/messages`,
    {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-XSRF-TOKEN': token,
      },
      body: JSON.stringify({
        ...request,
        text,
        clientMessageId,
      }),
      signal,
    },
  )

  if (response.status === 401) throw new Error('로그인 후 질문을 보내 주세요.')
  if (response.status === 403) throw new Error('질문을 보낼 권한이 없어요.')
  if (response.status === 404) throw new Error('상담이 없거나 접근할 수 없어요.')
  if (!response.ok) throw new Error('질문을 보내지 못했어요.')

  return (await response.json()) as AcceptedMessageResponse
}
