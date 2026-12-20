<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import StatusBadge from '../components/StatusBadge.vue'
import { reservations } from '../data/mockData'
import { terminateStaffPartnership } from '../lib/staffPartnership'
import { useAuthStore } from '../stores/auth'

const auth = useAuthStore()
const router = useRouter()
const selectedId = ref(reservations[0]!.id)
const selected = computed(() => reservations.find((item) => item.id === selectedId.value)!)
const confirmSelected = () => { if (selected.value.status === 'pending') selected.value.status = 'confirmed' }
const terminating = ref(false)
const terminationError = ref('')
const terminationModalOpen = ref(false)

function openTerminationModal() {
  terminationError.value = ''
  terminationModalOpen.value = true
}

function closeTerminationModal() {
  if (!terminating.value) terminationModalOpen.value = false
}

async function terminatePartnership() {
  if (terminating.value) return
  terminating.value = true
  terminationError.value = ''
  try {
    await terminateStaffPartnership()
    await auth.initialize(true)
    await router.replace('/mypage')
  } catch (caught) {
    terminationError.value = caught instanceof Error ? caught.message : '약국 제휴를 해지하지 못했어요.'
  } finally {
    terminating.value = false
  }
}

function handleEscape(event: KeyboardEvent) {
  if (event.key === 'Escape' && terminationModalOpen.value) closeTerminationModal()
}

watch(terminationModalOpen, (open) => { document.body.style.overflow = open ? 'hidden' : '' })
onMounted(() => window.addEventListener('keydown', handleEscape))
onUnmounted(() => {
  window.removeEventListener('keydown', handleEscape)
  document.body.style.overflow = ''
})
</script>

<template>
  <main class="page">
    <p class="eyebrow">한빛약국 담당자</p><h1 class="page-title">예약 업무</h1><p class="page-lead">소속 약국에 접수된 처방전을 확인하고 픽업 가능 여부를 처리하세요.</p>
    <div class="staff-layout"><section class="panel reservation-table"><div class="table-head"><strong>예약번호</strong><strong>신청자</strong><strong>방문 시간</strong><strong>상태</strong></div><button v-for="item in reservations" :key="item.id" :class="{selected:selectedId===item.id}" @click="selectedId=item.id"><strong>{{ item.id }}</strong><span>{{ item.consumer }}</span><span>{{ item.date }}</span><StatusBadge :status="item.status" /></button></section>
      <aside class="panel staff-detail"><StatusBadge :status="selected.status" /><h2>{{ selected.consumer }} · {{ selected.id }}</h2><p>{{ selected.date }}</p><dl><div><dt>처방전</dt><dd>{{selected.prescriptionName}}</dd></div><div><dt>테스트 결제</dt><dd>{{selected.depositAmount.toLocaleString()}}원 결제 완료</dd></div></dl><RouterLink class="prescription" :to="`/staff/reservations/${selected.id}`">처방전과 요청 메모 확인</RouterLink><button class="btn btn--wide" :disabled="selected.status!=='pending'" @click="confirmSelected">{{ selected.status==='pending' ? '조제 가능 · 예약 확정' : selected.status==='confirmed' ? '예약 확정 완료' : '수령 완료된 예약' }}</button><p class="helper">확정 시 예약 채팅방이 한 번만 생성되는 흐름을 가정한 목업입니다.</p></aside>
    </div>
    <section class="panel termination-panel">
      <div><p class="eyebrow">제휴 관리</p><h2>약국 제휴 해지</h2><p>해지하면 담당자 권한과 제휴 약국 표시가 제거됩니다. 기존 신청과 예약 기록은 보존됩니다.</p></div>
      <div class="termination-action"><button type="button" @click="openTerminationModal">약국 제휴 해지</button></div>
    </section>
    <Teleport to="body">
      <div v-if="terminationModalOpen" class="termination-modal-backdrop" role="presentation" @click.self="closeTerminationModal">
        <section class="termination-modal" role="alertdialog" aria-modal="true" aria-labelledby="termination-title" aria-describedby="termination-description">
          <span class="termination-warning" aria-hidden="true">!</span>
          <div class="termination-modal-copy"><p class="eyebrow">제휴 해지</p><h2 id="termination-title">약국 제휴를 해지할까요?</h2><p id="termination-description">해지하면 약국 담당자 권한과 제휴 약국 표시가 제거됩니다.</p></div>
          <ul><li>진행 중인 픽업 예약이 있으면 해지할 수 없어요.</li><li>기존 제휴 신청과 예약 기록은 삭제되지 않아요.</li></ul>
          <p v-if="terminationError" class="termination-modal-error" role="alert">{{ terminationError }}</p>
          <div class="termination-modal-actions"><button type="button" :disabled="terminating" @click="closeTerminationModal">돌아가기</button><button type="button" :disabled="terminating" @click="terminatePartnership">{{ terminating ? '해지 처리 중...' : '제휴 해지' }}</button></div>
        </section>
      </div>
    </Teleport>
  </main>
</template>

<style scoped>
.staff-layout { display:grid; grid-template-columns:minmax(0,1fr) minmax(300px,360px); align-items:start; gap:24px; margin-top:36px; }.reservation-table { padding:0; overflow:hidden; }.table-head,.reservation-table > button { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)) minmax(120px,1.2fr) minmax(90px,1fr); align-items:center; gap:12px; width:100%; padding:16px 18px; border:0; border-bottom:1px solid var(--border); background:transparent; text-align:left; }.table-head { background:var(--tinted); font-size:13px; }.reservation-table > button:hover { background:#faf4e6; }
.reservation-table>button.selected{background:#eee8dc;box-shadow:inset 3px 0 0 #b9aa94}
.staff-detail { position:sticky; top:96px; display:grid; gap:15px; }.staff-detail h2 { margin:0; }.staff-detail > p { color:var(--muted); }.staff-detail dl { display:grid; gap:12px; margin:0; }.staff-detail dl div { display:flex; justify-content:space-between; gap:15px; }.staff-detail dt { color:var(--muted); }.staff-detail dd { margin:0; font-weight:700; }.prescription { display:flex; align-items:center; justify-content:center; min-height:48px; text-align:center; padding:13px; border-radius:8px; background:var(--tinted); font-weight:700; }.staff-detail button:disabled { border-color:var(--disabled); background:var(--disabled); color:var(--muted); cursor:default; }
.termination-panel{display:flex;align-items:center;justify-content:space-between;gap:28px;margin-top:28px;border-color:#e6c5bf;background:#fffafa}.termination-panel h2{margin:2px 0 7px;font-size:19px}.termination-panel>div>p:last-child{margin:0;color:var(--muted);font-size:13px;line-height:1.6}.termination-action{display:grid;flex:0 0 auto;justify-items:end;gap:8px}.termination-action button{min-height:42px;padding:0 16px;border:1px solid #cf665b;border-radius:8px;background:white;color:var(--error-text);font-weight:800}.termination-action button:hover{background:#fff0ee}.termination-action button:disabled{opacity:.55}.termination-action p{max-width:360px;margin:0;color:var(--error-text);font-size:12px;text-align:right}
.termination-modal-backdrop{position:fixed;z-index:1000;inset:0;display:grid;place-items:center;padding:20px;background:rgb(35 28 20 / 48%);backdrop-filter:blur(3px)}.termination-modal{display:grid;width:min(100%,440px);gap:16px;padding:26px;border:1px solid #e4c1bc;border-radius:18px;background:#fff;box-shadow:0 22px 60px rgb(52 31 24 / 24%)}.termination-warning{display:grid;width:42px;height:42px;place-items:center;border-radius:50%;background:#fde8e6;color:var(--error-text);font-size:22px;font-weight:900}.termination-modal-copy{display:grid;gap:5px}.termination-modal-copy .eyebrow{margin:0;color:var(--error-text)}.termination-modal-copy h2{margin:0;font-size:22px}.termination-modal-copy>p:last-child{margin:0;color:var(--muted);font-size:14px;line-height:1.6}.termination-modal ul{display:grid;gap:7px;margin:0;padding:13px 15px 13px 32px;border-radius:10px;background:#faf7f2;color:var(--muted);font-size:13px;line-height:1.5}.termination-modal-error{margin:0;padding:10px 12px;border-radius:8px;background:#fff0ee;color:var(--error-text);font-size:12px;font-weight:700}.termination-modal-actions{display:grid;grid-template-columns:1fr 1fr;gap:9px}.termination-modal-actions button{min-height:44px;border:1px solid var(--border);border-radius:9px;background:white;font-weight:800}.termination-modal-actions button:last-child{border-color:#b94e43;background:#b94e43;color:white}.termination-modal-actions button:disabled{cursor:not-allowed;opacity:.55}
@media (max-width:850px) { .staff-layout { grid-template-columns:1fr; }.staff-detail { position:static; }.table-head { display:none; }.reservation-table > button { grid-template-columns:1fr 1fr; }.reservation-table > button :deep(.status) { justify-self:end; }.termination-panel{align-items:stretch;flex-direction:column}.termination-action{justify-items:stretch}.termination-action p{text-align:left} }
</style>
