<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import PickupChatRequestMemo from '../components/PickupChatRequestMemo.vue'
import { useAuthStore } from '../stores/auth'
import {
  canReadPickupChat, fetchPickupRecentHistory, getPickupChatMessages, getPickupChatRoom,
  mergePickupMessages, PICKUP_CHAT_PAGE_SIZE, type MessagePage, type PickupChatMessage, type PickupChatRoom,
} from '../lib/pickupChat'
import { connectPickupChat } from '../lib/pickupChatSocket'
import { PickupReservationError, pickupReservationStatusLabel } from '../lib/pickupReservations'

const route = useRoute()
const auth = useAuthStore()
const room = ref<PickupChatRoom | null>(null)
const messages = ref<PickupChatMessage[]>([])
const draft = ref('')
const loading = ref(true)
const olderLoading = ref(false)
const syncing = ref(false)
const reviewing = ref(false)
const connected = ref(false)
const sending = ref(false)
const gap = ref(false)
const error = ref('')
const notice = ref('')
const olderError = ref('')
const memoError = ref('')
const retry = ref(0)
const viewport = ref<HTMLElement | null>(null)
const cursor = ref<MessagePage['nextCursor']>(null)
const canSend = computed(() => room.value?.reservationStatus === 'CONFIRMED' && room.value.canSend &&
  connected.value && !syncing.value && !reviewing.value && !sending.value && auth.user != null)
const detailLink = computed(() => room.value
  ? `${auth.isStaff ? '/staff' : ''}/reservations/${room.value.reservationId}`
  : auth.isStaff ? '/staff' : '/reservations')
const readOnly = computed(() => room.value?.reservationStatus === 'CONFIRMED' && !room.value.canSend
  ? '현재 이 채팅방에서 메시지를 보낼 수 없습니다.'
  : room.value?.reservationStatus === 'CANCELLED' ? '취소된 예약으로 더 이상 메시지를 보낼 수 없습니다.'
    : room.value?.reservationStatus === 'COMPLETED' ? '수령이 완료되어 더 이상 메시지를 보낼 수 없습니다.' : '')

const dayFormat = new Intl.DateTimeFormat('ko-KR', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'Asia/Seoul' })
const timeFormat = new Intl.DateTimeFormat('ko-KR', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Seoul' })
const rows = computed(() => {
  let previous: PickupChatMessage | undefined
  return messages.value.map((message, index) => {
    const next = messages.value[index + 1]
    const time = Date.parse(message.sentAt)
    const minute = Math.floor(time / 60000)
    const day = Number.isFinite(time) ? dayFormat.format(time) : ''
    const previousTime = previous ? Date.parse(previous.sentAt) : NaN
    const showDay = !Number.isFinite(previousTime) || day !== dayFormat.format(previousTime)
    const mine = message.senderId === auth.user?.id
    const participant = room.value?.participants?.find(({ userId }) => userId === message.senderId)
    const row = {
      message, mine, day: showDay ? day : '', time: Number.isFinite(time) ? timeFormat.format(time) : '',
      identity: participant?.displayId || room.value?.counterpartName || '상대방',
      image: participant?.profileImageUrl,
      showIdentity: !mine && (showDay || previous?.senderId !== message.senderId ||
        Math.floor(previousTime / 60000) !== minute),
      showTime: next?.senderId !== message.senderId || Math.floor(Date.parse(next.sentAt) / 60000) !== minute,
    }
    previous = message
    return row
  })
})

let loadOlder: () => Promise<void> = async () => {}
let send: () => void = () => {}
let applySavedMemo: (value: string | null) => void = () => {}

function nearBottom() {
  const element = viewport.value
  return !element || element.scrollHeight - element.scrollTop - element.clientHeight < 48
}

async function scrollBottom() {
  await nextTick()
  if (viewport.value) viewport.value.scrollTop = viewport.value.scrollHeight
}

function onScroll() {
  if (viewport.value && viewport.value.scrollTop <= 32 && viewport.value.scrollHeight > viewport.value.clientHeight) {
    void loadOlder()
  }
}

watch([() => route.params.id, retry], async ([id], _, onCleanup) => {
  const reservationId = Number(id)
  const controller = new AbortController()
  const { signal } = controller
  let socket: ReturnType<typeof connectPickupChat> | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let pending: string | undefined
  let initialHistoryTimer: ReturnType<typeof setTimeout> | undefined
  let syncVersion = 0
  let memoVersion = 0
  let memoRequest: AbortController | undefined
  let hasConnected = false
  let liveDuringSync: PickupChatMessage[] = []

  function endSend() {
    clearTimeout(timer)
    pending = undefined
    sending.value = false
  }

  onCleanup(() => {
    controller.abort()
    memoRequest?.abort()
    clearTimeout(timer)
    clearTimeout(initialHistoryTimer)
    socket?.close()
  })

  room.value = null
  messages.value = []
  draft.value = ''
  loading.value = true
  olderLoading.value = false
  syncing.value = false
  reviewing.value = false
  connected.value = false
  sending.value = false
  gap.value = false
  error.value = ''
  notice.value = ''
  olderError.value = ''
  memoError.value = ''
  cursor.value = null
  if (!Number.isSafeInteger(reservationId) || reservationId <= 0) {
    error.value = '올바르지 않은 예약 번호입니다.'
    loading.value = false
    return
  }

  function applyPermissions(page: Pick<MessagePage, 'canSend' | 'reservationStatus'>) {
    if (!room.value || signal.aborted) return
    if (!canReadPickupChat(page.reservationStatus)) {
      removeAccess(new Error('이 예약의 채팅방은 이용할 수 없어요.'))
      return
    }
    room.value = { ...room.value, canSend: page.canSend, reservationStatus: page.reservationStatus }
    if (page.reservationStatus !== 'CONFIRMED') {
      socket?.close()
      connected.value = false
    }
  }

  function removeAccess(caught: unknown) {
    socket?.close()
    memoRequest?.abort()
    room.value = null
    messages.value = []
    error.value = caught instanceof Error ? caught.message : '채팅방을 불러오지 못했어요.'
  }

  function denied(caught: unknown) {
    return caught instanceof PickupReservationError && [401, 403, 404].includes(caught.status)
  }

  async function reconcileSend() {
    if (reviewing.value || signal.aborted || !room.value) return
    reviewing.value = true
    const version = memoVersion
    try {
      const latest = await getPickupChatRoom(reservationId, signal)
      if (signal.aborted || !room.value) return
      if (latest.roomId !== room.value.roomId) {
        removeAccess(new Error('채팅방 정보가 변경되었어요. 다시 열어주세요.'))
        return
      }
      room.value = version === memoVersion ? latest : {
        ...latest,
        requestMemo: room.value.requestMemo,
        canEditRequestMemo: room.value.canEditRequestMemo,
      }
      applyPermissions(latest)
      if (room.value && !readOnly.value) notice.value = '메시지 전송을 확인하지 못했어요. 대화 내용을 확인한 뒤 다시 시도해주세요.'
    } catch (caught) {
      if (signal.aborted) return
      if (denied(caught)) removeAccess(caught)
      else notice.value = '메시지 전송을 확인하지 못했어요. 연결 상태를 확인해주세요.'
    } finally {
      if (!signal.aborted) reviewing.value = false
    }
  }

  async function refreshMemo(roomId: number) {
    if (signal.aborted || room.value?.roomId !== roomId) return
    memoRequest?.abort()
    const request = new AbortController()
    memoRequest = request
    const version = ++memoVersion
    memoError.value = ''
    try {
      const latest = await getPickupChatRoom(reservationId, request.signal)
      if (signal.aborted || request.signal.aborted || version !== memoVersion || room.value?.roomId !== roomId) return
      if (latest.roomId !== roomId || latest.reservationId !== reservationId) return
      room.value = { ...room.value, requestMemo: latest.requestMemo, canEditRequestMemo: latest.canEditRequestMemo }
    } catch (caught) {
      if (signal.aborted || request.signal.aborted || version !== memoVersion) return
      if (denied(caught)) removeAccess(caught)
      else memoError.value = '최신 요청 메모를 불러오지 못했어요. 채팅방을 다시 열어 확인해주세요.'
    } finally {
      if (memoRequest === request) memoRequest = undefined
    }
  }

  applySavedMemo = value => {
    if (signal.aborted || !room.value) return
    memoVersion++
    room.value = { ...room.value, requestMemo: value }
    if (memoRequest) void refreshMemo(room.value.roomId)
  }

  function sendFailed() {
    if (signal.aborted) return
    endSend()
    void reconcileSend()
  }

  async function synchronize(roomId: number) {
    const version = ++syncVersion
    const anchor = messages.value.at(-1)?.messageId
    syncing.value = true
    liveDuringSync = []
    try {
      const { page, anchorFound } = await fetchPickupRecentHistory(roomId, anchor, signal)
      if (signal.aborted || version !== syncVersion || !room.value) return
      const follow = nearBottom()
      const previous = messages.value
      const overlap = anchorFound
      const firstId = previous[0]?.messageId
      if (firstId == null || !overlap || page.items.some(item => item.messageId === firstId)) {
        cursor.value = page.hasNext ? page.nextCursor : null
      }
      gap.value = !overlap && page.hasNext && cursor.value != null
      messages.value = mergePickupMessages(overlap ? previous : [], page.items, liveDuringSync)
      applyPermissions(page)
      loading.value = false
      if (follow || !overlap) await scrollBottom()
    } catch (caught) {
      if (signal.aborted || version !== syncVersion) return
      if (loading.value || denied(caught)) removeAccess(caught)
      else notice.value = '최신 이력을 불러오지 못했어요. 연결 상태를 확인해주세요.'
    } finally {
      if (!signal.aborted && version === syncVersion) {
        syncing.value = false
        loading.value = false
      }
    }
  }

  loadOlder = async () => {
    const current = room.value
    const before = cursor.value
    if (signal.aborted || !current || before == null || olderLoading.value || syncing.value) return
    olderLoading.value = true
    olderError.value = ''
    const version = syncVersion
    try {
      const page = await getPickupChatMessages(current.roomId, PICKUP_CHAT_PAGE_SIZE, before, signal)
      if (signal.aborted || version !== syncVersion || !room.value) return
      const element = viewport.value
      const top = element?.scrollTop ?? 0
      const height = element?.scrollHeight ?? 0
      messages.value = mergePickupMessages(messages.value, page.items)
      cursor.value = page.hasNext && page.nextCursor != null && String(page.nextCursor) !== String(before) ? page.nextCursor : null
      if (cursor.value == null) gap.value = false
      applyPermissions(page)
      await nextTick()
      if (!signal.aborted && element) element.scrollTop = top + element.scrollHeight - height
    } catch (caught) {
      if (signal.aborted) return
      if (denied(caught)) removeAccess(caught)
      else olderError.value = '이전 메시지를 불러오지 못했어요.'
    } finally {
      if (!signal.aborted) olderLoading.value = false
    }
  }

  send = () => {
    const content = draft.value.trim()
    if (signal.aborted || !socket || !canSend.value || !content) return
    pending = content
    sending.value = true
    notice.value = ''
    timer = setTimeout(sendFailed, 10000)
    try {
      socket.send(content)
    } catch {
      sendFailed()
    }
  }

  try {
    const detail = await getPickupChatRoom(reservationId, signal)
    if (signal.aborted) return
    if (detail.reservationId !== reservationId || !Number.isSafeInteger(detail.roomId) || detail.roomId <= 0 ||
      !canReadPickupChat(detail.reservationStatus)) throw new Error('이 예약의 채팅방을 이용할 수 없어요.')
    room.value = detail
    if (detail.reservationStatus !== 'CONFIRMED' || !detail.canSend) {
      await synchronize(detail.roomId)
      return
    }

    // 구독에 성공하면 이력을 조회한다. 소켓이 느려도 저장된 이력은 먼저 열 수 있다.
    initialHistoryTimer = setTimeout(() => { void synchronize(detail.roomId) }, 1200)
    socket = connectPickupChat(detail.roomId, {
      ready() {
        if (signal.aborted || !room.value) return
        clearTimeout(initialHistoryTimer)
        connected.value = true
        notice.value = ''
        if (hasConnected) void refreshMemo(detail.roomId)
        hasConnected = true
        void synchronize(detail.roomId)
      },
      requestMemoChanged(event) {
        if (event.reservationId === reservationId && event.roomId === detail.roomId) void refreshMemo(detail.roomId)
      },
      closed() {
        if (signal.aborted) return
        connected.value = false
        if (pending != null) sendFailed()
      },
      rejected() {
        if (signal.aborted) return
        connected.value = false
        sendFailed()
      },
      message(message) {
        if (signal.aborted || room.value?.roomId !== message.roomId) return
        const isNew = !messages.value.some(({ messageId }) => messageId === message.messageId)
        const follow = nearBottom()
        if (syncing.value) liveDuringSync.push(message)
        messages.value = mergePickupMessages(messages.value, [message])
        const confirmed = isNew && pending != null && message.senderId === auth.user?.id && message.content === pending
        if (confirmed) {
          if (draft.value.trim() === pending) draft.value = ''
          endSend()
        }
        if (follow || confirmed) void scrollBottom()
      },
    })
  } catch (caught) {
    if (!signal.aborted) {
      clearTimeout(initialHistoryTimer)
      removeAccess(caught)
      loading.value = false
    }
  }
}, { immediate: true })
</script>

<template>
  <main class="page chat-page">
    <section v-if="loading" class="empty-state" role="status">예약 채팅을 불러오고 있어요.</section>
    <section v-else-if="!room" class="empty-state">
      <h1>채팅방을 열 수 없어요</h1>
      <p role="alert">{{ error }}</p>
      <button class="btn btn--secondary" type="button" @click="retry++">다시 시도</button>
      <RouterLink class="btn btn--secondary" to="/chat">채팅방 목록</RouterLink>
    </section>
    <template v-else>
      <header class="chat-heading">
        <div>
          <RouterLink class="all-chats" to="/chat">← 채팅방 목록</RouterLink>
          <h1 class="page-title">{{ room.counterpartName }}</h1>
          <span class="counterpart-role" :class="{ customer: auth.isStaff }">
            {{ auth.isStaff ? '예약 고객과 대화' : '약국과 대화' }}
          </span>
          <small class="chat-status">{{ pickupReservationStatusLabel(room.reservationStatus) }}</small>
        </div>
        <RouterLink class="btn btn--secondary" :to="detailLink">예약 정보</RouterLink>
      </header>

      <p v-if="memoError" class="chat-notice" role="alert">{{ memoError }}</p>
      <div class="chat-layout">
        <PickupChatRequestMemo :key="room.roomId" :reservation-id="room.reservationId" :memo="room.requestMemo"
          :can-edit="auth.isStaff && room.reservationStatus === 'CONFIRMED' && room.canEditRequestMemo === true"
          @saved="applySavedMemo" />

        <section class="card chat-thread" aria-label="예약 대화">
          <div v-if="readOnly" class="chat-notice read-only-notice" role="status">
            <strong>읽기 전용</strong>
            <span>{{ readOnly }}</span>
          </div>
          <p v-else-if="!connected || syncing" class="chat-notice" role="status">
            {{ connected ? '최신 메시지를 확인하고 있어요.' : '채팅 연결을 기다리고 있어요. 잠시 후 자동으로 다시 연결합니다.' }}
          </p>
          <p v-if="notice" class="chat-notice" role="alert">{{ notice }}</p>
          <div ref="viewport" class="chat-messages" :class="{ 'empty-history': readOnly && !rows.length && cursor == null }" tabindex="0" aria-label="메시지 이력" @scroll.passive="onScroll">
            <div v-if="cursor != null" class="history">
              <p v-if="gap">연결이 끊긴 동안의 이전 메시지가 더 있어요.</p>
              <p v-if="olderError" role="alert">{{ olderError }}</p>
              <button class="btn btn--secondary" type="button" :disabled="olderLoading || syncing" @click="loadOlder">
                {{ olderLoading ? '불러오는 중…' : '이전 메시지 더 보기' }}
              </button>
            </div>
            <p v-if="!rows.length" class="empty-message">{{ readOnly ? '저장된 대화가 없어요.' : '아직 주고받은 메시지가 없어요.' }}</p>
            <template v-for="row in rows" :key="row.message.messageId">
              <p v-if="row.day" class="date-marker">{{ row.day }}</p>
              <div class="message" :class="{ mine: row.mine }">
                <div v-if="!row.mine" class="avatar-space">
                  <div v-if="row.showIdentity" class="avatar" aria-hidden="true">
                    <span>{{ row.identity.slice(0, 1) }}</span>
                    <img v-if="row.image" :src="row.image" alt="" referrerpolicy="no-referrer"
                      @error="($event.currentTarget as HTMLImageElement).hidden = true" />
                  </div>
                </div>
                <div class="message-content">
                  <small v-if="row.showIdentity" class="identity">{{ row.identity }}</small>
                  <div class="bubble-row">
                    <span class="bubble">{{ row.message.content }}</span>
                    <time v-if="row.showTime" :datetime="row.message.sentAt">{{ row.time }}</time>
                  </div>
                </div>
              </div>
            </template>
          </div>

          <form v-if="!readOnly" class="composer" @submit.prevent="send">
            <label class="sr-only" for="pickup-message">메시지</label>
            <input id="pickup-message" v-model="draft" class="input"
              :readonly="sending" :placeholder="auth.isStaff ? '예약 고객에게 메시지 보내기' : '약국에 메시지 보내기'" />
            <button type="submit" class="btn" :disabled="!canSend || !draft.trim()">{{ sending ? '전송 중…' : '전송' }}</button>
          </form>
        </section>
      </div>
    </template>
  </main>
</template>

<style scoped>
.chat-page { display: grid; gap: 18px; }
.chat-layout { display: grid; grid-template-columns: minmax(210px, 260px) minmax(0, 1fr); align-items: start; gap: 16px; }
@media (max-width: 720px) { .chat-layout { grid-template-columns: minmax(0, 1fr); } }
.chat-heading { display: flex; justify-content: space-between; align-items: end; gap: 16px; }
.all-chats, .chat-heading small { color: var(--muted); }
.chat-status { margin-inline-start: 8px; }
.chat-heading .page-title { margin: 5px 0 0; overflow-wrap: anywhere; }
.chat-thread { overflow: hidden; }
.chat-notice { margin: 0; padding: 10px 16px; background: var(--tinted); color: var(--muted); font-size: 13px; }
.chat-messages { height: clamp(260px, 54dvh, 550px); overflow-y: auto; overflow-anchor: none; padding: 16px; }
.read-only-notice { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 10px; }
.read-only-notice strong { padding: 2px 8px; border-radius: 999px; background: var(--raised); color: var(--text); }
.chat-messages.empty-history { display: grid; place-items: center; height: auto; min-height: 144px; }
.history { display: grid; justify-items: center; margin-bottom: 12px; color: var(--muted); font-size: 13px; }
.history p { margin: 0 0 6px; }
.empty-message, .date-marker { text-align: center; color: var(--muted); font-size: 13px; }
.date-marker { margin: 14px 0; }
.message { display: flex; align-items: start; gap: 8px; margin-bottom: 6px; }
.message.mine { justify-content: end; }
.avatar-space { flex: 0 0 33px; }
.avatar { position: relative; display: grid; place-items: center; width: 33px; height: 33px; overflow: hidden; border-radius: 50%; background: var(--tinted); color: var(--brand); font-weight: 700; }
.avatar img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.message-content { min-width: 0; max-width: 85%; }
.identity { color: var(--muted); overflow-wrap: anywhere; }
.bubble-row { display: flex; align-items: end; gap: 6px; }
.mine .bubble-row { flex-direction: row-reverse; }
.bubble { min-width: 0; padding: 8px 11px; border-radius: 4px 12px 12px; background: var(--tinted); white-space: pre-wrap; overflow-wrap: anywhere; }
.mine .bubble { border-radius: 12px 4px 12px 12px; background: var(--brand); color: white; }
time { flex-shrink: 0; color: var(--muted); font-size: 11px; }
.composer { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px; padding: 12px; border-top: 1px solid var(--border); }
.counterpart-role {
  display: inline-block;
  padding: 3px 9px;
  border-radius: 8px;
  background: var(--success);
  color: var(--success-text);
  font-size: 12px;
  font-weight: 750;
  white-space: nowrap;
}
.counterpart-role.customer { background: var(--tinted); color: var(--brand); }
</style>
