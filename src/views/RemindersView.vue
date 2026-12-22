<script setup lang="ts">
import { computed, reactive } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { medications, reminders } from '../data/mockData'
import WebPushSettings from '../components/WebPushSettings.vue'

const route=useRoute();const router=useRouter()
const editing=computed(()=>route.name==='reminder-new'||route.name==='reminder-edit')
const sourceReminder=reminders.find((item)=>item.id===String(route.params.id))
const sourceMedication=medications.find((item)=>item.id===String(route.query.medicationId))
const form=reactive({profile:sourceReminder?.profile??sourceMedication?.profile??'김하늘',medication:sourceReminder?.medication??sourceMedication?.name??'비타민 D',type:sourceReminder?.type??'MEDICATION_TIME',time:sourceReminder?.time??'20:00',weekdays:[...(sourceReminder?.weekdays??[0,1,2,3,4,5,6])],enabled:sourceReminder?.enabled??true})
const missing=computed(()=>route.name==='reminder-edit'&&!sourceReminder)
const toggle=(day:number)=>form.weekdays=form.weekdays.includes(day)?form.weekdays.filter(v=>v!==day):[...form.weekdays,day]
</script>
<template><main class="page page--narrow"><template v-if="!editing">
  <p class="eyebrow">복약 관리</p>
  <h1 class="page-title">기기 알림 설정</h1>
  <WebPushSettings />
</template><section v-else-if="missing" class="empty-state"><h1>수정할 알림을 찾을 수 없어요</h1><RouterLink class="btn" to="/reminders">알림 목록으로</RouterLink></section><template v-else><p class="eyebrow">복약 알림</p><h1 class="page-title">알림 시간과 대상을 정하세요</h1><form class="panel reminder-form" @submit.prevent="router.push('/reminders')"><div class="field"><label for="reminder-profile">복용 대상</label><select id="reminder-profile" v-model="form.profile" class="select"><option>김하늘</option><option>어머니</option></select></div><div class="field"><label for="reminder-medication">복용약</label><select id="reminder-medication" v-model="form.medication" class="select"><option v-for="item in medications" :key="item.id">{{item.name}}</option></select></div><div class="field"><label for="reminder-type">알림 종류</label><select id="reminder-type" v-model="form.type" class="select"><option value="MEDICATION_TIME">복약 시간</option><option value="DEPLETION">소진 예정</option><option value="EXPIRATION">유통기한</option></select></div><div v-if="form.type==='MEDICATION_TIME'" class="field"><label for="reminder-time">현지 시각</label><input id="reminder-time" v-model="form.time" class="input" type="time" /></div><fieldset><legend>반복 요일</legend><div class="weekdays"><button v-for="(day,i) in ['일','월','화','수','목','금','토']" :key="day" type="button" :class="{active:form.weekdays.includes(i)}" @click="toggle(i)">{{day}}</button></div></fieldset><label class="toggle"><input v-model="form.enabled" type="checkbox" /> 알림 활성화</label><div class="actions"><button class="btn btn--secondary" type="button" @click="router.back()">취소</button><button class="btn">알림 저장</button></div></form></template></main></template>
<style scoped>.reminder-form{display:grid;gap:18px;margin-top:32px}.reminder-form fieldset{margin:0;padding:0;border:0}.reminder-form legend{margin-bottom:8px;font-weight:700}.weekdays{display:grid;grid-template-columns:repeat(7,1fr);gap:6px}.weekdays button{aspect-ratio:1;border:1px solid var(--border);border-radius:8px;background:var(--raised)}.weekdays button.active{background:var(--brand);color:white}.toggle{display:flex;gap:9px}.actions{display:flex;justify-content:flex-end;gap:8px}@media(max-width:560px){.weekdays{gap:3px}}</style>
