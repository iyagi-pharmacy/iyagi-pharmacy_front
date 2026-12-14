<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import FilePicker from '../components/FilePicker.vue'
import { pharmacies } from '../data/mockData'
import { useAuthStore } from '../stores/auth'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const pharmacy = computed(() => {
  const id = String(route.params.pharmacyId ?? '1')
  const selection = router.options.history.state.mapPickup
  if (
    selection && typeof selection === 'object' && !Array.isArray(selection) &&
    typeof selection.id === 'number' && String(selection.id) === id &&
    typeof selection.name === 'string' && selection.userId === auth.user?.id
  ) {
    return { name: selection.name, partner: true }
  }
  return pharmacies.find((item) => item.id === id)
})
const prescription = ref<File | null>(null)
const pickupAt = ref('2026-12-09T17:30')
const memo = ref('')
const error = ref('')
const paymentFailed = ref(false)

const onFile = (file: File | null) => { prescription.value = file }
const submit = () => {
  if (!pharmacy.value?.partner) { error.value = '픽업 가능한 제휴 약국을 다시 선택해 주세요.'; return }
  if (!prescription.value || !pickupAt.value) { error.value = '처방전과 픽업 시간을 모두 입력해 주세요.'; return }
  if (paymentFailed.value) { error.value = '테스트 결제에 실패했습니다. 입력 내용은 유지되니 다시 시도해 주세요.'; paymentFailed.value = false; return }
  router.push('/reservations/DL-1203')
}
</script>

<template>
  <main class="page page--narrow">
    <section v-if="!pharmacy" class="empty-state"><h1>약국 정보를 찾을 수 없어요</h1><p>약국 목록에서 픽업할 약국을 다시 선택해 주세요.</p><RouterLink class="btn" to="/pharmacies">약국 목록으로</RouterLink></section>
    <template v-else><p class="eyebrow">{{ pharmacy.name }} 픽업 예약</p><h1 class="page-title">처방약 픽업을 신청하세요</h1><p class="page-lead">전자처방전 한 개와 방문 가능한 시간을 등록해 주세요.</p>
    <form class="pickup-form" @submit.prevent="submit">
      <section class="panel stack">
        <h2 class="section-title">예약 정보</h2>
        <div class="field"><label for="prescription">전자처방전</label><FilePicker id="prescription" accept="image/*,.pdf" hint="이미지 또는 PDF 파일 한 개" @change="onFile" /><p class="helper">선택한 파일은 신청을 완료하기 전까지 유지됩니다.</p></div>
        <div class="field"><label for="pickup-at">픽업 예정 시각</label><input id="pickup-at" v-model="pickupAt" class="input" type="datetime-local" /></div>
        <div class="field"><label for="memo">추가 요청 메모</label><textarea id="memo" v-model="memo" class="textarea" placeholder="예: 덴탈 마스크 1개 추가 요청"></textarea></div>
      </section>
      <aside class="panel summary">
        <h2 class="section-title">결제 정보</h2><div class="summary-row"><span>테스트 예약금</span><strong>5,000원</strong></div><div class="summary-row"><span>약국</span><strong>{{ pharmacy.name }}</strong></div>
        <label class="test-fail"><input v-model="paymentFailed" type="checkbox" /> 결제 실패 상태 테스트</label>
        <p v-if="error" class="form-error" role="alert">{{ error }}</p><button class="btn btn--wide" type="submit">테스트 결제 후 신청</button>
      </aside>
    </form></template>
  </main>
</template>

<style scoped>
.pickup-form { display:grid; grid-template-columns:1fr 320px; align-items:start; gap:24px; margin-top:40px; }
.summary { position:sticky; top:96px; display:grid; gap:16px; }
.summary-row { display:flex; justify-content:space-between; gap:20px; min-width:0; padding-bottom:14px; border-bottom:1px solid var(--border); }.summary-row span,.summary-row strong { min-width:0; }
.test-fail { display:flex; align-items:flex-start; gap:8px; color:var(--muted); font-size:13px; }
.form-error { margin:0; padding:12px; border-radius:8px; background:var(--error); color:var(--error-text); font-size:13px; font-weight:600; }
@media (max-width:720px) { .pickup-form { grid-template-columns:1fr; } .summary { position:static; } }
</style>
