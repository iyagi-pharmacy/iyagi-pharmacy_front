<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import { createMedicationReminder, deleteMedicationReminder, getMedicationReminders, MedicationApiError, updateMedicationReminder } from '../lib/medicationProfiles'
import type { MedicationReminder } from '../types/contracts'

const props = defineProps<{ medicationId: number }>()
const dayLabels = ['월', '화', '수', '목', '금', '토', '일']
const days = dayLabels.map((label, index) => ({ label, value: index + 1 }))
const request = new AbortController()
const reminders = ref<MedicationReminder[]>([])
const draft = ref({ localTime: '', weekdays: [] as number[] })
const editing = ref<MedicationReminder | null>(null)
const form = computed(() => editing.value ?? draft.value)
const timeInput = ref<HTMLInputElement>()
const removing = ref<MedicationReminder | null>(null)
const confirmDialog = ref<HTMLDialogElement>()
const deleteError = ref('')
const deleting = ref(false)
const allDays = computed(() => form.value.weekdays.length === days.length)
const loading = ref(false)
const saving = ref(false)
const busy = computed(() => saving.value || deleting.value || loading.value)
const listError = ref('')
const saveError = ref('')

function toggleDay(day: number) {
  form.value.weekdays = form.value.weekdays.includes(day)
    ? form.value.weekdays.filter((value) => value !== day)
    : [...form.value.weekdays, day]
}

function formatDays(values: number[]) {
  return values.length === 7 ? '매일' : days.filter(({ value }) => values.includes(value)).map(({ label }) => label).join(' · ')
}

function formatNext(reminder: MedicationReminder) {
  if (!reminder.nextTriggerAt) return '예정된 알림 없음'
  const instant = new Date(reminder.nextTriggerAt)
  if (Number.isNaN(instant.getTime())) return '다음 알림 시각을 확인할 수 없어요.'
  try {
    return new Intl.DateTimeFormat('ko-KR', {
      timeZone: reminder.timeZone, dateStyle: 'medium', timeStyle: 'short',
    }).formatToParts(instant).map(({ type, value }) => {
      if (type !== 'dayPeriod') return value
      return value === 'AM' ? '오전' : value === 'PM' ? '오후' : value
    }).join('')
  } catch {
    return '다음 알림 시각을 확인할 수 없어요.'
  }
}

async function loadReminders() {
  loading.value = true
  listError.value = ''
  try {
    const result = await getMedicationReminders(props.medicationId, request.signal)
    if (!request.signal.aborted) reminders.value = result
  } catch (error) {
    if (!request.signal.aborted) listError.value = error instanceof Error ? error.message : '복약 알림을 불러오지 못했어요.'
  } finally {
    loading.value = false
  }
}

async function startEdit(reminder: MedicationReminder) {
  editing.value = { ...reminder, weekdays: [...reminder.weekdays] }
  saveError.value = ''
  await nextTick()
  timeInput.value?.focus()
}

function cancelEdit() {
  editing.value = null
  saveError.value = ''
}

function askDelete(reminder: MedicationReminder) {
  removing.value = reminder
  deleteError.value = ''
  confirmDialog.value?.showModal()
}

async function removeReminder() {
  if (!removing.value || deleting.value) return
  const id = removing.value.reminderId
  deleting.value = true
  deleteError.value = ''
  try {
    await deleteMedicationReminder(id, request.signal)
    if (request.signal.aborted) return
    reminders.value = reminders.value.filter(item => item.reminderId !== id)
    confirmDialog.value?.close()
  } catch (error) {
    if (!request.signal.aborted) deleteError.value = error instanceof MedicationApiError
      ? error.message : '삭제하지 못했어요. 다시 시도해 주세요.'
  } finally {
    deleting.value = false
  }
}

async function saveReminder() {
  if (saving.value || loading.value) return
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(form.value.localTime) || !form.value.weekdays.length) {
    saveError.value = '알림 시각을 입력하고 요일을 하나 이상 선택해 주세요.'
    return
  }

  saving.value = true
  saveError.value = ''
  try {
    const schedule = {
      localTime: form.value.localTime,
      weekdays: [...form.value.weekdays].sort((first, second) => first - second),
    }
    const saved = editing.value
      ? await updateMedicationReminder(editing.value.reminderId, { ...schedule, active: editing.value.active }, request.signal)
      : await createMedicationReminder(props.medicationId, schedule, request.signal)
    if (request.signal.aborted) return
    reminders.value = [...reminders.value.filter(item => item.reminderId !== saved.reminderId), saved]
    if (editing.value) cancelEdit()
    else draft.value = { localTime: '', weekdays: [] }
    await loadReminders()
  } catch (error) {
    if (request.signal.aborted) return
    saveError.value = error instanceof MedicationApiError && error.code === 'COMMON_001'
      ? '알림 시각과 반복 요일을 확인해 주세요.'
      : error instanceof MedicationApiError ? error.message : '복약 알림을 저장하지 못했어요.'
  } finally {
    saving.value = false
  }
}

onMounted(loadReminders)
onUnmounted(() => request.abort())
</script>

<template>
  <section class="panel medication-reminders" aria-labelledby="medication-reminders-title">
    <h2 id="medication-reminders-title">복약 알림 <span v-if="reminders.length" class="count">{{ reminders.length }}개</span></h2>
    <p v-if="loading" role="status">복약 알림을 불러오는 중이에요.</p>
    <div v-if="listError" class="reminder-list-error">
      <p role="alert">{{ listError }}</p>
      <button class="btn btn--secondary" type="button" :disabled="busy" @click="loadReminders">다시 불러오기</button>
    </div>
    <p v-if="!loading && !listError && !reminders.length" class="helper">등록된 복약 알림이 없어요.</p>
    <ul v-if="reminders.length" class="reminder-list">
      <li v-for="reminder in reminders" :key="reminder.reminderId" :class="{ selected: editing?.reminderId === reminder.reminderId }">
        <div class="schedule">
          <div class="time-row">
            <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
              <circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.5 2" />
            </svg>
            <strong>{{ reminder.localTime }}</strong>
            <span class="status" :class="{ active: reminder.active }">{{ reminder.active ? '활성' : '비활성' }}</span>
          </div>
          <span class="repeat">{{ formatDays(reminder.weekdays) }}</span>
          <p class="helper">{{ reminder.nextTriggerAt ? `다음 알림 ${formatNext(reminder)} · ${reminder.timeZone}` : '예정된 알림 없음' }}</p>
        </div>
        <div class="actions">
          <button class="edit" type="button" :disabled="busy || !!editing" :aria-label="`${reminder.localTime} 알림 수정`" @click="startEdit(reminder)">
            {{ editing?.reminderId === reminder.reminderId ? '수정 중' : '수정' }}
          </button>
          <button class="delete" type="button" :disabled="busy || !!editing" :aria-label="`${reminder.localTime} 알림 삭제`" @click="askDelete(reminder)">삭제</button>
        </div>
      </li>
    </ul>
    <form class="reminder-form" novalidate @submit.prevent="saveReminder">
      <h3>{{ editing ? '알림 수정' : '알림 추가' }}</h3>
      <fieldset :disabled="busy">
        <div class="field reminder-time">
          <label for="medication-reminder-time">알림 시각</label>
          <input id="medication-reminder-time" ref="timeInput" v-model="form.localTime" class="input" type="time" required />
          <p class="helper">{{ editing?.timeZone && editing.timeZone !== 'Asia/Seoul' ? editing.timeZone : '한국 표준시' }} 기준</p>
        </div>
        <fieldset class="field">
          <legend>반복 요일</legend>
          <div class="weekday-buttons">
            <button v-for="day in days" :key="day.value" type="button" :aria-pressed="form.weekdays.includes(day.value)" @click="toggleDay(day.value)">{{ day.label }}</button>
            <button type="button" :aria-pressed="allDays" @click="form.weekdays = allDays ? [] : days.map(({ value }) => value)">매일</button>
          </div>
        </fieldset>
        <label v-if="editing" class="toggle"><input v-model="editing.active" type="checkbox" /> 알림 활성화</label>
        <p v-if="saveError" class="reminder-error" role="alert">{{ saveError }}</p>
        <div class="actions">
          <button v-if="editing" class="btn btn--secondary" type="button" @click="cancelEdit">취소</button>
          <button class="btn" type="submit">{{ saving ? '저장 중…' : editing ? '변경 저장' : '알림 등록' }}</button>
        </div>
      </fieldset>
    </form>
    <dialog ref="confirmDialog" aria-labelledby="delete-title" @cancel="deleting && $event.preventDefault()" @close="removing = null">
      <h3 id="delete-title">이 알림을 삭제할까요?</h3>
      <p v-if="removing">{{ removing.localTime }} · {{ formatDays(removing.weekdays) }}</p>
      <p class="helper">이 알림과 발송 기록이 삭제됩니다. 다른 알림은 그대로 유지돼요.</p>
      <p v-if="deleteError" class="reminder-error" role="alert">{{ deleteError }}</p>
      <div class="actions">
        <button autofocus type="button" class="btn btn--secondary" :disabled="deleting" @click="confirmDialog?.close()">취소</button>
        <button type="button" class="btn confirm" :disabled="deleting" @click="removeReminder">{{ deleting ? '삭제 중…' : '알림 삭제' }}</button>
      </div>
    </dialog>
  </section>
</template>

<style scoped>
.medication-reminders { margin-top: 20px; }
h2, h3, .time-row, .actions, .toggle { display: flex; align-items: center; gap: 10px; }
h2, h3 { margin: 0 0 16px; letter-spacing: -.03em; }
h2 { font-size: 22px; }
.count, .status { padding: 4px 10px; border-radius: 20px; background: var(--tinted); color: var(--muted); font-size: 13px; font-weight: 700; }
.status.active { background: var(--success); color: var(--success-text); }
.status::before { content: ''; display: inline-block; width: 6px; height: 6px; margin: 0 6px 2px 0; border-radius: 50%; background: currentColor; }
.reminder-list { display: grid; gap: 12px; margin: 0; padding: 0; list-style: none; }
.reminder-list li { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; padding: 18px; border: 1px solid var(--border); border-radius: 14px; }
.reminder-list li.selected { border-color: var(--brand); background: var(--page); }
.schedule { display: grid; gap: 6px; }
.time-row strong { font-size: 28px; font-variant-numeric: tabular-nums; line-height: 1.2; letter-spacing: -.03em; }
.repeat { justify-self: start; padding: 3px 10px; border-radius: 8px; background: var(--page); color: var(--pending-text); font-size: 14px; font-weight: 700; }
.helper { margin: 0; color: var(--muted); font-size: 13px; }
.actions { justify-content: flex-end; margin-left: auto; }
.edit, .delete { padding: 0 16px; min-height: 42px; border-radius: 10px; border: 0; font-size: 14px; font-weight: 700; }
.edit { color: var(--brand); background: var(--tinted); }
.delete { color: var(--error-text); background: var(--error); }
.edit:hover, .delete:hover { box-shadow: inset 0 0 0 1px currentColor; }
.reminder-form { margin-top: 20px; padding: 20px; background: var(--page); border-radius: 14px; }
.reminder-form fieldset { display: grid; gap: 12px; min-width: 0; margin: 0; padding: 0; border: 0; }
.reminder-form legend { margin-bottom: 8px; padding: 0; font-weight: 700; font-size: 14px; }
.reminder-time { max-width: 240px; }
.weekday-buttons { display: grid; grid-template-columns: repeat(7, minmax(0, 48px)) minmax(56px, 72px); gap: 6px; }
.weekday-buttons button { min-height: 44px; padding: 0; border: 1px solid var(--border); border-radius: 10px; background: var(--raised); color: var(--text); }
.weekday-buttons button[aria-pressed='true'] { border-color: var(--brand); background: var(--brand); color: white; }
.reminder-error, .reminder-list-error p { margin: 0; color: var(--error-text); }
.reminder-list-error { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
dialog { width: min(400px, 92vw); padding: 24px; border: 1px solid var(--border); border-radius: 18px; background: var(--raised); color: var(--text); box-shadow: var(--shadow); }
dialog::backdrop { background: rgb(48 34 28 / 45%); }
dialog p { margin: 0 0 10px; }
dialog .actions { margin-top: 22px; }
.confirm { background: var(--error-text); border-color: var(--error-text); }
@media (max-width: 560px) {
  .reminder-form, .reminder-list li { padding: 14px; }
  .weekday-buttons { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .actions { width: 100%; }
  .actions button { flex: 1; padding: 0 8px; }
  .reminder-time { max-width: none; }
}
</style>
