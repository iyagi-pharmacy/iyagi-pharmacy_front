<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { fetchConversations, renameConversation, type ConversationSummary } from '../lib/conversations'

// 전체 목록에서는 모든 항목을, 사이드바에서는 앞의 두 항목만 보여준다.
const props = defineProps<{ compact?: boolean; currentRoom?: ConversationSummary }>()
const route = useRoute()
const router = useRouter()
let pendingClick: number | undefined
const originalTitle = ref('')
const selectedId = computed(() =>
  route.name === 'consult' ? route.query.conversationId : undefined,
)

const items = ref<ConversationSummary[]>([])
const loading = ref(false)
const errorMessage = ref('')
const nextCursor = ref<string | null>(null)
const controller = new AbortController()

const emit = defineEmits<{ renamed: [id: number, title: string] }>()
const editing = ref<number>()
const draft = ref('')
const saving = ref(false)
const saveError = ref('')
const container = ref<HTMLElement>()
const titles = ref(new Map<number, string>())

watch(() => props.currentRoom, room => {
  if (room?.title) titles.value.set(room.conversationId, room.title)
}, { immediate: true })

function label(item: ConversationSummary) {
  const mode = item.mode === 'INTERACTION' ? '병용 확인'
    : item.mode === 'SYMPTOM' ? '증상 상담' : '사진으로 약 식별'
  return titles.value.get(item.conversationId) || item.title || `${mode} #${item.conversationId}`
}

function cancelNavigation() {
  window.clearTimeout(pendingClick)
  pendingClick = undefined
}

function clickTitle(event: MouseEvent, id: number) {
  cancelNavigation()
  // 새 탭 열기 등 브라우저 기본 동작은 링크에 맡긴다.
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return
  event.preventDefault()
  event.stopPropagation()
  if (event.detail > 1) return
  pendingClick = window.setTimeout(() => {
    void router.push({ name: 'consult', query: { conversationId: String(id) } })
  }, 300)
}

function saveOutside(event: PointerEvent) {
  const form = container.value?.querySelector('.rename')
  if (editing.value !== undefined && form && !form.contains(event.target as Node)) {
    void save(editing.value)
  }
}

async function edit(item: ConversationSummary) {
  cancelNavigation()
  if (editing.value !== undefined) return
  editing.value = item.conversationId
  originalTitle.value = label(item)
  draft.value = originalTitle.value
  saveError.value = ''
  await nextTick()
  const input = container.value?.querySelector('input')
  input?.focus()
  input?.select()
}

async function save(id: number) {
  if (saving.value || editing.value !== id) return
  const title = draft.value.trim()
  if (!title || title.length > 50) {
    saveError.value = '제목은 1~50자로 입력해 주세요.'
    return
  }
  if (title === originalTitle.value) {
    editing.value = undefined
    return
  }
  saving.value = true
  try {
    // 목록에서 다른 화면으로 이동해도 이미 시작한 저장은 완료한다.
    const saved = await renameConversation(id, title, AbortSignal.timeout(15000))
    titles.value.set(id, saved)
    emit('renamed', id, saved)
    editing.value = undefined
  } catch {
    if (!controller.signal.aborted) saveError.value = '저장하지 못했어요. 다시 시도해 주세요.'
  } finally {
    saving.value = false
  }
}

const visibleItems = computed(() => {
  if (!props.compact) return items.value
  const recent = items.value.slice(0, 2)
  const room = props.currentRoom
  // 전체 목록에서 오래된 방을 열어도 사이드바 두 자리 중 하나에 현재 방을 표시한다.
  if (room && !recent.some((item) => item.conversationId === room.conversationId)) {
    return [...recent.slice(0, 1), room]
  }
  return recent
})

const dateFormat = new Intl.DateTimeFormat('ko-KR', {
  dateStyle: 'short',
  timeStyle: 'short',
})

async function loadConversations() {
  if (loading.value) return

  loading.value = true
  errorMessage.value = ''

  try {
    // 첫 요청은 cursor 없이 보낸다. '더 보기'를 누르면 다음 페이지를 요청한다.
    const page = await fetchConversations(controller.signal, nextCursor.value ?? undefined)
    items.value.push(...page.items)
    nextCursor.value = page.nextCursor
  } catch (error) {
    // 화면을 떠나면서 취소된 요청은 사용자에게 실패로 표시하지 않는다.
    if (!controller.signal.aborted) {
      errorMessage.value =
        error instanceof Error && !(error instanceof TypeError)
          ? error.message
          : '이전 상담 목록을 불러오지 못했어요.'
    }
  } finally {
    loading.value = false
  }
}

onMounted(loadConversations)
onMounted(() => document.addEventListener('pointerdown', saveOutside, true))
watch(() => route.fullPath, cancelNavigation)
onUnmounted(() => {
  cancelNavigation()
  document.removeEventListener('pointerdown', saveOutside, true)
  controller.abort()
})
</script>

<template>
  <div ref="container" class="conversation-list" :aria-busy="loading">
    <div v-for="item in visibleItems" :key="item.conversationId" class="room-entry">
      <form v-if="editing === item.conversationId" class="rename" @submit.prevent="save(item.conversationId)">
        <input v-model="draft" aria-label="상담 제목" maxlength="50" :disabled="saving"
          @input="saveError = ''" @keydown.esc.prevent="editing = undefined" />
        <button type="submit" :disabled="saving">저장</button>
        <button type="button" :disabled="saving" @click="editing = undefined">취소</button>
        <small v-if="saveError" role="alert">{{ saveError }}</small>
      </form>
      <RouterLink
        v-else
        class="conversation-row"
        :aria-current-value="String(item.conversationId) === selectedId ? 'page' : 'false'"
        :to="{ name: 'consult', query: { conversationId: String(item.conversationId) } }"
      >
        <strong
          :title="label(item) + ' · 더블클릭하여 이름 변경'"
          @click="clickTitle($event, item.conversationId)"
          @dblclick.left.prevent.stop="edit(item)"
        >{{ label(item) }}</strong>
        <time :datetime="item.updatedAt">{{ dateFormat.format(new Date(item.updatedAt)) }}</time>
      </RouterLink>
    </div>

    <!-- 첫 조회가 끝나기 전에 빈 목록 안내가 잠깐 뜨는 것을 막는다. -->
    <p
      v-if="loading"
      role="status"
      class="loading-message"
      :class="{ 'loading-message--center': !compact && items.length === 0 }"
    >
      이전 상담을 불러오는 중이에요.
    </p>
    <div v-else-if="errorMessage" role="alert">
      <p>{{ errorMessage }}</p>
      <button type="button" @click="loadConversations">다시 시도</button>
    </div>
    <div v-else-if="items.length === 0" class="empty-state">
      <p>이전 대화가 없어요.</p>
      <RouterLink v-if="!compact" class="btn" to="/consult">새 상담 시작</RouterLink>
    </div>
    <button v-else-if="!compact && nextCursor" class="load-more" type="button" @click="loadConversations">
      더 보기
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none">
        <path d="m4 6 4 4 4-4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    </button>
  </div>
</template>

<style scoped>
.conversation-list {
  display: grid;
  gap: 12px;
}
.load-more {
  justify-self: center;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 44px;
  padding: 0 16px;
  border: 0;
  background: transparent;
  color: var(--muted);
  font-size: 14px;
  font-weight: 600;
  transition: color 150ms ease;
}
.load-more:is(:hover, :focus-visible) {
  color: var(--brand);
  text-decoration: underline;
  text-underline-offset: 4px;
}

.room-entry, .rename {
  display: flex;
  align-items: center;
  min-width: 0;
  gap: 4px;
}
.rename {
  width: 100%;
  flex-wrap: wrap;
}
.rename input {
  min-width: 0;
  flex: 1;
  padding: 8px;
  border: 1px solid var(--brand);
  border-radius: 8px;
}
.rename small { width: 100%; color: #a43324; }
.room-entry button {
  padding: 7px;
  border-radius: 8px;
  font-weight: 600;
}
.room-entry button:hover { background: var(--tinted); }
.conversation-row strong {
  user-select: none;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.conversation-row {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 4px 12px;
  padding: 12px 0;
  border-bottom: 1px solid var(--border);
}

.conversation-row[aria-current='page'] {
  padding-inline: 12px;
  border-radius: 8px;
  background: var(--tinted);
  box-shadow: inset 3px 0 var(--brand);
}

.conversation-row time {
  color: var(--muted);
  font-size: 13px;
}
.loading-message {
  margin: 0;
  color: var(--muted);
  text-align: center;
}

/* 전체 목록의 첫 조회에만 적용한다. 사이드바와 '더 보기'는 제자리에서 안내한다. */
.loading-message--center {
  position: fixed;
  inset: 50% auto auto 50%;
  transform: translate(-50%, -50%);
  width: max-content;
  max-width: calc(100% - 2rem);
  pointer-events: none;
}
</style>
