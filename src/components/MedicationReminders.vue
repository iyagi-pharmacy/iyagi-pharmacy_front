<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { createMedicationReminder, getMedicationReminders, MedicationApiError } from '../lib/medicationProfiles'
import type { MedicationReminder } from '../types/contracts'

const props = defineProps<{ medicationId: number }>()
const dayLabels = ['월', '화', '수', '목', '금', '토', '일']
const days = dayLabels.map((label, index) => ({ label, value: index + 1 }))
const request = new AbortController()
const reminders = ref<MedicationReminder[]>([])
const localTime = ref('')
const weekdays = ref<number[]>([])
const allDays = computed(() => weekdays.value.length === days.length)
const loading = ref(false)
const saving = ref(false)
const listError = ref('')
const saveError = ref('')

function toggleDay(day: number) {
  weekdays.value = weekdays.value.includes(day)
    ? weekdays.value.filter((value) => value !== day)
    : [...weekdays.value, day]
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
    }).format(instant)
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

async function saveReminder() {
  if (saving.value || loading.value) return
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(localTime.value) || !weekdays.value.length) {
    saveError.value = '알림 시각을 입력하고 요일을 하나 이상 선택해 주세요.'
    return
  }

  saving.value = true
  saveError.value = ''
  try {
    const created = await createMedicationReminder(props.medicationId, {
      localTime: localTime.value,
      weekdays: [...weekdays.value].sort((first, second) => first - second),
    }, request.signal)
    if (request.signal.aborted) return
    reminders.value = [...reminders.value.filter(({ reminderId }) => reminderId !== created.reminderId), created]
    localTime.value = ''
    weekdays.value = []
    await loadReminders()
  } catch (error) {
    if (request.signal.aborted) return
    saveError.value = error instanceof MedicationApiError && error.code === 'COMMON_001'
      ? '알림 시각과 반복 요일을 확인해 주세요.'
      : error instanceof Error ? error.message : '복약 알림을 등록하지 못했어요.'
  } finally {
    saving.value = false
  }
}

onMounted(loadReminders)
onUnmounted(() => request.abort())
</script>

<template>
  <section class="panel medication-reminders" aria-labelledby="medication-reminders-title">
    <h2 id="medication-reminders-title">복약 알림</h2>
    <p v-if="loading" role="status">복약 알림을 불러오는 중이에요.</p>
    <div v-if="listError" class="reminder-list-error">
      <p role="alert">{{ listError }}</p>
      <button class="btn btn--secondary" type="button" @click="loadReminders">다시 불러오기</button>
    </div>
    <p v-if="!loading && !listError && !reminders.length" class="helper">등록된 복약 알림이 없어요.</p>
    <ul v-if="reminders.length" class="reminder-list">
      <li v-for="reminder in reminders" :key="reminder.reminderId">
        <div><strong>{{ reminder.localTime }}</strong> <span>{{ formatDays(reminder.weekdays) }}</span></div>
        <span class="reminder-status">{{ reminder.active ? '활성' : '비활성' }}</span>
        <p>{{ reminder.nextTriggerAt ? `다음 알림 ${formatNext(reminder)} · ${reminder.timeZone}` : '예정된 알림 없음' }}</p>
      </li>
    </ul>
    <form class="reminder-form" novalidate @submit.prevent="saveReminder">
      <h3>알림 추가</h3>
      <fieldset :disabled="saving">
        <div class="field reminder-time">
          <label for="medication-reminder-time">알림 시각</label>
          <input id="medication-reminder-time" v-model="localTime" class="input" type="time" required />
          <p class="helper">한국 표준시 기준</p>
        </div>
        <fieldset class="field">
          <legend>반복 요일</legend>
          <div class="weekday-buttons">
            <button v-for="day in days" :key="day.value" type="button" :aria-pressed="weekdays.includes(day.value)" @click="toggleDay(day.value)">{{ day.label }}</button>
            <button type="button" :aria-pressed="allDays" @click="weekdays = allDays ? [] : days.map(({ value }) => value)">매일</button>
          </div>
        </fieldset>
        <p v-if="saveError" class="reminder-error" role="alert">{{ saveError }}</p>
        <button class="btn" type="submit" :disabled="loading">{{ saving ? '저장 중…' : '알림 등록' }}</button>
      </fieldset>
    </form>
  </section>
</template>

<style scoped>
.medication-reminders { margin-top: 20px; }
.medication-reminders h2, .reminder-form h3 { margin: 0 0 12px; }
.reminder-list { display: grid; gap: 8px; margin: 0; padding: 0; list-style: none; }
.reminder-list li { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 4px 12px; padding: 12px; border: 1px solid var(--border); border-radius: 8px; }
.reminder-list li strong { margin-inline-end: 6px; }
.reminder-list p { grid-column: 1 / -1; margin: 0; color: var(--muted); font-size: 13px; }
.reminder-status { color: var(--muted); font-size: 13px; }
.reminder-form { margin-top: 18px; padding-top: 16px; border-top: 1px solid var(--border); }
.reminder-form fieldset { display: grid; gap: 12px; min-width: 0; margin: 0; padding: 0; border: 0; }
.reminder-form legend { margin-bottom: 8px; padding: 0; font-weight: 700; font-size: 14px; }
.reminder-time { max-width: 240px; }
.weekday-buttons { display: flex; gap: 6px; flex-wrap: wrap; }
.weekday-buttons button { min-height: 42px; min-width: 42px; padding: 0 8px; border: 1px solid var(--border); border-radius: 8px; background: var(--raised); }
.weekday-buttons button[aria-pressed='true'] { border-color: var(--brand); background: var(--brand); color: white; }
.reminder-form .btn { justify-self: end; }
.reminder-error, .reminder-list-error p { margin: 0; color: var(--error-text); }
.reminder-list-error { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
</style>
