<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import BrandLogo from '../components/BrandLogo.vue'
import FilePicker from '../components/FilePicker.vue'

const route = useRoute()
const router = useRouter()
const step = ref(0)
const provider = computed(() => typeof route.query.provider === 'string' ? route.query.provider : '')
const form = reactive({ loginId:'', password:'', email:'', fullName:'', nickname:'', age:20, gender:'', phone:'', region:'', terms:false, privacy:false, profile:null as File|null })
const steps = ['계정 정보','프로필','연락처','약관 확인']
const error = ref('')
const next = () => {
  error.value = ''
  if (step.value === 0 && (!provider.value && (!form.loginId || !form.password) || !form.email)) error.value = '아이디, 비밀번호와 이메일을 입력해 주세요.'
  else if (step.value === 1 && (!form.fullName || !form.nickname || !form.gender)) error.value = '이름, 닉네임과 성별을 입력해 주세요.'
  else if (step.value === 2 && (!form.phone || !form.region)) error.value = '전화번호와 기본 지역을 입력해 주세요.'
  else if (step.value === 3 && (!form.terms || !form.privacy)) error.value = '필수 약관을 각각 확인해 주세요.'
  else step.value += 1
}
</script>

<template>
  <main class="page signup-page">
    <section class="signup-main card">
      <BrandLogo size="medium" />
      <template v-if="step < 4">
        <p class="eyebrow">회원가입 · {{ step + 1 }} / 4</p><h1>{{ steps[step] }}</h1>
        <div class="stepper"><span v-for="(_,i) in steps" :key="i" :class="{active:i<=step}"></span></div>
        <p v-if="provider" class="provider-note">{{ provider }} 계정에서 받지 못한 정보를 추가로 입력해 주세요.</p>
        <form class="signup-form" @submit.prevent="next">
          <template v-if="step===0">
            <div v-if="!provider" class="field"><label for="signup-login-id">아이디</label><input id="signup-login-id" v-model="form.loginId" class="input" autocomplete="username" /></div>
            <div v-if="!provider" class="field"><label for="signup-password">비밀번호</label><input id="signup-password" v-model="form.password" class="input" type="password" autocomplete="new-password" /></div>
            <div class="field"><label for="signup-email">이메일</label><input id="signup-email" v-model="form.email" class="input" type="email" placeholder="haneul@example.com" /></div>
          </template>
          <template v-else-if="step===1">
            <div class="field"><label for="signup-profile">프로필 사진 (선택)</label><FilePicker id="signup-profile" accept="image/*" hint="JPG 또는 PNG 한 개" :initial-name="form.profile?.name" @change="form.profile=$event" /></div>
            <div class="grid-2"><div class="field"><label for="signup-name">이름</label><input id="signup-name" v-model="form.fullName" class="input" /></div><div class="field"><label for="signup-nickname">닉네임</label><input id="signup-nickname" v-model="form.nickname" class="input" /></div></div>
            <div class="field"><label for="signup-age">나이</label><input id="signup-age" v-model="form.age" class="input" type="number" min="1" max="120" /></div>
            <fieldset class="choice-group"><legend>성별</legend><label v-for="item in [{v:'MALE',l:'남성'},{v:'FEMALE',l:'여성'},{v:'OTHER',l:'선택 안 함'}]" :key="item.v" :class="{selected:form.gender===item.v}"><input v-model="form.gender" type="radio" :value="item.v" />{{ item.l }}</label></fieldset>
          </template>
          <template v-else-if="step===2">
            <div class="field"><label for="signup-phone">전화번호</label><input id="signup-phone" v-model="form.phone" class="input" inputmode="tel" placeholder="010-1234-5678" /></div>
            <div class="field"><label for="signup-region">주소의 시·군·구</label><select id="signup-region" v-model="form.region" class="select"><option value="" disabled>기본 지역을 선택하세요</option><option>서울 영등포구</option><option>서울 구로구</option><option>경기 광명시</option></select></div>
          </template>
          <template v-else>
            <label class="consent-card"><input v-model="form.terms" type="checkbox" /><span><strong>이용약관 동의 (필수)</strong><small>서비스 이용에 필요한 기본 약관입니다.</small></span></label>
            <label class="consent-card"><input v-model="form.privacy" type="checkbox" /><span><strong>개인정보 수집·이용 동의 (필수)</strong><small>회원 정보와 복약 서비스 제공에 사용됩니다.</small></span></label>
          </template>
          <p v-if="error" class="form-error" role="alert">{{ error }}</p>
          <div class="form-actions"><button v-if="step>0" class="btn btn--secondary" type="button" @click="step--">이전</button><button class="btn" type="submit">{{ step===3?'가입 완료':'다음' }}</button></div>
        </form>
      </template>
      <section v-else class="complete"><span>✓</span><h1>AI약이 가입을 완료했어요</h1><p>로그인 후 처방전 픽업과 복약 관리를 시작할 수 있어요.</p><button class="btn" @click="router.push('/login')">로그인 화면으로</button></section>
    </section>
    <aside class="signup-guide"><h2>가입 단계</h2><ol><li v-for="(label,i) in steps" :key="label" :class="{active:i===step,done:i<step}">{{ label }}</li></ol><p>입력한 내용은 이전 단계로 이동해도 유지됩니다.</p></aside>
  </main>
</template>

<style scoped>
.signup-page{display:grid;grid-template-columns:minmax(0,1fr) 280px;gap:24px;align-items:start}.signup-main{padding:34px}.signup-main>.brand-logo{margin-bottom:30px}.signup-main h1{font-size:30px}.stepper{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin:18px 0 26px}.stepper span{height:4px;border-radius:9px;background:var(--disabled)}.stepper .active{background:var(--brand)}.signup-form{display:grid;gap:16px}.provider-note,.form-error{padding:12px;border-radius:8px;background:var(--tinted)}.form-error{background:var(--error);color:var(--error-text)}.choice-group{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:0;padding:0;border:0}.choice-group legend{margin-bottom:8px;font-weight:700}.choice-group label{padding:13px;border:1px solid var(--border);border-radius:8px;text-align:center}.choice-group label.selected{border-color:var(--brand);background:var(--tinted)}.choice-group input{position:absolute;opacity:0}.consent-card{display:flex;align-items:flex-start;gap:12px;padding:16px;border:1px solid var(--border);border-radius:10px}.consent-card span{display:grid}.consent-card small{color:var(--muted)}.form-actions{display:flex;justify-content:flex-end;gap:8px}.signup-guide{position:sticky;top:96px;padding:24px;border-radius:16px;background:var(--tinted)}.signup-guide ol{display:grid;gap:16px;padding-left:22px}.signup-guide li{color:var(--muted)}.signup-guide li.active,.signup-guide li.done{color:var(--text);font-weight:700}.signup-guide p{color:var(--muted);font-size:13px}.complete{text-align:center;padding:50px 10px}.complete>span{display:grid;width:54px;height:54px;margin:0 auto 18px;place-items:center;border-radius:50%;background:var(--success);color:var(--success-text);font-size:26px}@media(max-width:760px){.signup-page{grid-template-columns:1fr}.signup-guide{display:none}.choice-group{grid-template-columns:1fr}.signup-main{padding:24px 18px}}
</style>
