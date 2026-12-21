<script setup lang="ts">
import { ref, watch } from 'vue'
import { canReadPickupChat, getPickupChatRoom } from '../lib/pickupChat'

const props = defineProps<{ reservationId: number; staff?: boolean }>()
const available = ref(false)

watch(() => props.reservationId, async (id, _, onCleanup) => {
  const controller = new AbortController()
  onCleanup(() => controller.abort())
  available.value = false
  try {
    const room = await getPickupChatRoom(id, controller.signal)
    if (!controller.signal.aborted) available.value = room.reservationId === id && room.roomId > 0 && canReadPickupChat(room.reservationStatus)
  } catch {
    // 종료된 예약에 조회 가능한 채팅방이 있을 때만 링크를 표시한다.
  }
}, { immediate: true })
</script>

<template>
  <RouterLink v-if="available" class="btn btn--secondary" :to="`${staff ? '/staff' : ''}/chat/${reservationId}`">채팅 이력 보기</RouterLink>
</template>
