<script setup lang="ts">
import { computed, ref } from 'vue'

const props = withDefaults(defineProps<{ id: string; accept?: string; hint?: string; initialName?: string }>(), {
  accept: undefined,
  hint: '파일 한 개를 선택할 수 있어요.',
  initialName: '',
})
const emit = defineEmits<{ change: [file: File | null] }>()
const input = ref<HTMLInputElement | null>(null)
const file = ref<File | null>(null)
const fileName = computed(() => file.value?.name ?? props.initialName)

const openPicker = () => input.value?.click()
const onChange = (event: Event) => {
  file.value = (event.target as HTMLInputElement).files?.[0] ?? null
  emit('change', file.value)
}
const clear = () => {
  file.value = null
  if (input.value) input.value.value = ''
  emit('change', null)
}

// 부모가 파일을 거부하면 선택기 표시도 마지막 승인 파일로 되돌릴 수 있게 한다.
const restore = (approvedFile: File | null) => {
  file.value = approvedFile
  if (input.value) input.value.value = ''
}

defineExpose({ restore })
</script>

<template>
  <div class="file-picker" :class="{ 'file-picker--selected': fileName }">
    <input :id="id" ref="input" class="file-native" type="file" :accept="accept" @change="onChange" />
    <button class="file-main" type="button" @click="openPicker">
      <span class="file-icon" aria-hidden="true">＋</span>
      <span class="file-copy"><strong>{{ fileName || '파일 선택' }}</strong><small>{{ fileName ? '다른 파일로 교체할 수 있어요.' : hint }}</small></span>
      <span class="file-action">{{ fileName ? '교체' : '찾아보기' }}</span>
    </button>
    <button v-if="fileName" class="file-remove" type="button" :aria-label="`${fileName} 삭제`" @click="clear">삭제</button>
  </div>
</template>

<style scoped>
.file-picker { position: relative; display: grid; grid-template-columns: minmax(0,1fr); min-width: 0; }
.file-native { position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none; }
.file-main { display: grid; grid-template-columns: 38px minmax(0,1fr) auto; align-items: center; gap: 12px; width: 100%; min-width: 0; height: 72px; padding: 10px 12px; border: 1px dashed var(--border); border-radius: 10px; background: var(--raised); text-align: left; }
.file-main:hover { border-color: var(--brand); background: #fffbf1; }
.file-icon { display: grid; width: 38px; height: 38px; place-items: center; border-radius: 9px; background: var(--tinted); color: var(--brand); font-size: 22px; }
.file-copy { display: grid; min-width: 0; gap: 2px; }
.file-copy strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.file-copy small { overflow: hidden; color: var(--muted); font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }
.file-action { padding: 7px 10px; border-radius: 7px; background: var(--brand); color: white; font-size: 12px; font-weight: 700; }
.file-remove { position: absolute; z-index: 2; top: 50%; right: 12px; padding: 7px 9px; border: 0; border-radius: 7px; background: #fff1ef; color: var(--error-text); font-size: 12px; font-weight: 700; transform: translateY(-50%); }
.file-remove:hover { background: #fde1dd; }
.file-picker--selected .file-main { padding-right: 74px; border-style: solid; border-color: var(--success-text); }
@media (max-width: 420px) {
  .file-main { grid-template-columns: 34px minmax(0,1fr); height: auto; min-height: 72px; }
  .file-picker--selected .file-main { padding-right: 12px; padding-bottom: 52px; }
  .file-icon { width: 34px; height: 34px; }
  .file-action { grid-column: 1 / -1; width: 100%; text-align: center; }
  .file-remove { top: auto; right: 12px; bottom: 10px; width: calc(50% - 18px); transform: none; }
  .file-picker--selected .file-action { width: calc(50% - 6px); text-align: center; }
}
</style>
