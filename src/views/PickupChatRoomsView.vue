<script setup lang="ts">
import StatusBadge from '../components/StatusBadge.vue'
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { getPickupChatRooms, type PickupChatRoom } from '../lib/pickupChat'
import { pickupReservationStatusLabel } from '../lib/pickupReservations'
import { useAuthStore } from '../stores/auth'

const auth = useAuthStore()
const rooms = ref<PickupChatRoom[]>([])
const filters = [
  { value: 'all', label: '전체' },
  { value: 'pharmacy', label: '약국' },
  { value: 'customer', label: '예약 고객' },
] as const
const filter = ref<(typeof filters)[number]['value']>('all')
const counterpart = computed(() => auth.isStaff ? 'customer' : 'pharmacy')
const matchesCounterpart = computed(() => !auth.isStaff || filter.value === 'all' || filter.value === counterpart.value)
const visibleRooms = computed(() => matchesCounterpart.value ? rooms.value : [])
const loading = ref(false)
const error = ref('')
const hasNext = ref(true)
const controller = new AbortController()
let page = 0

async function load() {
  if (loading.value || !hasNext.value) return
  loading.value = true
  error.value = ''
  try {
    const result = await getPickupChatRooms(page, controller.signal)
    if (controller.signal.aborted) return
    const byId = new Map(rooms.value.map(room => [room.roomId, room]))
    for (const room of result.items) {
      if (room.lastMessage != null) byId.set(room.roomId, room)
      else byId.delete(room.roomId)
    }
    rooms.value = [...byId.values()]
    hasNext.value = result.hasNext
    page = result.page + 1
  } catch (caught) {
    if (!controller.signal.aborted) error.value = caught instanceof Error ? caught.message : '채팅방을 불러오지 못했어요.'
  } finally {
    loading.value = false
  }
}

onMounted(load)
onUnmounted(() => controller.abort())
</script>

<template>
  <main class="page page--narrow">
    <header class="list-heading">
      <h1 class="page-title">예약 채팅</h1>
      <RouterLink :to="auth.isStaff ? '/staff' : '/reservations'">예약 목록</RouterLink>
    </header>
    <div class="room-filters" role="group" aria-label="채팅 상대 필터">
      <button v-for="option in auth.isStaff ? filters : filters.slice(0, 1)" :key="option.value"
        type="button" :aria-pressed="option.value === filter" @click="filter = option.value">{{ option.label }}</button>
    </div>
    <p v-if="error" role="alert">{{ error }}</p>
    <div v-if="!visibleRooms.length && !loading && !error" class="empty-state">{{ !matchesCounterpart ? '약국과 주고받은 대화가 없어요.' : hasNext ? '불러온 채팅방에 주고받은 대화가 없어요.' : '아직 주고받은 예약 대화가 없어요.' }}</div>
    <div v-if="visibleRooms.length" class="chat-room-list">
      <RouterLink v-for="room in visibleRooms" :key="room.roomId" class="panel chat-room-row"
        :to="{ name: auth.isStaff ? 'staff-chat' : 'chat', params: { id: room.reservationId } }">
        <div class="room-name">
          <span class="counterpart-role" :class="{ customer: auth.isStaff }">{{ auth.isStaff ? '예약 고객' : '약국' }}</span>
          <strong>{{ room.counterpartName }}</strong>
        </div>
        <StatusBadge :status="room.canSend ? 'confirmed' : room.reservationStatus === 'COMPLETED' ? 'completed' : 'failed'"
          :label="pickupReservationStatusLabel(room.reservationStatus)" />
        <small>{{ room.lastMessage?.content }}</small>
      </RouterLink>
    </div>
    <p v-if="loading" role="status">채팅방을 불러오고 있어요.</p>
    <button v-else-if="hasNext && matchesCounterpart" type="button" class="btn btn--secondary" @click="load">
      {{ error ? '다시 시도' : '채팅방 더 보기' }}
    </button>
  </main>
</template>


<style scoped>
.list-heading { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin-bottom: 22px; }
.list-heading a { text-decoration: underline; }
.room-filters { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 14px; }
.room-filters button { padding: 6px 13px; border: 1px solid var(--border); border-radius: 999px; background: var(--raised); color: var(--muted); font-weight: 700; }
.room-filters button[aria-pressed='true'] { background: var(--brand); border-color: var(--brand); color: white; }
.chat-room-list { display: grid; gap: 10px; margin-bottom: 14px; }
.chat-room-row { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 4px 12px; padding: 14px 18px; }
.room-name { display: flex; align-items: baseline; flex-wrap: wrap; gap: 4px 8px; min-width: 0; overflow-wrap: anywhere; }

.chat-room-row small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--muted); }
.chat-room-row:hover { background: var(--tinted); }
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
