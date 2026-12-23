<script setup lang="ts">
import { computed, nextTick, ref, watch, onMounted, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  createConversation,
  fetchConversationDetail,
  type ConversationSummary,
  sendConsultationMessage,
  uploadConsultationPhoto,
} from '../lib/conversations'
import {
  newReply,
  receiveReplyEvent,
  isCard,
  isInteractionCard,
  type StreamingReply,
  type ReplyCard,
} from '../lib/consultationStream'
import { formatConsultationText } from '../lib/consultationText'
import InteractionResultCard from '../components/InteractionResultCard.vue'
import InteractionDrugPicker, { type DrugPair } from '../components/InteractionDrugPicker.vue'
import { conversations, type ConsultationMessage, type ConsultationType } from '../data/mockData'
import ConversationList from '../components/ConversationList.vue'

const route = useRoute()
const router = useRouter()
const greeting = (type: ConsultationType): ConsultationMessage => ({
  from: 'ai',
  text:
    type === 'interaction'
      ? '함께 복용하려는 두 약을 검색하고 제조사와 함량을 확인해 선택해 주세요.'
      : type === 'photo'
        ? '약 사진을 올려주세요. 낱알, 포장 또는 처방전 사진을 사용할 수 있어요.'
        : '안녕하세요. 어떤 증상이 가장 불편한가요? 증상이 시작된 시점도 함께 알려주세요.',
})
const interactionPair = ref<DrugPair>([null, null])
type Drug = NonNullable<DrugPair[number]>
const drugs = ref(new Map<number, Drug>())
const drugNames = computed(() => new Map([...drugs.value].map(([id, drug]) => [id, drug.name])))
const submittedPairs = ref(new Map<number, DrugPair>())
const restoreNotice = ref('')
watch(interactionPair, pair => {
  // 선택을 바꿔도 이전 판정에는 당시 품목명이 남도록 ID별로 보관한다.
  for (const drug of pair) {
    if (drug) drugs.value.set(drug.productId, drug)
  }
  restoreNotice.value = ''
})
// 첫 번째·두 번째 약을 묻는 후속 질문을 위해 화면 선택 순서를 유지한다.
const pairIds = computed<[number, number] | undefined>(() => {
  const [a, b] = interactionPair.value
  if (!a || !b || a.productId === b.productId) return
  const ids = [a.productId, b.productId]
  if (!ids.every(id => Number.isSafeInteger(id) && id > 0)) return
  return [a.productId, b.productId]
})
let acceptedInteraction: { pair: string; jobId: number } | undefined
let interactionSubmission: { pair: string; text: string; followUp: boolean; clientMessageId: string } | undefined
const conversationMode = ref<ConsultationType>('symptom')
const currentId = ref('')
type ChatMessage = ConsultationMessage & {
  hasPhoto?: boolean
  productLabel?: string
  selectedProductId?: number | null
  replyErrorCode?: string | null
  messageId?: number
  jobId?: number
  cards?: ReplyCard[]
  status?: StreamingReply['status']
  error?: string
}

const messages = ref<ChatMessage[]>([])
const jobs = ref(new Map<number, StreamingReply>())

const displayedMessages = computed(() => {
  const rows: ChatMessage[] = []
  const questions = new Set<number>()
  const savedReplies = new Map<number, ChatMessage>()
  const acceptedJobs = new Map<number, number>()
  for (const job of jobs.value.values()) {
    if (job.questionId !== undefined) acceptedJobs.set(job.questionId, job.jobId)
  }
  for (const message of messages.value) {
    if (message.from === 'user' && message.messageId !== undefined) {
      questions.add(message.jobId ?? acceptedJobs.get(message.messageId) ?? message.messageId)
    } else if (message.from === 'ai' && message.jobId !== undefined) {
      savedReplies.set(message.jobId, message)
    }
  }
  // 같은 방의 작업은 접수 순서와 다르게 끝날 수 있다. 연결 키가 없는 과거 답변은 저장 순서를 유지한다.
  for (const message of messages.value) {
    if (message.from === 'ai' && message.jobId !== undefined && questions.has(message.jobId))
      continue
    rows.push(message)
    if (message.from !== 'user' || message.messageId === undefined) continue
    const jobId = message.jobId ?? acceptedJobs.get(message.messageId) ?? message.messageId
    const job = jobs.value.get(jobId)
    const saved = savedReplies.get(jobId)
    if (saved) {
      rows.push({ ...saved, hasPhoto: message.hasPhoto, status: 'done', cards: saved.cards?.length ? saved.cards : job?.cards })
    } else if (message.replyErrorCode === 'AI_JOB_FAILED') {
      // 스트림이 끊긴 동안 실패한 작업도 저장된 질문 상태로 복원한다.
      rows.push({
        from: 'ai',
        jobId,
        text: '',
        status: 'error',
        hasPhoto: message.hasPhoto,
        error: '요청을 처리하지 못했습니다.',
      })
    } else if (job) {
      rows.push({ from: 'ai', ...job, hasPhoto: message.hasPhoto })
    }
  }
  // 각 질문 직전의 사진 후보로만 이름을 복원한다. 이후 직접 입력한 질문은 그대로 둔다.
  let candidates: ReplyCard[] = []
  return rows.map(row => {
    if (row.hasPhoto) candidates = row.from === 'ai' ? row.cards ?? [] : []
    if (row.from !== 'user' || !row.selectedProductId || row.text !== '이 약의 기본 정보를 알려주세요.') return row
    const product = candidates.find(card => card.productId === row.selectedProductId)
    return product ? { ...row, productLabel: product.title } : row
  })
})
function historyDrug(productId: number): Drug {
  return drugs.value.get(productId) ?? {
    productId, name: '품목 #' + productId, manufacturer: null, dosageForm: null, strength: null,
  }
}

// 같은 조합의 후속 질문은 첫 질문 위의 카드를 공유한다.
const interactionGroups = computed(() => {
  const groups = new Map<number, DrugPair>()
  let activeIndex = -1
  let previous = ''
  if (mode.value === 'interaction') {
    const rows = displayedMessages.value
    for (const [index, question] of rows.entries()) {
      if (question.from !== 'user' || question.messageId === undefined) continue
      const reply = rows[index + 1]
      const card = reply?.from === 'ai' && reply.jobId === (question.jobId ?? question.messageId)
        ? reply.cards?.find(isInteractionCard) : undefined
      let pair = submittedPairs.value.get(question.messageId)
      if (!pair && card) {
        const [a, b] = card.productIds
        pair = [historyDrug(a), historyDrug(b)]
      }
      const [first, second] = pair ?? []
      if (!pair || !first || !second) {
        previous = ''
        activeIndex = -1
        continue
      }
      const key = [first.productId, second.productId].join(',')
      if (key === previous) continue
      groups.set(index, pair)
      activeIndex = key === pairIds.value?.join(',') ? index : -1
      previous = key
    }
  }
  return { groups, activeIndex }
})

// 다른 탭의 판정도 이력에 병합되므로 답변 완료 순서가 아닌 최신 질문의 작업을 기준으로 삼는다.
function latestInteractionPair() {
  const question = [...messages.value].reverse().find(row => row.from === 'user')
  const jobId = question?.jobId ?? question?.messageId
  if (!jobId || question?.replyErrorCode) return
  const reply = displayedMessages.value.find(row => row.from === 'ai' && row.jobId === jobId)
  if (reply?.status !== 'done') return
  const card = reply.cards?.find(isInteractionCard)
  if (card) return card.productIds.join(',')
  // 카드가 없는 답변은 이 탭에서 접수한 동일 작업의 조합만 신뢰한다.
  return acceptedInteraction?.jobId === jobId ? acceptedInteraction.pair : undefined
}

const answering = computed(() => displayedMessages.value.some((row) => row.status === 'streaming'))
const input = ref(typeof route.query.q === 'string' ? route.query.q : '')
const selectedPhoto = ref<File | null>(null)
const mode = computed(() => selectedPhoto.value ? 'photo' : conversationMode.value)
const needsPair = computed(() => mode.value === 'interaction' && !pairIds.value)
const showInteractionCheck = computed(() =>
  mode.value === 'interaction' && pairIds.value && pairIds.value.join(',') !== latestInteractionPair(),
)
const photoPicker = ref<HTMLInputElement | null>(null)
const photoError = ref('')
const photoPreviewUrl = ref('')
const photoTypes: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
}

// 완료된 업로드와 전송 키를 보관해 접수 응답이 끊겨도 같은 사진을 중복 접수하지 않는다.
function officialPhoto(card: ReplyCard) {
  const url = card.pillImageUrl
  if (typeof url === 'string' && /^https:\/\/nedrug\.mfds\.go\.kr\/pbp\/cmn\/itemImageDownload\/[a-zA-Z0-9_-]{1,160}$/.test(url)) return url
}

const clueLabels: Record<string, string> = {
  DIFFERENCE: '다시 확인할 점',
  OCR_VARIANT: '각인 판독 차이', SIMILAR: '일치 수준', PILL: '낱알', MANUFACTURER: '제조사',
  IMPRINT: '각인', SHAPE: '모양', COLOR: '색상', LINE: '분할선', PRODUCT_NAME: '품목명', STRENGTH: '함량',
}
// 현재 방의 마지막 사진만 보관해 분석 실패 시 검증된 파일로 새 작업을 접수한다.
const lastPhoto = ref<{ file: File; fileId: number; jobId: number; text: string }>()
let uploadedPhotoId: number | undefined
let photoSubmission: { selectedProductId?: number; text: string; clientMessageId: string } | undefined
const selectedMime = computed(() => {
  const file = selectedPhoto.value
  return file?.type || photoTypes[file?.name.split('.').pop()?.toLowerCase() ?? ''] || ''
})
// 방 생성이나 업로드 완료만으로는 첫 사진을 보낸 것이 아니다. 접수된 사용자 메시지만 확인한다.
const hasAcceptedPhoto = computed(() => messages.value.some(row => row.from === 'user' && row.hasPhoto))
// 응답 순서와 관계없이 마지막으로 접수된 사진에 연결된 카드만 선택할 수 있다.
const recentMessages = computed(() => messages.value.slice().reverse())
const latestPhotoJob = computed(() => {
  const photo = recentMessages.value.find(row => row.from === 'user' && row.hasPhoto)
  return photo?.jobId ?? photo?.messageId
})
const selectedProduct = computed(() => {
  const last = recentMessages.value.find(row => row.from === 'user' && (row.hasPhoto || row.selectedProductId))
  if (!last?.selectedProductId || !latestPhotoJob.value) return
  return displayedMessages.value.find(row => row.from === 'ai' && row.jobId === latestPhotoJob.value)
    ?.cards?.find(card => card.productId === last.selectedProductId)
})
const canSendPhotoMessage = computed(() =>
  Boolean(selectedPhoto.value || (hasAcceptedPhoto.value && input.value.trim())),
)

// 전송된 사진은 현재 방의 메시지 ID에만 연결하며, 입력창 미리보기와 수명을 분리한다.
const sentPhotos = ref(new Map<number, string>())
function clearSentPhotos() {
  for (const url of sentPhotos.value.values()) URL.revokeObjectURL(url)
  sentPhotos.value.clear()
}
onUnmounted(clearSentPhotos)

function waitingText(photo?: boolean) {
  return photo ? '사진 분석 중…' : '답변 작성 중…'
}

// 미리보기 URL은 현재 사진에서만 사용하고 교체·삭제·화면 이탈 시 해제한다.
watch(selectedPhoto, (file, _, onCleanup) => {
  const url = file ? URL.createObjectURL(file) : ''
  photoPreviewUrl.value = url
  if (url) onCleanup(() => URL.revokeObjectURL(url))
})

const currentRoom = ref<ConversationSummary>()
const renamedTitles = new Map<number, string>()
function onRenamed(id: number, title: string) {
  renamedTitles.set(id, title)
  if (currentRoom.value?.conversationId === id) currentRoom.value = { ...currentRoom.value, title }
}
// 새 방을 만들었을 때만 목록을 다시 조회한다. 기존 방 사이의 이동은 목록을 유지한다.
const lastCreatedRoomId = ref('')
const messageList = ref<HTMLElement | null>(null)
const messageContent = ref<HTMLElement | null>(null)
function scrollToLatest() {
  const list = messageList.value
  if (list) list.scrollTop = list.scrollHeight
}
// 목록만 이동한다. 웹폰트 로딩이나 줄바꿈으로 렌더링 뒤 높이가 달라져도 끝을 맞춘다.
watch(displayedMessages, scrollToLatest, { flush: 'post' })
let contentObserver: ResizeObserver | undefined
onMounted(() => {
  if (typeof ResizeObserver === 'undefined' || !messageContent.value) return
  contentObserver = new ResizeObserver(scrollToLatest)
  contentObserver.observe(messageContent.value)
})
onUnmounted(() => contentObserver?.disconnect())
const title = computed(() =>
  mode.value === 'interaction'
    ? '의약품 병용 확인'
    : mode.value === 'photo'
      ? '사진으로 약 식별'
      : '증상 상담',
)

const creating = ref(false)
const createError = ref('')
const detailLoading = ref(false)
const detailError = ref('')
const hasSelectedType = ref(false)
const roomUnavailable = computed(() => detailLoading.value || Boolean(detailError.value))
const selectedServerId = computed(() => {
  const id = route.query.conversationId
  return typeof id === 'string' && /^\d+$/.test(id) ? id : undefined
})
let pendingCreation: AbortController | undefined

type ConversationDetail = Awaited<ReturnType<typeof fetchConversationDetail>>

function displayHistory(detail: ConversationDetail) {
  currentRoom.value = {
    conversationId: detail.conversationId,
    title: renamedTitles.get(detail.conversationId) ?? detail.title,
    mode: detail.mode,
    updatedAt: detail.updatedAt,
  }
  // 상세 조회를 시작한 뒤 202가 도착할 수 있다. 저장 이력은 추가 전용이므로
  // 먼저 표시한 서버 메시지도 ID로 병합하고 현재 방의 저장 순서를 유지한다.
  const saved = new Map<number, ChatMessage>()
  for (const row of messages.value) {
    if (row.messageId !== undefined) saved.set(row.messageId, row)
  }
  for (const message of detail.messages) {
    saved.set(message.messageId, {
      messageId: message.messageId,
      hasPhoto: Boolean(message.attachments?.length || saved.get(message.messageId)?.hasPhoto),
      selectedProductId: message.selectedProductId,
      replyErrorCode: message.replyErrorCode,
      jobId: message.jobId ?? undefined,
      from: message.role === 'USER' ? 'user' : 'ai',
      text: message.text,
      cards: detail.results.filter((card) => card.messageId === message.messageId && isCard(card)),
    })
  }
  messages.value = [...saved.entries()].sort(([a], [b]) => a - b).map(([, row]) => row)
}

// 마지막 질문에 연결된 판정만 복원한다. 실패하거나 대기 중인 질문을 이전 조합으로 대체하지 않는다.
async function restoreInteraction(signal: AbortSignal) {
  const question = [...messages.value].reverse().find(row => row.from === 'user')
  const jobId = question?.jobId ?? question?.messageId
  if (!jobId || question?.replyErrorCode) return
  const reply = messages.value.find(row => row.from === 'ai' && row.jobId === jobId)
  const card = reply?.cards?.find(isInteractionCard)
  if (!card) return

  // 저장 카드에는 ID만 있어 두 품목의 이름과 함량은 상세 API에서 확인한다.
  const ids = card.productIds
  const originalPair = interactionPair.value
  const loadDrug = async (id: number): Promise<Drug> => {
    const response = await fetch('/api/v1/drugs/' + id, { credentials: 'include', signal })
    if (!response.ok) throw new Error()
    const { data } = await response.json()
    if (data?.productId !== id || typeof data.name !== 'string' || !data.name.trim()) throw new Error()
    return {
      productId: id, name: data.name, manufacturer: data.manufacturer,
      dosageForm: data.dosageForm, strength: data.strength,
    }
  }
  // 이전 조합의 중복 품목은 한 번만 조회하고 최신 조합 복원을 기다리게 하지 않는다.
  const previousIds = new Set(messages.value.flatMap(row =>
    row.cards?.filter(isInteractionCard).flatMap(result => result.productIds) ?? [],
  ))
  for (const id of ids) previousIds.delete(id)
  for (const id of previousIds) {
    void loadDrug(id).then(drug => {
      if (!signal.aborted) drugs.value.set(id, drug)
    }).catch(() => {
      // 지난 품목을 찾지 못해도 저장된 DUR 판정과 출처는 유지한다.
    })
  }
  try {
    const [first, second] = await Promise.all(ids.map(loadDrug))
    if (!signal.aborted) {
      for (const drug of [first, second]) if (drug) drugs.value.set(drug.productId, drug)
    }
    if (signal.aborted || interactionPair.value !== originalPair || !first || !second) return
    interactionPair.value = [first, second]
  } catch {
    if (!signal.aborted && interactionPair.value === originalPair) {
      restoreNotice.value = '품목 정보를 불러오지 못했어요. 두 약을 다시 선택해 주세요.'
    }
  }
}

const replyNotice = ref('')
let refreshCurrentRoom: ((background?: boolean) => Promise<void>) | undefined

// SSE 완료 이벤트가 누락돼도, 답변 대기 중에만 저장 이력을 확인해 입력창을 다시 연다.
watch([answering, currentId], ([waiting, id], _, onCleanup) => {
  if (!waiting || !id) return
  let active = true
  async function checkHistory() {
    await refreshCurrentRoom?.(true)
    if (active && answering.value && currentId.value === id) {
      timer = window.setTimeout(checkHistory, 5000)
    }
  }
  let timer = window.setTimeout(checkHistory, 5000)
  onCleanup(() => {
    active = false
    window.clearTimeout(timer)
  })
})

watch(currentId, (id, _, onCleanup) => {
  replyNotice.value = ''
  if (!id || id.startsWith('demo-')) return

  const stream = new EventSource(`/api/v1/ai/conversations/${encodeURIComponent(id)}/events`, {
    withCredentials: true,
  })
  let disconnected = false
  let active = true
  let pendingRefresh: AbortController | undefined

  async function refresh(background = false) {
    if (!active || currentId.value !== id) return
    if (background && pendingRefresh) return
    pendingRefresh?.abort()
    const controller = new AbortController()
    pendingRefresh = controller

    // 백그라운드 조회가 멈춰도 다음 복원 주기로 넘어갈 수 있게 한다.
    const timeoutId = background ? window.setTimeout(() => controller.abort(), 10_000) : undefined
    try {
      const detail = await fetchConversationDetail(id, controller.signal)
      if (controller.signal.aborted || currentId.value !== id) return
      displayHistory(detail)
      if (!disconnected) replyNotice.value = ''
    } catch {
      if (!controller.signal.aborted && currentId.value === id) {
        replyNotice.value = '대화를 갱신하지 못했어요.'
      }
    } finally {
      if (timeoutId !== undefined) window.clearTimeout(timeoutId)
      if (pendingRefresh === controller) pendingRefresh = undefined
    }
  }

  // 연결 전이나 재연결 도중에 완료된 답변도 최신 이력에서 복원한다.
  refreshCurrentRoom = refresh
  stream.addEventListener('title', () => void refresh())
  stream.addEventListener('open', () => {
    disconnected = false
    void refresh()
  })
  function onReply(event: Event) {
    if (!active || currentId.value !== id) return
    if (event instanceof MessageEvent) receiveReplyEvent(jobs.value, event)
    if (event.type === 'done') void refresh()
  }
  for (const name of ['delta', 'result', 'done']) stream.addEventListener(name, onReply)
  stream.addEventListener('error', (event) => {
    if (!active || currentId.value !== id) return
    if (event instanceof MessageEvent) onReply(event)
    else {
      // 네트워크 오류에는 jobId가 없다. EventSource의 재연결을 유지하면서
      // 끊긴 사이 이미 저장된 답변을 즉시 조회하고 open에서 다시 동기화한다.
      disconnected = true
      replyNotice.value = '실시간 연결이 끊겼어요.'
      void refresh()
    }
  })
  onCleanup(() => {
    active = false
    jobs.value.clear()
    stream.close()
    pendingRefresh?.abort()
    refreshCurrentRoom = undefined
  })
})

onUnmounted(() => pendingCreation?.abort()) // 화면을 벗어나면 방 생성 도중이라도 취소한다.

// URL 진입·새로고침·뒤로 가기에서는 화면 상태만 복원한다.
watch(
  () => route.fullPath,
  async (_, __, onCleanup) => {
    const id = route.query.conversationId

    // 방금 생성한 방의 ID를 주소에 반영한 경우에는 진행 중인 전송을 유지한다.
    if (route.name === 'consult' && typeof id === 'string' && id === currentId.value) return

    // 다른 방이나 새 상담 화면으로 이동하면 이전 요청을 정리한다.
    pendingCreation?.abort()
    pendingCreation = undefined
    creating.value = false
    createError.value = ''
    detailLoading.value = false
    detailError.value = ''

    onPhoto(null)
    clearSentPhotos()
    lastPhoto.value = undefined
    // 다른 상담에 이전에 선택한 두 품목이 따라가지 않도록 한다.
    drugs.value.clear()
    submittedPairs.value.clear()
    interactionPair.value = [null, null]
    interactionSubmission = undefined
    acceptedInteraction = undefined

    // 서버 방만 상세 API로 조회한다. demo-로 시작하는 방은 기존 예시 로직이 처리한다.
    if (typeof id === 'string' && !id.startsWith('demo-')) {
      const controller = new AbortController()
      onCleanup(() => controller.abort())

      // 이전 방의 메시지나 입력이 다음 방에 잠깐 보이지 않게 한다.
      currentId.value = ''
      conversationMode.value = 'symptom'
      hasSelectedType.value = true
      messages.value = []
      input.value = ''
      detailLoading.value = true

      try {
        const detail = await fetchConversationDetail(id, controller.signal)
        if (controller.signal.aborted) return

        currentId.value = String(detail.conversationId)

        displayHistory(detail)
        // 증상 상담에서 사진을 보낸 방도 상세에서 돌아오면 사진 후속 질문을 이어간다.
        conversationMode.value = detail.mode === 'INTERACTION' ? 'interaction'
          : detail.mode === 'PHOTO' || hasAcceptedPhoto.value ? 'photo' : 'symptom'
        if (detail.mode === 'INTERACTION') void restoreInteraction(controller.signal)
      } catch (error) {
        if (!controller.signal.aborted) {
          detailError.value =
            error instanceof Error && !(error instanceof TypeError)
              ? error.message
              : '상담 내용을 불러오지 못했어요.'
        }
      } finally {
        // A방 조회 중 B방을 열었을 때 A방의 완료 처리가 B방 상태를 바꾸지 않게 한다.
        if (!controller.signal.aborted) detailLoading.value = false
      }

      return
    }

    currentRoom.value = undefined
    const existing = conversations.find((item) => item.id === id)
    const requestedMode = route.query.mode
    conversationMode.value =
      existing?.type ??
      (requestedMode === 'photo' || requestedMode === 'interaction' ? requestedMode : 'symptom')

    currentId.value = typeof id === 'string' ? id : ''
    // 상담 유형 선택은 새 상담의 초안을 여는 동작이다. 방 생성 API 호출은 send()에서 한다.
    hasSelectedType.value =
      !!currentId.value ||
      requestedMode === 'symptom' ||
      requestedMode === 'photo' ||
      requestedMode === 'interaction'

    messages.value = existing?.messages ?? (hasSelectedType.value ? [greeting(mode.value)] : [])
    input.value = typeof route.query.q === 'string' ? route.query.q : ''
  },
  { immediate: true },
)

// 상담 유형 선택은 새 상담의 초안을 여는 동작이다.
async function selectMode(type: ConsultationType) {
  if (creating.value) return

  // 유형 선택은 새 상담의 초안을 여는 동작이다. 여기서는 API를 호출하지 않는다.
  const q = input.value.trim() || undefined
  await router.replace({ name: 'consult', query: { mode: type, q } })
}

function onPhoto(file: File | null) {
  photoError.value = ''
  if (file) {
    const extension = /\.(jpg|jpeg|png|webp)$/i.exec(file.name)?.[1]?.toLowerCase()
    // MIME이 비어 있는 파일은 확장자로 검사하고, MIME이 있으면 둘이 일치해야 한다.
    if (!extension || (file.type && file.type !== photoTypes[extension])) {
      photoError.value = 'JPG, JPEG, PNG, WebP 형식의 사진을 선택해 주세요.'
    } else if (file.size > 10 * 1024 * 1024) {
      photoError.value = '10MB 이하의 사진을 선택해 주세요.'
    }
  }
  // 교체에 실패하면 파일명과 미리보기 모두 기존 사진을 유지한다.
  if (photoError.value) return
  uploadedPhotoId = undefined
  photoSubmission = undefined
  selectedPhoto.value = file
}
function choosePhoto(event: Event) {
  const picker = event.target as HTMLInputElement
  const file = picker.files?.[0]
  // 같은 파일을 다시 선택해도 change 이벤트가 발생하도록 초기화한다.
  picker.value = ''
  if (file) onPhoto(file)
}
const openPhotoPicker = async () => {
  if (!selectedServerId.value && mode.value !== 'photo') await selectMode('photo')
  await nextTick()
  photoPicker.value?.click()
}

function checkInteraction() {
  if (!input.value.trim()) input.value = '이 두 약을 함께 복용해도 될까요?'
  void send()
}

const send = async (chosenProductId?: number) => {
  if (needsPair.value || roomUnavailable.value || creating.value || answering.value || !hasSelectedType.value) return

  const text = chosenProductId ? '' : input.value.trim()
  const photo = selectedPhoto.value
  const isPhotoMode = mode.value === 'photo'
  if (chosenProductId && (!isPhotoMode || photo || !hasAcceptedPhoto.value)) return
  if (isPhotoMode && !chosenProductId && !canSendPhotoMessage.value) return
  if (mode.value !== 'photo' && !text) return

  // 입력 검증을 통과한 첫 전송에서만 서버 방을 만든다.
  // 두 번째 전송부터는 이미 받은 currentId를 사용한다.
  const ids = mode.value === 'interaction' ? pairIds.value : undefined
  const requestMode = ids ? 'INTERACTION' : isPhotoMode ? 'PHOTO' : 'SYMPTOM'
  const controller = new AbortController()
  pendingCreation = controller
  creating.value = true // 메시지 접수가 끝날 때까지 중복 전송을 막는다.
  createError.value = ''

  try {
    // 첫 전송에서만 방을 생성하며, 생성 실패 시 입력창은 그대로 유지한다.
    if (!currentId.value || currentId.value.startsWith('demo-')) {
      const id = await createConversation(requestMode, controller.signal)
      if (controller.signal.aborted) return
      if (currentId.value.startsWith('demo-')) messages.value = []
      currentId.value = id
      lastCreatedRoomId.value = id
    }

    // 재시도할 때도 주소가 아직 이전 화면이면 같은 방으로 다시 이동한다.
    const id = currentId.value
    if (route.query.conversationId !== id) {
      await router.replace({ name: 'consult', query: { conversationId: id } })
      if (controller.signal.aborted) return

      // 실제로 해당 방에 도착한 뒤에만 아래의 sendConsultationMessage()를 실행한다.
      if (route.name !== 'consult' || route.query.conversationId !== id) {
        throw new Error('상담방을 열지 못했어요. 다시 시도해 주세요.')
      }
    }

    // 메시지 접수만 실패했다면 검증된 파일 ID와 동일한 전송 키로 다시 시도한다.
    if (photo && uploadedPhotoId === undefined) {
      const fileId = await uploadConsultationPhoto(photo, selectedMime.value, controller.signal)
      if (controller.signal.aborted) return
      uploadedPhotoId = fileId
    }
    // 품목 선택은 빈 본문으로, 이후 질문은 같은 품목 ID와 사용자가 작성한 본문으로 보낸다.
    const selectedProductId = isPhotoMode && !photo
      ? chosenProductId ?? selectedProduct.value?.productId ?? undefined
      : undefined
    if (isPhotoMode && (photoSubmission?.text !== text || photoSubmission?.selectedProductId !== selectedProductId)) {
      photoSubmission = { text, selectedProductId, clientMessageId: crypto.randomUUID() }
    }
    // 완료된 동일 조합만 후속 질문으로 보낸다. 판정 실패나 품목 변경 시 두 ID를 다시 보낸다.
    const pair = ids?.join(',')
    const followUp = !!pair && pair === latestInteractionPair()
    if (pair) {
      // 이력 갱신으로 ID 포함 여부가 달라지면 재시도 요청의 본문도 달라진다.
      if (interactionSubmission?.pair !== pair || interactionSubmission.text !== text ||
          interactionSubmission.followUp !== followUp) {
        interactionSubmission = { pair, text, followUp, clientMessageId: crypto.randomUUID() }
      }
    }
    // 기존 DUR 요청은 작은 ID부터 전송하고 화면 순서가 다를 때만 첫 품목을 명시한다.
    const reversed = ids && !followUp && ids[0] > ids[1]
    const result = await sendConsultationMessage(
      id,
      ids ? {
          mode: 'INTERACTION',
          productIds: followUp ? undefined : reversed ? [ids[1], ids[0]] : ids,
          firstProductId: reversed ? ids[0] : undefined,
        }
        : isPhotoMode ? { mode: 'PHOTO', fileId: uploadedPhotoId, selectedProductId } : { mode: 'SYMPTOM' },
      text,
      interactionSubmission?.clientMessageId ?? photoSubmission?.clientMessageId ?? crypto.randomUUID(),
      controller.signal,
    )
    if (controller.signal.aborted) return

    // 서버가 접수한 질문을 표시한 뒤에만 입력창을 비운다.
    if (pair) {
      submittedPairs.value.set(result.message.messageId, interactionPair.value)
      acceptedInteraction = { pair, jobId: result.jobId }
      interactionSubmission = undefined
    }
    const accepted = result.message
    const existing = messages.value.find(item => item.messageId === accepted.messageId)
    if (!existing) {
      messages.value.push({ messageId: accepted.messageId, from: 'user', jobId: result.jobId, text: accepted.text, hasPhoto: !!photo, selectedProductId })
    } else if (photo) {
      existing.hasPhoto = true
    }
    const reply = jobs.value.get(result.jobId) ?? newReply(result.jobId)
    reply.questionId = accepted.messageId
    jobs.value.set(result.jobId, reply)
    if (!chosenProductId) input.value = ''
    if (photo && uploadedPhotoId !== undefined) {
      if (!sentPhotos.value.has(accepted.messageId)) {
        sentPhotos.value.set(accepted.messageId, URL.createObjectURL(photo))
      }
      conversationMode.value = 'photo'
      lastPhoto.value = { file: photo, fileId: uploadedPhotoId, jobId: result.jobId, text }
    }
    if (isPhotoMode) onPhoto(null)
    void refreshCurrentRoom?.()
  } catch (error) {
    if (!controller.signal.aborted) {
      createError.value =
        error instanceof Error && !(error instanceof TypeError)
          ? error.message
          : '질문을 보내지 못했어요. 연결을 확인해 주세요.'
    }
    // 입력과 이미 생성된 방 ID는 유지한다.
  } finally {
    if (pendingCreation === controller) {
      pendingCreation = undefined
      creating.value = false
    }
  }
}
async function retryPhoto(jobId?: number) {
  const previous = lastPhoto.value
  if (!previous || previous.jobId !== jobId || selectedPhoto.value || input.value.trim()) return
  onPhoto(previous.file)
  uploadedPhotoId = previous.fileId
  input.value = previous.text
  await send()
}
</script>

<template>
  <main class="page consult-page">
    <aside class="consult-sidebar">
      <p class="eyebrow">AI 약 상담</p>
      <h1>상담 유형</h1>
      <button
        :class="{ active: hasSelectedType && mode === 'symptom' }"
        @click="selectMode('symptom')"
      >
        증상 상담</button
      ><button
        :class="{ active: hasSelectedType && mode === 'photo' }"
        @click="selectMode('photo')"
      >
        사진으로 약 찾기</button
      ><button
        :class="{ active: hasSelectedType && mode === 'interaction' }"
        @click="selectMode('interaction')"
      >
        병용 확인
      </button>
      <div class="history">
        <strong>이전 대화</strong>

        <ConversationList :key="lastCreatedRoomId" compact :current-room="currentRoom" @renamed="onRenamed" />

        <RouterLink to="/consult/history">전체 대화 보기</RouterLink>
      </div>
    </aside>
    <section class="chat-panel">
      <nav class="mobile-consult-tools" aria-label="상담 유형">
        <button
          :class="{ active: hasSelectedType && mode === 'symptom' }"
          @click="selectMode('symptom')"
        >
          증상</button
        ><button
          :class="{ active: hasSelectedType && mode === 'photo' }"
          @click="selectMode('photo')"
        >
          사진 식별</button
        ><button
          :class="{ active: hasSelectedType && mode === 'interaction' }"
          @click="selectMode('interaction')"
        >
          병용 확인</button
        ><RouterLink to="/consult/history">이전 대화</RouterLink>
      </nav>
      <header>
        <div>
          <p v-if="hasSelectedType" class="eyebrow">대화가 이어서 저장돼요</p>
          <h2>
            {{ currentRoom?.title || (hasSelectedType ? title : '상담 유형을 선택해 주세요') }}
            <template v-if="selectedServerId && !currentRoom?.title">#{{ selectedServerId }}</template>
          </h2>
          <p v-if="selectedProduct" class="selected-drug" role="status">상담 중인 약 · {{ selectedProduct.title }}</p>
        </div>
        <span v-if="hasSelectedType && !detailError" class="online">AI 상담 중</span>
      </header>
      <div ref="messageList" class="messages" aria-live="polite">
        <div ref="messageContent" class="message-content">
          <p v-if="detailLoading" role="status">상담 내용을 불러오는 중이에요.</p>

          <div v-else-if="detailError" class="detail-error">
            <!-- 서버 응답에 맞는 안내 문구를 표시하고, 바로 아래에 복귀 동작을 둔다. -->
            <p role="alert">{{ detailError }}</p>
            <RouterLink class="btn" :to="{ name: 'consult-history' }">
              <span aria-hidden="true">←</span>
              이전 대화로 돌아가기
            </RouterLink>
          </div>

          <p v-else-if="currentId && messages.length === 0">아직 저장된 메시지가 없어요.</p>
          <p v-if="creating" role="status">{{ mode !== 'symptom' ? '상담 메시지를 전송하고 있어요.' : '상담방을 만들고 있어요.' }}</p>
          <div v-if="replyNotice" role="status">
            {{ replyNotice }}
            <button type="button" @click="refreshCurrentRoom?.()">대화 다시 불러오기</button>
          </div>
          <div v-if="createError" role="alert">
            {{ createError }}
            <!-- 생성에 실패하면 입력창에 남은 질문으로 다시 시도한다. -->
            <button type="button" @click="send(photoSubmission?.text === '' ? photoSubmission.selectedProductId : undefined)">다시 시도</button>
          </div>
          <template
            v-for="(item, index) in displayedMessages"
            :key="item.messageId ?? (item.jobId ? 'job-' + item.jobId : 'demo-' + index)"
          >
            <InteractionDrugPicker
              v-if="index === interactionGroups.activeIndex"
              v-model="interactionPair"
              :inert="creating || answering"
            />
            <InteractionDrugPicker
              v-else-if="interactionGroups.groups.has(index)"
              :model-value="interactionGroups.groups.get(index)!"
              read-only
            />
            <div v-if="item.from === 'ai'" :id="'ai-profile-' + index" class="ai-profile">
              <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden="true">
                <circle cx="16" cy="16" r="16" fill="var(--pending)" />
                <path d="M16 8v4" stroke="currentColor" stroke-width="2" />
                <circle cx="16" cy="8" r="2" fill="var(--accent)" />
                <rect x="6" y="11" width="20" height="14" rx="6" fill="currentColor" />
                <path d="M12 16v2m8-2v2m-6 2q2 2 4 0" fill="none" stroke="white" stroke-width="1.7" stroke-linecap="round" />
              </svg>
              이약이 AI
            </div>
            <article class="message" :class="item.from" :aria-labelledby="item.from === 'ai' ? 'ai-profile-' + index : undefined">
              <p v-if="item.text || (item.from === 'user' && item.hasPhoto)">
                <img
                  v-if="item.from === 'user' && item.messageId && sentPhotos.has(item.messageId)"
                  class="sent-photo"
                  :src="sentPhotos.get(item.messageId)"
                  alt="전송한 약 사진"
                />
                <template v-if="item.productLabel">
                  <strong class="sent-product">{{ item.productLabel }}</strong>
                  기본 정보를 알려주세요.
                </template>
                <template v-else>{{ item.from === 'ai' ? formatConsultationText(item.text) : item.text }}</template>
              </p>
              <small v-if="item.status === 'streaming'" class="waiting" role="status">
                <span class="waiting-label">{{ waitingText(item.hasPhoto) }}</span>
                <span aria-hidden="true"><span
                  v-for="(letter, offset) in waitingText(item.hasPhoto)"
                  :key="offset"
                  class="waiting-letter"
                  :style="{ animationDelay: offset * 90 + 'ms' }"
                >{{ letter }}</span></span>
              </small>
              <small v-if="item.from === 'ai' && item.hasPhoto && item.status === 'done'" role="status">
                {{ item.cards?.length ? '사진 분석 완료' : '사진 분석 완료 · 식별 후보가 없어요.' }}
              </small>
              <small v-if="item.error" role="alert">{{ item.error }}</small>
              <template v-if="item.from === 'ai' && item.hasPhoto && item.jobId === latestPhotoJob">
                <button v-if="item.status === 'error' && lastPhoto?.jobId === item.jobId"
                  type="button" :disabled="creating || answering || !!selectedPhoto || !!input.trim()"
                  @click="retryPhoto(item.jobId)">같은 사진으로 다시 분석</button>
                <button v-else-if="item.status === 'error' || (item.status === 'done' && !item.cards?.length)"
                  type="button" :disabled="creating || answering" @click="openPhotoPicker">사진 다시 첨부</button>
              </template>
              <template v-for="(card, cardIndex) in item.cards" :key="cardIndex">
                <InteractionResultCard v-if="isInteractionCard(card)" :card="card" :names="drugNames" :answer="item.text" />
                <div v-else class="result-card">
                  <strong>{{ card.title }}</strong
                  >
                  <img
                    v-if="officialPhoto(card)"
                    :key="card.pillImageUrl ?? undefined"
                    class="official-pill-photo"
                    :src="officialPhoto(card)"
                    :alt="card.title + ' 식약처 등록 사진'"
                    referrerpolicy="no-referrer"
                    loading="lazy"
                    @error="($event.target as HTMLImageElement).hidden = true"
                  />
                  <dl v-if="card.matchedClues?.length">
                    <div v-for="(clue, clueIndex) in card.matchedClues" :key="clueIndex">
                      <dt>{{ clueLabels[clue.field] ?? clue.field }}</dt><dd>{{ clue.value }}</dd>
                    </div>
                  </dl>
                  <span v-else>{{ formatConsultationText(card.description) }}</span>
                  <a
                    v-if="card.sourceUrl && /^https?:\/\//i.test(card.sourceUrl)"
                    :href="card.sourceUrl"
                    >{{ card.sourceName || '출처 확인' }}</a
                  >
                  <span v-else-if="card.sourceName">{{ card.sourceName }}</span>
                  <button
                    v-if="mode === 'photo' && latestPhotoJob && item.jobId === latestPhotoJob && card.productId && Number.isSafeInteger(card.productId) && card.productId > 0"
                    type="button"
                    class="choose-drug"
                    :aria-pressed="selectedProduct?.productId === card.productId"
                    :disabled="creating || answering || roomUnavailable || !!selectedPhoto || selectedProduct?.productId === card.productId"
                    @click="send(card.productId)"
                  >{{ selectedProduct?.productId === card.productId ? '선택한 약' : '이 약으로 상담하기' }}</button>
                  <RouterLink
                    v-if="card.productId && Number.isSafeInteger(card.productId) && card.productId > 0"
                    :to="{ path: '/drugs/' + card.productId, query: { conversationId: currentId } }"
                    >품목 상세 보기</RouterLink
                  >
                </div>
              </template>
              <div v-if="item.card" class="result-card">
                <strong>{{
                  item.card === 'photo' ? '식별 후보 · 타이레놀정 500mg' : '타이레놀정 500mg'
                }}</strong
                ><span>{{
                  item.card === 'photo'
                    ? '흰색 장방형 정제 · 각인을 반드시 대조하세요.'
                    : '해열·진통에 사용하는 일반의약품'
                }}</span>
                <dl>
                  <div>
                    <dt>복용법</dt>
                    <dd>성인 1회 1~2정, 1일 3~4회</dd>
                  </div>
                  <div>
                    <dt>주의</dt>
                    <dd>다른 아세트아미노펜 제품과 중복 복용하지 마세요.</dd>
                  </div>
                </dl>
              </div>
            </article>
          </template>
          <p v-if="restoreNotice" role="status">{{ restoreNotice }}</p>
          <InteractionDrugPicker v-if="mode === 'interaction' && interactionGroups.activeIndex === -1" v-model="interactionPair" :inert="creating || answering" />
          <button
            v-if="showInteractionCheck"
            class="interaction-check"
            type="button"
            :disabled="creating || answering || roomUnavailable"
            @click="checkInteraction"
          >
            <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 2Q8 5 3 6v5q0 7 9 11 9-4 9-11V6q-5-1-9-4Z" />
              <path d="m8 12 2.5 2.5L16 9" />
            </svg>
            병용 가능 여부 확인하기
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
              <path d="m6 3 5 5-5 5" />
            </svg>
          </button>
        </div>
      </div>
      <form v-if="hasSelectedType" class="chat-input" :class="{ 'interaction-input': mode === 'interaction' }" @submit.prevent="send()">
        <p v-if="!detailError" class="consult-notice">
          <svg width="16" height="16" viewBox="0 0 20 20" aria-hidden="true">
            <circle cx="10" cy="10" r="8" />
            <path d="M10 9v5m0-8v.2" />
          </svg>
          AI 답변은 참고용이며, 정확한 진단과 의약품 복용에 대해서는 의사 또는 약사와 상담해 주세요.
        </p>
        <template v-if="mode !== 'interaction'">
          <input
            id="consult-photo"
            ref="photoPicker"
            type="file"
            hidden
            accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
            :disabled="creating || answering || roomUnavailable"
            @change="choosePhoto"
          />
          <div v-if="selectedPhoto && photoPreviewUrl" class="photo-attachment">
            <span class="photo-name">{{ selectedPhoto.name }}</span>
            <div class="photo-thumbnail">
              <img class="photo-preview" :src="photoPreviewUrl" alt="선택한 약 사진 미리보기" />
              <button
                type="button"
                class="file-remove"
                :aria-label="selectedPhoto.name + ' 삭제'"
                :disabled="creating"
                @click="onPhoto(null)"
              >
                <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
                  <path d="m4 4 8 8M4 12l8-8" />
                </svg>
              </button>
            </div>
          </div>
          <p v-if="photoError" class="photo-error" role="alert">{{ photoError }}</p>
          <button
            type="button"
            class="camera"
            :aria-label="selectedPhoto ? '사진 교체' : '사진 첨부'"
            title="JPG, JPEG, PNG, WebP · 10MB 이하 한 장"
            :disabled="creating || answering || roomUnavailable"
            @click="openPhotoPicker"
          >
            <svg width="23" height="23" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 6.5h3L9 3.5h6l2 3h3a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8.5a2 2 0 0 1 2-2Z" />
              <circle cx="12" cy="13" r="4" />
            </svg>
          </button>
        </template>
        <label class="sr-only" for="consult-message">상담 메시지</label>
        <input
          id="consult-message"
          v-model="input"
          :readonly="creating || roomUnavailable"
          :placeholder="
            mode === 'interaction'
              ? '병용에 관한 질문을 입력하세요'
              : mode === 'photo'
                ? selectedPhoto
                  ? '질문 추가 (선택)'
                  : (hasAcceptedPhoto ? '후속 질문을 입력하거나 사진을 추가하세요' : '첫 질문에는 사진을 첨부해 주세요')
                : '증상이나 약 이름을 입력하세요'
          "
        /><button class="send" type="submit" :disabled="needsPair || creating || answering || roomUnavailable || (mode === 'photo' ? !canSendPhotoMessage : !input.trim())">
          전송
        </button>
      </form>
    </section>
  </main>
</template>

<style scoped>
.consult-page {
  display: grid;
  grid-template-columns: 240px minmax(0, 1fr);
  gap: 28px;
  height: calc(100dvh - 73px); /* 데스크톱 헤더와 하단 테두리 */
  grid-template-rows: minmax(0, 1fr);
  padding: 24px 0;
}
.consult-sidebar {
  display: grid;
  align-content: start;
  overflow-y: auto;
  gap: 8px;
}
.consult-sidebar h1 {
  margin-bottom: 16px;
  font-size: 22px;
}
.consult-sidebar button {
  min-height: 46px;
  padding: 0 14px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  text-align: left;
  font-weight: 700;
}
.consult-sidebar button.active {
  background: var(--brand);
  color: white;
}
.history {
  display: grid;
  gap: 10px;
  margin-top: 28px;
  padding-top: 20px;
  border-top: 1px solid var(--border);
}
.history a {
  color: var(--muted);
  font-size: 13px;
}
.history a:last-child {
  color: var(--text);
  font-weight: 700;
  text-decoration: underline;
}
.chat-panel {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: 16px;
  background: var(--raised);
}
.mobile-consult-tools {
  display: none;
}
.chat-panel > header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  padding: 20px 24px;
  border-bottom: 1px solid var(--border);
}
.chat-panel h2 {
  margin: 0;
  font-size: 21px;
}
.online {
  padding: 6px 10px;
  border-radius: 999px;
  background: var(--success);
  color: var(--success-text);
  font-size: 12px;
  font-weight: 700;
}
.message-content {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-height: 100%;
}
.interaction-check {
  align-self: center;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 12px min(5%, 26px);
  border: 0;
  border-radius: 999px;
  background: #ffca50;
  color: var(--brand-strong);
  font-weight: 700;
  box-shadow: 0 5px 14px rgb(180 117 10 / 14%);
  transition: background 150ms ease;
}
.interaction-check svg {
  flex: none;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.interaction-check:enabled:hover {
  background: var(--accent);
}
.interaction-check:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
.messages {
  padding: 24px;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior-y: contain;
  overflow-anchor: none;
  background: #faf4e6;
}
.ai-profile {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: -8px;
  color: var(--brand);
  font-size: 14px;
  font-weight: 700;
}
.message {
  display: flex;
  min-width: 0;
  max-width: min(72%, 680px);
  flex-direction: column;
}
.message p {
  margin: 0;
  padding: 14px 16px;
  border-radius: 12px;
  background: white;
  overflow-wrap: anywhere;
  box-shadow: 0 4px 18px rgb(64 48 37/7%);
}
.message.user {
  align-self: flex-end;
}
.message.user p {
  background: var(--pending);
}
.sent-photo {
  display: block;
  width: min(220px, 100%);
  max-height: 240px;
  object-fit: contain;
  margin: 0 0 10px auto;
  border-radius: 9px;
}
.sent-product {
  display: block;
  margin-bottom: 5px;
  font-weight: 700;
}
.waiting-label {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
.waiting-letter {
  display: inline-block;
  white-space: pre;
}
@media (prefers-reduced-motion: no-preference) {
  .waiting-letter {
    animation: waiting-wave 1.6s ease-in-out infinite;
  }
}
@keyframes waiting-wave {
  0%, 45%, 100% { transform: translateY(0); opacity: .75; }
  20% { transform: translateY(-3px); opacity: 1; }
}
.message.ai {
  align-self: flex-start;
}
/* 스트리밍 답변과 복원한 답변 모두 같은 문단 간격으로 표시한다. */
.message.ai > p,
.result-card > span {
  white-space: pre-line;
  line-height: 1.65;
}
.result-card {
  display: grid;
  gap: 8px;
  margin-top: 8px;
  padding: 18px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: white;
}
.result-card > span {
  color: var(--muted);
  font-size: 13px;
}
h2 { overflow-wrap: anywhere; }
.selected-drug {
  color: var(--brand);
  font-weight: 700;
  overflow-wrap: anywhere;
}
.choose-drug {
  padding: 10px 14px;
  border-radius: 8px;
  border: 1px solid var(--brand);
  background: var(--brand);
  color: white;
  font-weight: 700;
}
.choose-drug[aria-pressed='true'] {
  background: var(--tinted);
  color: var(--brand);
}
.official-pill-photo {
  width: 100%;
  max-width: 360px;
  max-height: 210px;
  object-fit: contain;
  border-radius: 8px;
  justify-self: center;
}
.result-card dl {
  display: grid;
  gap: 8px;
  margin: 8px 0;
}
.result-card dl div {
  display: grid;
  grid-template-columns: 60px 1fr;
  gap: 8px;
}
.result-card dt {
  color: var(--muted);
}
.result-card dd {
  margin: 0;
}
.result-card > a,
.result-card > span + span {
  margin-top: 0.5em;
}
.result-card a {
  font-weight: 700;
  text-decoration: underline;
}
.chat-input {
  display: grid;
  grid-template-columns: auto 1fr auto;
  gap: 8px;
  padding: 14px;
  border-top: 1px solid var(--border);
}
.chat-input.interaction-input { grid-template-columns: minmax(0, 1fr) auto; }
.consult-notice {
  grid-column: 1 / -1;
  display: flex;
  justify-content: center;
  align-items: flex-start;
  gap: 6px;
  margin: 0;
  min-width: 0;
  font-size: 13px;
  line-height: 1.5;
  color: var(--muted);
  word-break: keep-all;
  text-wrap: pretty;
}
.consult-notice svg {
  flex: none;
  margin-top: 2px;
}
.chat-input input {
  min-width: 0;
  border: 0;
  background: transparent;
  outline: 0;
}
.chat-input button {
  min-height: 42px;
  padding: 0 15px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--tinted);
  font-weight: 700;
}
.photo-attachment,
.photo-error {
  grid-column: 1 / -1;
  min-width: 0;
}
.photo-attachment {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
  padding: 6px 4px 4px;
}
.photo-thumbnail {
  position: relative;
  flex: none;
}
.photo-preview {
  display: block;
  width: 76px;
  height: 76px;
  object-fit: contain;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--page);
}
.photo-name {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13px;
  color: var(--muted);
}
.photo-error {
  margin: 0;
  font-size: 14px;
  color: var(--error-text);
}
.chat-input .camera,
.chat-input .file-remove {
  display: grid;
  place-items: center;
  padding: 0;
}
.chat-input .camera {
  width: 42px;
  border-color: transparent;
  border-radius: 50%;
  color: var(--brand);
}
.chat-input .camera:enabled:hover {
  background: var(--pending);
}
.chat-input .file-remove {
  position: absolute;
  top: -8px;
  right: -8px;
  width: 26px;
  min-height: 26px;
  border: 2px solid var(--raised);
  border-radius: 50%;
  background: var(--brand);
  color: white;
}
.chat-input svg {
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.chat-input .send {
  border-color: var(--brand);
  background: var(--brand);
  color: white;
}
/* 입력 조건과 전송 대기 상태를 버튼의 실제 disabled 속성으로 표시한다. */
.chat-input .send:disabled {
  border-color: var(--disabled);
  background: var(--disabled);
  color: var(--muted);
  cursor: not-allowed;
}
.detail-error {
  /* .messages는 세로 flex 영역이므로 남는 공간 안에서 가운데 정렬한다. */
  margin: auto;
  display: grid;
  justify-items: center;
  gap: 18px;
  padding: 24px 12px;
  text-align: center;
}
.detail-error p {
  margin: 0;
  color: var(--text);
  font-size: 18px;
  font-weight: 600;
  line-height: 1.5;
  word-break: keep-all;
}
.detail-error .btn {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
}
@media (max-width: 720px) {
  .consult-page {
    grid-template-columns: minmax(0, 1fr);
    height: calc(100dvh - 61px);
    width: 100%;
    padding: 0 0 calc(69px + env(safe-area-inset-bottom));
  }
  .consult-sidebar {
    display: none;
  }
  .chat-panel {
    grid-template-rows: auto auto minmax(0, 1fr) auto;
    border: 0;
    border-radius: 0;
  }
  .mobile-consult-tools {
    display: flex;
    gap: 6px;
    padding: 10px 12px;
    overflow-x: auto;
    border-bottom: 1px solid var(--border);
  }
  .mobile-consult-tools button,
  .mobile-consult-tools a {
    flex: none;
    padding: 9px 11px;
    border: 1px solid var(--border);
    border-radius: 999px;
    background: var(--raised);
    font-size: 12px;
    font-weight: 700;
  }
  .mobile-consult-tools button.active {
    background: var(--brand);
    color: white;
  }
  .message {
    max-width: 88%;
  }
  .chat-panel > header {
    padding: 16px;
  }
  .messages {
    padding: 16px;
  }
}
</style>
