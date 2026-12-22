<script lang="ts">
interface Drug {
  productId: number
  name: string
  manufacturer: string | null
  dosageForm: string | null
  strength: string | null
}

export type DrugPair = [Drug | null, Drug | null]
</script>

<script setup lang="ts">
import { nextTick, onUnmounted, ref } from 'vue'

const pair = defineModel<DrugPair>({ required: true })
const dialog = ref<HTMLDialogElement>()
const field = ref<HTMLInputElement>()
const slot = ref<0 | 1>(0)
const query = ref('')
const items = ref<Drug[]>([])
const nextPage = ref<number>()
const loading = ref(false)
const notice = ref('')
let request: AbortController | undefined

function details(drug: Drug) {
  return [drug.manufacturer, drug.dosageForm, drug.strength].filter(Boolean).join(' · ')
}

// 검색어 변경이나 창 닫기 이후 도착한 응답이 다음 검색 결과를 덮지 않도록 한다.
function resetSearch() {
  request?.abort()
  items.value = []
  nextPage.value = undefined
  notice.value = ''
  loading.value = false
}

async function open(index: 0 | 1) {
  resetSearch()
  slot.value = index
  query.value = ''
  await nextTick()
  dialog.value?.showModal()
  field.value?.focus()
}

async function search(page = 0) {
  const name = query.value.trim()
  if (!name || loading.value) return
  if (!page) resetSearch()
  const controller = new AbortController()
  request = controller
  loading.value = true
  notice.value = ''
  try {
    const params = new URLSearchParams({ query: name, page: String(page) })
    const response = await fetch('/api/v1/drugs?' + params, {
      credentials: 'include',
      signal: controller.signal,
    })
    if (!response.ok) throw new Error()
    const { data } = await response.json()
    if (controller.signal.aborted) return
    items.value.push(...data.items)
    nextPage.value = data.hasNext ? page + 1 : undefined
    if (!items.value.length) notice.value = '검색 결과가 없어요. 다른 품목명으로 검색해 주세요.'
  } catch {
    if (!controller.signal.aborted) notice.value = '검색하지 못했어요. 다시 시도해 주세요.'
  } finally {
    if (!controller.signal.aborted) loading.value = false
  }
}
onUnmounted(() => request?.abort())

// 교체할 품목을 확정할 때만 반영한다. 이름이 같아도 서로 다른 품목 ID는 허용한다.
function update(index: 0 | 1, drug: Drug | null) {
  if (drug && pair.value.some((item) => item?.productId === drug.productId)) return
  pair.value = index === 0 ? [drug, pair.value[1]] : [pair.value[0], drug]
  if (drug) dialog.value?.close()
}
</script>

<template>
  <section class="picker" aria-label="병용 확인 의약품">
    <div v-for="index in [0, 1] as const" :key="index" class="row">
      <span class="number">{{ index + 1 }}</span>
      <div v-if="pair[index]" class="info">
        <strong>{{ pair[index].name }}</strong>
        <small>{{ details(pair[index]) }}</small>
      </div>
      <button
        type="button"
        :aria-label="index + 1 + '번 약 ' + (pair[index] ? '교체' : '검색')"
        @click="open(index)"
      >
        {{ pair[index] ? '교체' : '의약품 검색' }}
      </button>
      <button
        v-if="pair[index]"
        type="button"
        :aria-label="index + 1 + '번 약 삭제'"
        @click="update(index, null)"
      >
        삭제
      </button>
    </div>
    <dialog ref="dialog" aria-labelledby="drug-search-title" @close="resetSearch">
      <header>
        <strong id="drug-search-title">{{ slot + 1 }}번 의약품 선택</strong>
        <button type="button" @click="dialog?.close()">닫기</button>
      </header>
      <form @submit.prevent="search()">
        <input
          ref="field"
          v-model="query"
          type="search"
          aria-label="품목명"
          placeholder="품목명을 입력하세요"
          maxlength="768"
          @input="resetSearch"
        />
        <button class="search" :disabled="!query.trim() || loading">검색</button>
      </form>
      <p v-if="loading || notice" role="status">{{ loading ? '검색 중이에요.' : notice }}</p>
      <button
        v-for="drug in items"
        :key="drug.productId"
        class="result"
        type="button"
        :disabled="pair.some((item) => item?.productId === drug.productId)"
        @click="update(slot, drug)"
      >
        <strong>{{ drug.name }}</strong>
        <small>{{ details(drug) }}</small>
        <span>이미 선택한 약</span>
      </button>
      <button
        v-if="nextPage !== undefined"
        type="button"
        :disabled="loading"
        @click="search(nextPage)"
      >
        더 보기
      </button>
    </dialog>
  </section>
</template>

<style scoped>
.picker,
dialog {
  padding: 16px;
  border: 1px solid var(--border);
  border-radius: 14px;
  background: var(--raised);
  color: inherit;
}
dialog {
  margin: auto;
  width: min(460px, 92vw);
  max-height: 75dvh;
}
dialog::backdrop {
  background: rgb(0 0 0 / 35%);
}
.row,
header,
form {
  display: flex;
  align-items: center;
  gap: 8px;
}
header {
  justify-content: space-between;
}
.row + .row,
form {
  margin-top: 12px;
}
.number,
.result span {
  color: var(--brand);
  font-weight: 700;
}
.info,
input {
  flex: 1;
  min-width: 0;
}
.info,
.result {
  overflow-wrap: anywhere;
}
button,
input {
  border: 1px solid var(--border);
  background: var(--raised);
  border-radius: 8px;
  padding: 10px;
  color: inherit;
}
button {
  font-weight: 600;
}
.search {
  background: var(--brand);
  color: white;
}
button:disabled {
  opacity: 0.65;
  cursor: not-allowed;
}
.result {
  display: block;
  width: 100%;
  margin-top: 8px;
  text-align: left;
}
.result:enabled:hover {
  background: var(--tinted);
}
.result:enabled span {
  display: none;
}
small {
  display: block;
  color: var(--muted);
  font-weight: 400;
}
</style>
