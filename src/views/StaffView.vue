<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import StatusBadge from '../components/StatusBadge.vue'
import { getStaffPickupReservations, pickupReservationStatusLabel, type PickupReservationStatus, type StaffPickupReservationListItem } from '../lib/pickupReservations'
import { terminateStaffPartnership } from '../lib/staffPartnership'
import { useAuthStore } from '../stores/auth'

const auth = useAuthStore()
const router = useRouter()
const allReservations = ref<StaffPickupReservationListItem[]>([])
const reservations = computed(() => statusFilter.value === 'ALL'
  ? allReservations.value
  : allReservations.value.filter(({ status }) => status === statusFilter.value))
const selectedId = ref<number | null>(null)
const selected = computed(() => reservations.value.find(({ reservationId }) => reservationId === selectedId.value) ?? null)
const loading = ref(false)
const listError = ref('')
const retry = ref(0)
const statusFilter = ref<'ALL' | PickupReservationStatus>('ALL')
const staffFilters: { value:'ALL'|PickupReservationStatus; label:string }[] = [
  { value:'ALL', label:'전체' },
  { value:'PENDING_CONFIRMATION', label:'확인 대기' },
  { value:'CONFIRMED', label:'예약 확정' },
  { value:'COMPLETED', label:'수령 완료' },
  { value:'REJECTED', label:'거절됨' },
  { value:'CANCELLED', label:'예약 취소' },
]
const terminating = ref(false)
const terminationError = ref('')
const terminationModalOpen = ref(false)

function uiStatus(status: PickupReservationStatus) {
  if (status === 'PENDING_CONFIRMATION') return 'pending' as const
  if (status === 'CONFIRMED') return 'confirmed' as const
  if (status === 'COMPLETED') return 'completed' as const
  return 'failed' as const
}
function formatDateTime(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat('ko-KR', {
    month:'long', day:'numeric', weekday:'short', hour:'numeric', minute:'2-digit',
  }).format(date)
}
function filterCount(value:'ALL'|PickupReservationStatus){return value==='ALL'?allReservations.value.length:allReservations.value.filter(({status})=>status===value).length}

watch(retry, async (_value, _previous, onCleanup) => {
  const request = new AbortController()
  onCleanup(() => request.abort())
  loading.value = true
  listError.value = ''
  try {
    const page = await getStaffPickupReservations({ page:0, size:50 }, request.signal)
    if (request.signal.aborted) return
    allReservations.value = page.content
    if (!reservations.value.some(({ reservationId }) => reservationId === selectedId.value)) {
      selectedId.value = reservations.value[0]?.reservationId ?? null
    }
  } catch (caught) {
    if (!request.signal.aborted) listError.value = caught instanceof Error ? caught.message : '예약 목록을 불러오지 못했어요.'
  } finally {
    if (!request.signal.aborted) loading.value = false
  }
}, { immediate:true })

watch(statusFilter,()=>{selectedId.value=reservations.value[0]?.reservationId??null})

function openTerminationModal() { terminationError.value=''; terminationModalOpen.value=true }
function closeTerminationModal() { if (!terminating.value) terminationModalOpen.value=false }
async function terminatePartnership() {
  if (terminating.value) return
  terminating.value=true; terminationError.value=''
  try { await terminateStaffPartnership(); await auth.initialize(true); await router.replace('/mypage') }
  catch (caught) { terminationError.value=caught instanceof Error ? caught.message : '약국 제휴를 해지하지 못했어요.' }
  finally { terminating.value=false }
}
function handleEscape(event:KeyboardEvent) { if(event.key==='Escape'&&terminationModalOpen.value) closeTerminationModal() }
watch(terminationModalOpen,(open)=>{document.body.style.overflow=open?'hidden':''})
onMounted(()=>window.addEventListener('keydown',handleEscape))
onUnmounted(()=>{window.removeEventListener('keydown',handleEscape);document.body.style.overflow=''})
</script>

<template>
  <main class="page">
    <p class="eyebrow">{{ auth.user?.nickname || '약국' }} 담당자</p>
    <h1 class="page-title">예약 업무</h1>
    <p class="page-lead">소속 약국에 접수된 처방전을 확인하고 픽업 가능 여부를 처리하세요.</p>
    <RouterLink class="btn btn--secondary" :to="{ name: 'pickup-chat-rooms' }">예약 채팅</RouterLink>
    <div class="filter-section">
      <div class="filter-heading"><strong>예약 상태</strong><span>상태별로 예약 업무를 확인하세요</span></div>
      <div class="staff-filters" role="group" aria-label="예약 상태 필터">
        <button v-for="item in staffFilters" :key="item.value" :class="{active:statusFilter===item.value}" @click="statusFilter=item.value">
          <span>{{ item.label }}</span><small>{{ filterCount(item.value) }}</small>
        </button>
      </div>
    </div>
    <section v-if="loading" class="empty-state" role="status">소속 약국 예약을 불러오고 있어요.</section>
    <section v-else-if="listError" class="empty-state"><p role="alert">{{ listError }}</p><button class="btn" @click="retry++">다시 시도</button></section>
    <section v-else-if="!reservations.length" class="empty-state"><h2>접수된 예약이 없어요</h2><p>선택한 상태의 예약이 접수되면 이곳에 표시됩니다.</p></section>
    <div v-else class="staff-layout">
      <section class="panel reservation-table">
        <div class="table-head"><strong>예약번호</strong><strong>신청자</strong><strong>방문 시간</strong><strong>상태</strong></div>
        <button v-for="item in reservations" :key="item.reservationId" :class="{selected:selectedId===item.reservationId}" @click="selectedId=item.reservationId">
          <strong>{{ item.reservationNumber }}</strong><span>{{ item.consumerName }}</span><span>{{ formatDateTime(item.pickupAt) }}</span><StatusBadge :status="uiStatus(item.status)" :label="pickupReservationStatusLabel(item.status, item.cancelledBy, 'staff')" />
        </button>
      </section>
      <aside v-if="selected" class="panel staff-detail">
        <StatusBadge :status="uiStatus(selected.status)" :label="pickupReservationStatusLabel(selected.status, selected.cancelledBy, 'staff')" />
        <h2>{{ selected.consumerName }} · {{ selected.reservationNumber }}</h2>
        <p>{{ formatDateTime(selected.pickupAt) }}</p>
        <dl><div><dt>처방전</dt><dd>{{ selected.prescriptionFileName }}</dd></div><div><dt>예약금</dt><dd>{{ selected.paymentAmount.toLocaleString() }}원 · {{ selected.paymentStatus === 'PAID' ? '결제 완료' : selected.paymentStatus }}</dd></div>
          <div v-if="selected.status === 'COMPLETED' && selected.additionalPaymentAmount != null">
            <dt>현장 결제 금액</dt><dd>{{ selected.additionalPaymentAmount.toLocaleString('ko-KR') }}원</dd>
          </div>
        </dl>
        <RouterLink class="btn btn--wide" :to="`/staff/reservations/${selected.reservationId}`">예약 상세 업무</RouterLink>
      </aside>
    </div>
    <section class="panel termination-panel">
      <div><p class="eyebrow">제휴 관리</p><h2>약국 제휴 해지</h2><p>해지하면 담당자 권한과 제휴 약국 표시가 제거됩니다. 기존 신청과 예약 기록은 보존됩니다.</p></div>
      <button type="button" @click="openTerminationModal">약국 제휴 해지</button>
    </section>
    <Teleport to="body"><div v-if="terminationModalOpen" class="termination-modal-backdrop" @click.self="closeTerminationModal"><section class="termination-modal" role="alertdialog" aria-modal="true" aria-labelledby="termination-title"><span class="termination-warning">!</span><div><p class="eyebrow">제휴 해지</p><h2 id="termination-title">약국 제휴를 해지할까요?</h2><p>해지하면 약국 담당자 권한과 제휴 약국 표시가 제거됩니다.</p></div><ul><li>진행 중인 픽업 예약이 있으면 해지할 수 없어요.</li><li>기존 예약 기록은 삭제되지 않아요.</li></ul><p v-if="terminationError" class="termination-modal-error">{{ terminationError }}</p><div class="termination-modal-actions"><button :disabled="terminating" @click="closeTerminationModal">돌아가기</button><button :disabled="terminating" @click="terminatePartnership">{{ terminating?'해지 처리 중...':'제휴 해지' }}</button></div></section></div></Teleport>
  </main>
</template>

<style scoped>
.filter-section{display:flex;align-items:end;justify-content:space-between;gap:24px;margin:30px 0 18px;padding-bottom:14px;border-bottom:1px solid var(--border)}.filter-heading{display:grid;gap:3px;flex:0 0 auto}.filter-heading strong{font-size:15px}.filter-heading span{color:var(--muted);font-size:12px}.staff-filters{display:flex;gap:6px;padding:5px;border:1px solid var(--border);border-radius:13px;background:#f3ecde;overflow-x:auto}.staff-filters button{display:flex;align-items:center;gap:7px;min-height:40px;padding:0 13px;border:0;border-radius:9px;background:transparent;color:var(--muted);font-weight:800;white-space:nowrap;transition:background .2s,color .2s,box-shadow .2s}.staff-filters button small{display:grid;min-width:21px;height:21px;place-items:center;padding:0 6px;border-radius:999px;background:rgb(255 255 255 / 65%);color:var(--muted);font-size:11px}.staff-filters button:hover{background:rgb(255 255 255 / 65%);color:var(--text)}.staff-filters button.active{background:var(--brand);color:white;box-shadow:0 3px 10px rgb(72 48 31 / 18%)}.staff-filters button.active small{background:rgb(255 255 255 / 20%);color:white}
.staff-layout{display:grid;grid-template-columns:minmax(0,1fr) minmax(300px,360px);align-items:start;gap:20px}.reservation-table{padding:0;overflow:hidden;border-radius:14px}.table-head,.reservation-table>button{display:grid;grid-template-columns:repeat(2,minmax(0,1fr)) minmax(140px,1.2fr) minmax(90px,1fr);align-items:center;gap:12px;width:100%;padding:17px 18px;border:0;border-bottom:1px solid var(--border);background:transparent;text-align:left}.table-head{background:#f6eddc;color:var(--muted);font-size:12px}.reservation-table>button:last-child{border-bottom:0}.reservation-table>button:hover{background:#fbf6ec}.reservation-table>button.selected{background:#f0e8dc;box-shadow:inset 4px 0 0 var(--brand)}.staff-detail{position:sticky;top:96px;display:grid;gap:15px;border-radius:14px;box-shadow:0 10px 28px rgb(63 43 28 / 8%)}.staff-detail h2,.staff-detail p{margin:0}.staff-detail>p{color:var(--muted)}.staff-detail dl{display:grid;gap:12px;margin:0;padding:14px 0;border-top:1px solid var(--border);border-bottom:1px solid var(--border)}.staff-detail dl div{display:flex;justify-content:space-between;gap:15px}.staff-detail dt{color:var(--muted)}.staff-detail dd{margin:0;font-weight:700;text-align:right}
.termination-panel{display:flex;align-items:center;justify-content:space-between;gap:28px;margin-top:28px;border-color:#e6c5bf;background:#fffafa}.termination-panel h2{margin:2px 0 7px}.termination-panel>div>p:last-child{margin:0;color:var(--muted)}.termination-panel>button{min-height:42px;padding:0 16px;border:1px solid #cf665b;border-radius:8px;background:white;color:var(--error-text);font-weight:800}.termination-modal-backdrop{position:fixed;z-index:1000;inset:0;display:grid;place-items:center;padding:20px;background:rgb(35 28 20 / 48%);backdrop-filter:blur(3px)}.termination-modal{display:grid;width:min(100%,440px);gap:16px;padding:26px;border:1px solid #e4c1bc;border-radius:18px;background:#fff}.termination-warning{display:grid;width:42px;height:42px;place-items:center;border-radius:50%;background:#fde8e6;color:var(--error-text);font-size:22px;font-weight:900}.termination-modal h2,.termination-modal p{margin:0}.termination-modal ul{margin:0;padding:13px 15px 13px 32px;background:#faf7f2}.termination-modal-error{color:var(--error-text)!important}.termination-modal-actions{display:grid;grid-template-columns:1fr 1fr;gap:9px}.termination-modal-actions button{min-height:44px;border:1px solid var(--border);border-radius:9px;background:white;font-weight:800}.termination-modal-actions button:last-child{background:#b94e43;color:white}
@media(max-width:850px){.filter-section{align-items:stretch;flex-direction:column;gap:10px}.staff-filters{width:100%}.staff-layout{grid-template-columns:1fr}.staff-detail{position:static}.table-head{display:none}.reservation-table>button{grid-template-columns:1fr 1fr}.termination-panel{align-items:stretch;flex-direction:column}}
</style>
