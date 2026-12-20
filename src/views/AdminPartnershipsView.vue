<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue'
import { getAdminPartnerships, type AdminPartnershipPage } from '../lib/adminPartnership'
import type { PartnershipStatus } from '../types/contracts'

const statuses: { value:''|PartnershipStatus; label:string }[] = [
  { value:'', label:'전체' }, { value:'PENDING', label:'심사 대기' },
  { value:'APPROVED', label:'승인' }, { value:'REJECTED', label:'반려' },
]
const selectedStatus = ref<''|PartnershipStatus>('PENDING')
const page = ref(0)
const result = ref<AdminPartnershipPage | null>(null)
const loading = ref(false)
const error = ref('')
let request: AbortController | null = null

const statusLabel = (status: PartnershipStatus) => ({ PENDING:'심사 대기', APPROVED:'승인', REJECTED:'반려' })[status]
const formatDate = (value: string) => new Intl.DateTimeFormat('ko-KR', { dateStyle:'medium', timeStyle:'short' }).format(new Date(value))

async function load() {
  request?.abort(); request = new AbortController(); loading.value = true; error.value = ''
  try { result.value = await getAdminPartnerships({ status:selectedStatus.value || undefined, page:page.value, size:20 }, request.signal) }
  catch (caught) { if ((caught as DOMException).name !== 'AbortError') error.value = (caught as Error).message }
  finally { loading.value = false }
}
watch(selectedStatus, () => { page.value = 0; void load() })
watch(page, load)
onMounted(load)
onUnmounted(() => request?.abort())
</script>

<template>
  <main class="page admin-page">
    <div class="page-heading"><div><p class="eyebrow">관리자</p><h1 class="page-title">제휴 신청 관리</h1><p class="page-lead">약국 개설자의 신청 서류를 확인하고 승인 또는 반려하세요.</p></div><span v-if="result" class="total-count">총 {{ result.totalElements }}건</span></div>
    <nav class="status-tabs" aria-label="신청 상태"><button v-for="item in statuses" :key="item.value" type="button" :class="{active:selectedStatus===item.value}" @click="selectedStatus=item.value">{{ item.label }}</button></nav>
    <section v-if="loading" class="empty-state" role="status">제휴 신청을 불러오고 있어요.</section>
    <section v-else-if="error" class="empty-state"><h2>목록을 불러오지 못했어요</h2><p>{{ error }}</p><button class="btn btn--secondary" @click="load">다시 시도</button></section>
    <section v-else-if="!result?.content.length" class="empty-state"><h2>해당 상태의 신청이 없어요</h2><p>다른 상태를 선택해 확인해 보세요.</p></section>
    <section v-else class="application-list" aria-label="제휴 신청 목록">
      <RouterLink v-for="item in result.content" :key="item.id" class="application-card" :class="`application-card--${item.status.toLowerCase()}`" :to="{name:'admin-partnership-detail',params:{id:item.id}}">
        <span class="pharmacy-icon" aria-hidden="true">＋</span>
        <div class="application-main"><div class="application-title"><h2>{{ item.pharmacyName }}</h2><span class="status" :class="`status--${item.status.toLowerCase()}`"><i aria-hidden="true"></i>{{ statusLabel(item.status) }}</span></div><p>{{ item.pharmacyAddress }}</p><div class="application-info"><span><small>개설자</small>{{ item.ownerName }}</span><span><small>신청 일시</small><time :datetime="item.submittedAt">{{ formatDate(item.submittedAt) }}</time></span></div></div>
        <strong class="detail-action">상세 보기 <span aria-hidden="true">→</span></strong>
      </RouterLink>
    </section>
    <nav v-if="result && result.totalPages>1" class="pagination" aria-label="페이지 이동"><button type="button" :disabled="page===0" @click="page--">이전</button><span>{{ page+1 }} / {{ result.totalPages }}</span><button type="button" :disabled="page+1>=result.totalPages" @click="page++">다음</button></nav>
  </main>
</template>

<style scoped>
.admin-page{width:min(1020px,calc(100% - 48px))}.page-heading{display:flex;align-items:end;justify-content:space-between;gap:24px}.total-count{padding:8px 12px;border-radius:999px;background:var(--tinted);font-size:13px;font-weight:800}.status-tabs{display:flex;gap:8px;margin:30px 0 20px;padding-bottom:12px;border-bottom:1px solid var(--border)}.status-tabs button{padding:9px 16px;border:1px solid transparent;border-radius:999px;background:transparent;color:var(--muted);font-weight:700}.status-tabs button.active{border-color:var(--brand);background:var(--brand);color:white}.application-list{display:grid;gap:12px}.application-card{position:relative;display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:18px;overflow:hidden;padding:20px 22px;border:1px solid var(--border);border-radius:16px;background:linear-gradient(135deg,#fff 0%,#fffdf8 100%);box-shadow:0 5px 20px rgb(74 55 20 / 6%);transition:.18s ease}.application-card::before{position:absolute;top:0;bottom:0;left:0;width:4px;background:#d99b28;content:''}.application-card--approved::before{background:#28a47e}.application-card--rejected::before{background:#cf665b}.application-card:hover{border-color:#c8aa63;box-shadow:0 9px 25px rgb(74 55 20 / 10%);transform:translateY(-2px)}.pharmacy-icon{display:grid;width:46px;height:46px;place-items:center;border-radius:13px;background:var(--tinted);color:var(--brand-strong);font-size:25px}.application-main{display:grid;gap:7px}.application-title{display:flex;align-items:center;gap:9px}.application-title h2{margin:0;font-size:18px}.application-card p{margin:0;color:var(--muted);font-size:13px}.application-info{display:flex;gap:24px;margin-top:4px}.application-info>span{display:flex;align-items:center;gap:7px;font-size:12px;font-weight:700}.application-info small{color:var(--muted);font-weight:600}.status{display:inline-flex;align-items:center;gap:6px;padding:5px 9px;border-radius:999px;background:var(--warning);color:var(--warning-text);font-size:11px;font-weight:800}.status i{width:6px;height:6px;border-radius:50%;background:currentColor}.status--approved{background:#dff5e9;color:#187d60}.status--rejected{background:#fde8e6;color:var(--error-text)}.detail-action{display:flex;align-items:center;gap:9px;padding:9px 12px;border-radius:9px;background:var(--tinted);color:var(--brand-strong);font-size:12px;white-space:nowrap}.application-card:hover .detail-action{background:var(--brand);color:white}.pagination{display:flex;align-items:center;justify-content:center;gap:16px;margin-top:24px}.pagination button{padding:8px 14px;border:1px solid var(--border);border-radius:8px;background:white;font-weight:700}.pagination button:disabled{opacity:.4}.pagination span{font-size:13px;font-weight:700}@media(max-width:680px){.admin-page{width:min(100% - 32px,560px)}.page-heading{align-items:start}.application-card{grid-template-columns:auto minmax(0,1fr)}.detail-action{grid-column:2;justify-self:start}.application-info{display:grid;gap:5px}.status-tabs{overflow-x:auto}.status-tabs button{white-space:nowrap}}
</style>
