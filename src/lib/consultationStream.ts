// SSE 1개는 상담방 전체를 구독한다. 이벤트의 jobId는 그 방 안에서만 고유하다.
export interface ReplyCard {
  type?: string | null
  productId?: number | null
  pillImageUrl?: string | null
  matchedClues?: { field: string; value: string }[] | null
  title: string
  description: string
  sourceName?: string | null
  sourceUrl?: string | null
}

export interface InteractionReview {
  sharedIngredients: string[]
  drugs: {
    productId: number
    name: string
    ingredients: string[]
    notices: string[]
    sourceUrl?: string | null
  }[]
}

export interface InteractionCard extends ReplyCard {
  review?: InteractionReview | null
  type: 'INTERACTION'
  productIds: [number, number]
  result: 'RULE_MATCHED' | 'NO_RULE_FOUND' | 'UNDETERMINED'
  reason: string
  sources: { name: string; url: string }[]
  dataAsOf?: string | null
}

// 실시간 결과와 저장 이력에 같은 검사를 적용해 잘못된 조합을 후속 질문에 사용하지 않는다.
export function isInteractionCard(card: ReplyCard): card is InteractionCard {
  const { type, productIds, result, reason, sources, dataAsOf } = card as Partial<InteractionCard>
  return type === 'INTERACTION' &&
    Array.isArray(productIds) && productIds.length === 2 && productIds[0] !== productIds[1] &&
    productIds.every(id => Number.isSafeInteger(id) && id > 0) &&
    (result === 'RULE_MATCHED' || result === 'NO_RULE_FOUND' || result === 'UNDETERMINED') &&
    typeof reason === 'string' && !!reason.trim() &&
    Array.isArray(sources) && sources.every(source =>
      source && typeof source.name === 'string' && typeof source.url === 'string') &&
    (dataAsOf == null || typeof dataAsOf === 'string')
}

export interface StreamingReply {
  jobId: number
  questionId?: number
  text: string
  cards: ReplyCard[]
  status: 'streaming' | 'done' | 'error'
  error?: string
}

export function newReply(jobId: number): StreamingReply {
  return { jobId, text: '', cards: [], status: 'streaming' }
}

export function isCard(value: unknown): value is ReplyCard {
  if (!value || typeof value !== 'object') return false
  return (
    (!('type' in value) || value.type !== 'INTERACTION' || isInteractionCard(value as ReplyCard)) &&
    'title' in value &&
    typeof value.title === 'string' &&
    (!('productId' in value) || value.productId === null || typeof value.productId === 'number') &&
    (!('matchedClues' in value) || value.matchedClues == null ||
      (Array.isArray(value.matchedClues) && value.matchedClues.every(clue =>
        clue && typeof clue.field === 'string' && typeof clue.value === 'string'))) &&
    'description' in value &&
    typeof value.description === 'string' &&
    (!('sourceName' in value) ||
      value.sourceName === null ||
      typeof value.sourceName === 'string') &&
    (!('sourceUrl' in value) || value.sourceUrl === null || typeof value.sourceUrl === 'string')
  )
}

export function receiveReplyEvent(jobs: Map<number, StreamingReply>, event: MessageEvent<string>) {
  let data
  try {
    data = JSON.parse(event.data)
  } catch {
    return
  }
  if (!Number.isSafeInteger(data?.jobId) || data.jobId <= 0) return
  const reply = jobs.get(data.jobId) ?? newReply(data.jobId)
  if (reply.status !== 'streaming') return

  switch (event.type) {
    case 'delta':
      if (typeof data.text !== 'string') return
      reply.text += data.text
      break
    case 'result':
      if (!Array.isArray(data.cards)) return
      reply.cards = data.cards.filter(isCard)
      break
    case 'done':
      reply.status = 'done'
      break
    case 'error':
      reply.status = 'error'
      reply.error = typeof data.message === 'string' ? data.message : '답변 생성에 실패했어요.'
      break
    default:
      return
  }
  // POST 응답보다 먼저 도착한 조각도 보관한다. 질문 ID는 202 응답에서 연결한다.
  jobs.set(reply.jobId, reply)
}
