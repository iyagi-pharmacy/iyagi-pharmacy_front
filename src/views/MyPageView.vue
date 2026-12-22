<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import FilePicker from '../components/FilePicker.vue'
import ProfileEditForm from '../components/ProfileEditForm.vue'
import {
  cancelPartnershipApplication, createPartnershipApplication, getMyPartnershipApplication, updatePartnershipApplication,
  type PartnershipApplicationStatus, type PartnershipApplicationSummary, type WeekdayKey,
} from '../lib/partnershipApplication'
import { getPharmacyDetail, searchPharmacies as fetchPharmacyPage, type MapPharmacy } from '../lib/pharmacySearch'
import { useAuthStore } from '../stores/auth'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const profileNickname = computed(() => auth.user?.nickname?.trim() ?? '')
const profileInitial = computed(() => Array.from(profileNickname.value)[0] ?? '')
const profileImageFailed = ref(false)
const editingProfile = ref(false)
const profileImageUrl = computed(() => {
  const path = auth.user?.profileImageUrl
  if (!path || auth.profileImageVersion === null) return path ?? null
  const url = new URL(path, window.location.origin)
  url.searchParams.set('v', String(auth.profileImageVersion))
  return url.href
})
watch([() => auth.user?.id, profileImageUrl], () => {
  profileImageFailed.value = false
})
const isApplicationPage = computed(() => route.name === 'partnership-apply')
watch([() => auth.user?.id, isApplicationPage], () => { editingProfile.value = false })
const status = ref<PartnershipApplicationStatus | null>(null)
const rejectionReason = ref('')
const ownerName = ref('')
const licenseNumber = ref('')
const pharmacyQuery = ref('')
const searchSubmitted = ref(false)
const pharmacyOptions = ref<MapPharmacy[]>([])
const selectedPharmacy = ref<{ externalCode:string; name:string; address:string; phoneNumber:string } | null>(null)
const pharmacistLicense = ref<File | null>(null)
const pharmacyRegistration = ref<File | null>(null)
const hasExistingPharmacistLicense = ref(false)
const hasExistingPharmacyRegistration = ref(false)
const ownerConfirmed = ref(false)
const searching = ref(false)
const submitting = ref(false)
const cancelling = ref(false)
const justSubmitted = ref(false)
const touched = reactive({
  pharmacy:false, ownerName:false, licenseNumber:false, pharmacistLicense:false,
  pharmacyRegistration:false, openingHours:false, ownerConfirmed:false,
})
const searchError = ref('')
const submitError = ref('')
const cancelError = ref('')
let searchRequest: AbortController | null = null
let statusRequest: AbortController | null = null

const weekdays = ref([
  { key:'1' as WeekdayKey, label:'월', opensAt:'09:00', closesAt:'18:00', closed:false },
  { key:'2' as WeekdayKey, label:'화', opensAt:'09:00', closesAt:'18:00', closed:false },
  { key:'3' as WeekdayKey, label:'수', opensAt:'09:00', closesAt:'18:00', closed:false },
  { key:'4' as WeekdayKey, label:'목', opensAt:'09:00', closesAt:'18:00', closed:false },
  { key:'5' as WeekdayKey, label:'금', opensAt:'09:00', closesAt:'18:00', closed:false },
  { key:'6' as WeekdayKey, label:'토', opensAt:'09:00', closesAt:'13:00', closed:false },
  { key:'7' as WeekdayKey, label:'일', opensAt:'', closesAt:'', closed:true },
])
const holiday = reactive({ label:'공휴일', opensAt:'', closesAt:'', closed:true })
const matchingPharmacies = computed(() => {
  const query = pharmacyQuery.value.trim()
  if (!query) return []
  return pharmacyOptions.value.filter((item) => `${item.name} ${item.address ?? ''}`.includes(query))
})
const searchResults = computed(() => searchSubmitted.value ? matchingPharmacies.value : [])

const statusLabel = computed(() => ({ PENDING:'심사 대기', APPROVED:'제휴 승인', REJECTED:'신청 반려', TERMINATED:'제휴 해지' })[status.value ?? 'PENDING'])
const allowedFileTypes = new Set(['image/jpeg', 'image/png', 'application/pdf'])
const fileError = (file: File | null, hasExisting: boolean) => {
  if (!file) return hasExisting ? '' : '파일을 선택해 주세요.'
  if (!allowedFileTypes.has(file.type)) return 'JPG, PNG, PDF 파일만 선택할 수 있어요.'
  if (file.size > 5 * 1024 * 1024) return '파일 크기는 5MB 이하여야 해요.'
  return ''
}
const pharmacistLicenseError = computed(() => fileError(pharmacistLicense.value, hasExistingPharmacistLicense.value))
const pharmacyRegistrationError = computed(() => fileError(pharmacyRegistration.value, hasExistingPharmacyRegistration.value))
const invalidHours = computed(() =>
  [...weekdays.value, holiday].some((day) => !day.closed && (!day.opensAt || !day.closesAt || day.opensAt >= day.closesAt)),
)
const fieldErrors = computed(() => ({
  pharmacy: touched.pharmacy && !selectedPharmacy.value,
  ownerName: touched.ownerName && !ownerName.value.trim(),
  licenseNumber: touched.licenseNumber && !licenseNumber.value.trim(),
  pharmacistLicense: touched.pharmacistLicense && Boolean(pharmacistLicenseError.value),
  pharmacyRegistration: touched.pharmacyRegistration && Boolean(pharmacyRegistrationError.value),
  openingHours: touched.openingHours && invalidHours.value,
  ownerConfirmed: touched.ownerConfirmed && !ownerConfirmed.value,
}))
const formValid = computed(() => Boolean(
  selectedPharmacy.value && ownerName.value.trim() && licenseNumber.value.trim() &&
  !pharmacistLicenseError.value && !pharmacyRegistrationError.value && ownerConfirmed.value && !invalidHours.value,
))

async function loadRegionPharmacies() {
  const regionCode = auth.user?.regionCode
  searchError.value = ''
  if (!regionCode) { searchError.value = '가입 지역 정보를 확인할 수 없어요.'; return }
  searchRequest?.abort(); searchRequest = new AbortController(); searching.value = true
  try {
    const unique = new Map<string, MapPharmacy>()
    for (let page = 1; page <= 3; page += 1) {
      const result = await fetchPharmacyPage(regionCode, page, searchRequest.signal)
      result.pharmacies.forEach((item) => unique.set(item.externalId, item))
      if (result.isEnd) break
    }
    pharmacyOptions.value = [...unique.values()]
  }
  catch (error) { if ((error as DOMException).name !== 'AbortError') searchError.value = (error as Error).message }
  finally { searching.value = false }
}
async function selectPharmacy(item: MapPharmacy) {
  touched.pharmacy = true; searchError.value = ''
  let address = item.address ?? ''; let phoneNumber = item.phone ?? ''
  if (!address || !phoneNumber) {
    searchRequest?.abort(); searchRequest = new AbortController(); searching.value = true
    try {
      const detail = await getPharmacyDetail(`kakao-${item.externalId}`, auth.user?.regionCode, searchRequest.signal)
      address = detail?.address ?? ''; phoneNumber = detail?.phone ?? ''
    } catch (error) { searchError.value = (error as Error).message }
    finally { searching.value = false }
  }
  if (!address || !phoneNumber) { searchError.value = '약국의 주소와 전화번호를 확인할 수 없어 선택하지 못했어요.'; return }
  selectedPharmacy.value = { externalCode:item.externalId, name:item.name, address, phoneNumber }
  pharmacyQuery.value = item.name
  searchSubmitted.value = false
}
function resetPharmacy() { selectedPharmacy.value = null; pharmacyQuery.value = ''; searchSubmitted.value = false }
async function showSearchResults() {
  touched.pharmacy = true; searchError.value = ''
  searchSubmitted.value = false
  const matches = matchingPharmacies.value.filter((item) => !item.address || !item.phone)
  if (!matches.length) { searchSubmitted.value = true; return }
  searchRequest?.abort(); searchRequest = new AbortController(); searching.value = true
  try {
    const details = await Promise.all(matches.map((item) =>
      getPharmacyDetail(`kakao-${item.externalId}`, auth.user?.regionCode, searchRequest!.signal)
        .then((detail) => ({ externalId:item.externalId, detail })),
    ))
    const detailById = new Map(details.map((item) => [item.externalId, item.detail]))
    pharmacyOptions.value = pharmacyOptions.value.map((item) => {
      const detail = detailById.get(item.externalId)
      return detail ? { ...item, address:detail.address, phone:detail.phone } : item
    })
  } catch (error) {
    if ((error as DOMException).name !== 'AbortError') searchError.value = (error as Error).message
  } finally { searching.value = false; searchSubmitted.value = true }
}

async function submitPartnership() {
  Object.keys(touched).forEach((key) => { touched[key as keyof typeof touched] = true })
  submitError.value = ''
  if (!formValid.value || submitting.value || !selectedPharmacy.value || !pharmacistLicense.value || !pharmacyRegistration.value) return
  submitting.value = true
  const openingHours = Object.fromEntries(weekdays.value.filter((day) => !day.closed).map((day) => [day.key, {
    opensAt:day.opensAt, closesAt:day.closesAt,
  }])) as Partial<Record<WeekdayKey, { opensAt:string; closesAt:string }>>
  try {
    const application = {
      externalCode:selectedPharmacy.value.externalCode, pharmacyName:selectedPharmacy.value.name,
      pharmacyAddress:selectedPharmacy.value.address, pharmacyPhone:selectedPharmacy.value.phoneNumber,
      ownerName:ownerName.value.trim(), pharmacistLicenseNumber:licenseNumber.value.trim(),
      openingHours,
      holidayOpeningHours:holiday.closed ? null : { opensAt:holiday.opensAt, closesAt:holiday.closesAt },
      ownerConfirmed:true,
    } as const
    const result = status.value === 'REJECTED' || status.value === 'PENDING'
      ? await updatePartnershipApplication(application, pharmacistLicense.value, pharmacyRegistration.value)
      : await createPartnershipApplication(application, pharmacistLicense.value, pharmacyRegistration.value)
    status.value = result.status; rejectionReason.value = result.rejectionReason ?? ''; justSubmitted.value = true
    await router.replace({ name:'mypage' })
  } catch (error) { submitError.value = (error as Error).message }
  finally { submitting.value = false }
}

function restoreExistingApplication(result: PartnershipApplicationSummary) {
  if (result.status !== 'REJECTED' && result.status !== 'PENDING' && result.status !== 'TERMINATED') return
  ownerName.value = result.ownerName ?? ownerName.value
  licenseNumber.value = result.pharmacistLicenseNumber ?? ''
  hasExistingPharmacistLicense.value = result.status !== 'TERMINATED' && result.hasPharmacistLicense === true
  hasExistingPharmacyRegistration.value = result.status !== 'TERMINATED' && result.hasPharmacyRegistration === true
  if (result.externalCode && result.pharmacyName && result.pharmacyAddress && result.pharmacyPhone) {
    selectedPharmacy.value = {
      externalCode:result.externalCode, name:result.pharmacyName,
      address:result.pharmacyAddress, phoneNumber:result.pharmacyPhone,
    }
    pharmacyQuery.value = result.pharmacyName
  }
  if (result.openingHours) {
    weekdays.value.forEach((day) => {
      const hours = result.openingHours?.[day.key]
      day.closed = !hours
      day.opensAt = hours?.opensAt ?? ''
      day.closesAt = hours?.closesAt ?? ''
    })
  }
  if (result.holidayOpeningHours) {
    holiday.closed = false
    holiday.opensAt = result.holidayOpeningHours.opensAt
    holiday.closesAt = result.holidayOpeningHours.closesAt
  } else {
    holiday.closed = true
    holiday.opensAt = ''
    holiday.closesAt = ''
  }
}

async function cancelPartnership() {
  if ((status.value !== 'PENDING' && status.value !== 'REJECTED') || cancelling.value) return
  if (!window.confirm('제휴 신청을 취소할까요? 신청 정보와 제출 서류는 삭제되며 복구할 수 없습니다.')) return
  cancelling.value = true; cancelError.value = ''
  try {
    await cancelPartnershipApplication()
    status.value = null; rejectionReason.value = ''; justSubmitted.value = false
    selectedPharmacy.value = null; pharmacyQuery.value = ''; licenseNumber.value = ''
    pharmacistLicense.value = null; pharmacyRegistration.value = null
    hasExistingPharmacistLicense.value = false; hasExistingPharmacyRegistration.value = false
    ownerConfirmed.value = false
    weekdays.value.forEach((day, index) => {
      day.closed = index === 6
      day.opensAt = index === 6 ? '' : '09:00'
      day.closesAt = index === 5 ? '13:00' : index === 6 ? '' : '18:00'
    })
    holiday.closed = true; holiday.opensAt = ''; holiday.closesAt = ''
    Object.keys(touched).forEach((key) => { touched[key as keyof typeof touched] = false })
    await router.replace({ name:'mypage' })
  } catch (caught) { cancelError.value = (caught as Error).message }
  finally { cancelling.value = false }
}

onMounted(async () => {
  ownerName.value = auth.user?.fullName ?? ''
  statusRequest = new AbortController()
  try {
    const result = await getMyPartnershipApplication(statusRequest.signal)
    status.value = result?.status ?? null; rejectionReason.value = result?.rejectionReason ?? ''
    if (result) restoreExistingApplication(result)
    if (result?.status === 'APPROVED') await auth.initialize(true)
  }
  catch { /* 상태 조회 실패는 신청 폼의 입력을 막지 않는다. */ }
  if (isApplicationPage.value && (!status.value || status.value === 'REJECTED' || status.value === 'PENDING' || status.value === 'TERMINATED')) await loadRegionPharmacies()
})
watch(isApplicationPage, async (applicationPage) => {
  Object.keys(touched).forEach((key) => { touched[key as keyof typeof touched] = false })
  searchError.value = ''
  submitError.value = ''
  if (applicationPage && (!status.value || status.value === 'REJECTED' || status.value === 'PENDING' || status.value === 'TERMINATED') && pharmacyOptions.value.length === 0) {
    await loadRegionPharmacies()
  }
})
onUnmounted(() => { searchRequest?.abort(); statusRequest?.abort() })
</script>

<template>
  <main class="page page--narrow">
    <template v-if="!isApplicationPage">
    <p class="eyebrow">마이페이지</p>
    <h1 class="page-title">{{ profileNickname ? `${profileNickname}님, 안녕하세요` : '마이페이지' }}</h1>
    <p class="page-lead">계정 정보와 약국 제휴 신청을 관리할 수 있어요.</p>
    <section v-if="auth.user" class="profile-card card">
      <div class="avatar" aria-hidden="true">
        <img
          v-if="profileImageUrl && !profileImageFailed"
          :key="auth.user.id + ':' + profileImageUrl"
          :src="profileImageUrl"
          alt=""
          @error="profileImageFailed = true"
        />
        <template v-else>{{ profileInitial }}</template>
      </div>
      <div><h2>{{ profileNickname }}</h2><p>{{ auth.user.email }}</p></div>
      <button v-if="!editingProfile" class="btn btn--secondary profile-edit-button" type="button" @click="editingProfile = true">프로필 수정</button>
    </section>
    <ProfileEditForm
      v-if="auth.user && editingProfile"
      :user="auth.user"
      :photo-url="profileImageFailed ? null : profileImageUrl"
      @close="editingProfile = false"
    />
    <div class="mypage-grid">
      <section class="panel"><h2 class="section-title">계정 관리</h2><RouterLink to="/medications">가족 복약 프로필 관리</RouterLink><RouterLink to="/reservations">내 예약 기록</RouterLink><RouterLink to="/login">로그아웃</RouterLink></section>
      <section v-if="!auth.isStaff && !auth.isAdmin" class="panel partner">
        <div class="partner-heading"><span class="partner-icon" aria-hidden="true">＋</span><div><small>제휴 관리</small><h2>약국 파트너</h2></div></div>
        <template v-if="status">
          <div class="partner-status" :class="`partner-status--${status.toLowerCase()}`">
            <div class="status-heading"><span class="status-dot" aria-hidden="true"></span><strong>{{ statusLabel }}</strong></div>
            <template v-if="status==='PENDING'"><div class="pending-summary"><small>심사 안내</small><p>제출한 서류를 검토하고 있어요.</p><span>승인 전에는 담당자 권한과 제휴 표시가 적용되지 않습니다.</span></div><div class="partnership-actions partnership-actions--pending"><RouterLink class="edit-application-link" :to="{name:'partnership-apply'}">신청 내용 수정 <span aria-hidden="true">→</span></RouterLink><button type="button" :disabled="cancelling" @click="cancelPartnership">{{ cancelling?'취소 중':'신청 취소' }}</button></div></template>
            <p v-else-if="status==='APPROVED'">제휴 심사가 승인되어 약국 담당자 권한이 적용됐어요.</p>
            <template v-else-if="status==='TERMINATED'"><div class="terminated-summary"><small>해지 완료</small><p>약국 제휴가 해지되어 담당자 권한과 제휴 표시가 제거됐어요.</p><span>필요한 경우 증빙 서류를 다시 제출해 새로 신청할 수 있습니다.</span></div><div class="partnership-actions partnership-actions--terminated"><RouterLink class="edit-application-link" :to="{name:'partnership-apply'}">다시 제휴 신청 <span aria-hidden="true">→</span></RouterLink></div></template>
            <template v-else-if="status==='REJECTED'"><div class="rejection-summary"><small>반려 사유</small><p>{{ rejectionReason || '제출 정보를 다시 확인해 주세요.' }}</p></div><div class="partnership-actions partnership-actions--rejected"><RouterLink class="edit-application-link" :to="{name:'partnership-apply'}">내용 수정하고 다시 신청 <span aria-hidden="true">→</span></RouterLink><button type="button" :disabled="cancelling" @click="cancelPartnership">{{ cancelling?'취소 중':'신청 취소' }}</button></div></template>
            <p v-if="cancelError" class="cancel-error" role="alert">{{ cancelError }}</p>
          </div>
        </template>
        <template v-else>
          <p class="partner-description">약국개설등록증에 기재된 개설자 본인만 제휴 심사를 신청할 수 있어요.</p>
          <RouterLink class="btn btn--secondary partner-apply" :to="{name:'partnership-apply'}">약국 제휴 신청 <span aria-hidden="true">→</span></RouterLink>
        </template>
      </section>
      <section v-else-if="auth.isStaff" class="panel role-management">
        <div class="role-management-heading"><span aria-hidden="true">＋</span><div><small>담당 약국 업무</small><h2>약국 관리</h2></div></div>
        <p>담당 약국의 예약 확인, 처방전 검토와 픽업 업무를 관리할 수 있어요.</p>
        <RouterLink class="btn role-management-link" to="/staff">약국 관리로 이동 <span aria-hidden="true">→</span></RouterLink>
      </section>
      <section v-else class="panel role-management">
        <div class="role-management-heading"><span aria-hidden="true">＋</span><div><small>관리자 업무</small><h2>제휴 신청 관리</h2></div></div>
        <p>약국 제휴 신청 서류를 확인하고 승인 또는 반려할 수 있어요.</p>
        <RouterLink class="btn role-management-link" to="/admin/partnerships">관리 화면으로 이동 <span aria-hidden="true">→</span></RouterLink>
      </section>
    </div>
    </template>

    <form v-else-if="!status || status==='REJECTED' || status==='PENDING' || status==='TERMINATED'" class="panel partnership application-page" novalidate @submit.prevent="submitPartnership">
      <RouterLink class="back-link" :to="{name:'mypage'}">← 마이페이지로 돌아가기</RouterLink>
      <div class="section-heading"><div><p class="eyebrow">약국 제휴</p><h1>{{ status==='TERMINATED'?'약국 제휴 재신청':status?'제휴 신청 수정':'약국 제휴 신청' }}</h1><p>{{ status==='TERMINATED'?'이전 신청 정보를 확인하고 증빙 서류를 새로 제출해 주세요.':status==='REJECTED'?'반려 사유를 확인하고 신청 내용을 수정해 다시 제출하세요.':status==='PENDING'?'심사 중인 신청 내용을 수정할 수 있어요. 수정 후에도 심사 대기 상태가 유지됩니다.':'직원 약사는 신청할 수 없으며, 승인 후에만 제휴 권한이 적용돼요.' }}</p></div></div>
      <div v-if="status==='REJECTED'" class="rejected-notice"><strong>반려 사유</strong><p>{{ rejectionReason || '제출 정보를 다시 확인해 주세요.' }}</p><small>기존 증빙 서류는 유지되며, 새 파일을 선택한 서류만 교체됩니다.</small></div>
      <div v-else-if="status==='PENDING'" class="pending-edit-notice"><strong>심사 대기 중인 신청입니다</strong><p>기존 서류는 유지되고 새 파일을 선택한 서류만 교체됩니다.</p></div>
      <div v-else-if="status==='TERMINATED'" class="terminated-edit-notice"><strong>해지된 제휴를 다시 신청합니다</strong><p>이전 신청 내용은 불러왔으며, 약사 면허증과 약국개설등록증은 새로 제출해야 합니다.</p></div>
      <section class="form-section"><h3><span>1</span> 약국 선택</h3><p class="helper">가입 지역의 약국 목록에서 실제 운영 중인 약국을 선택해 주세요.</p><div class="field"><label for="pharmacy-query">약국명 또는 주소</label><div class="search-control"><input id="pharmacy-query" v-model="pharmacyQuery" class="input" placeholder="예: 대림중앙약국" @input="searchSubmitted=false" @keydown.enter.prevent="showSearchResults" /><button class="btn btn--secondary" type="button" :disabled="searching" @click="showSearchResults">{{ searching?'정보 확인 중':'검색' }}</button></div><p v-if="fieldErrors.pharmacy" class="error">검색 결과에서 약국을 선택해 주세요.</p><p v-if="searchError" class="error">{{ searchError }}</p></div><div v-if="searchResults.length" class="search-results"><button v-for="item in searchResults" :key="item.externalId" type="button" :disabled="!item.address || !item.phone" @click="selectPharmacy(item)"><strong>{{ item.name }}</strong><span>{{ item.address }}</span><small>{{ item.phone }}</small></button></div><p v-else-if="searchSubmitted && pharmacyQuery && !searching && !searchError" class="helper">가입 지역에서 일치하는 약국을 찾지 못했어요.</p><div v-if="selectedPharmacy" class="selected-pharmacy"><div><small>선택한 약국</small><strong>{{ selectedPharmacy.name }}</strong><span>{{ selectedPharmacy.address }}</span><span>{{ selectedPharmacy.phoneNumber }} · 카카오 장소 ID {{ selectedPharmacy.externalCode }}</span></div><button type="button" @click="resetPharmacy">변경</button></div></section>
      <section class="form-section"><h3><span>2</span> 개설자 정보</h3><div class="grid-2"><div class="field"><label for="owner-name">개설자 성명</label><input id="owner-name" v-model="ownerName" class="input" :aria-invalid="fieldErrors.ownerName" autocomplete="name" placeholder="약국개설등록증의 개설자 성명" @blur="touched.ownerName=true" /><p v-if="fieldErrors.ownerName" class="error">개설자 성명을 입력해 주세요.</p></div><div class="field"><label for="license-number">약사 면허번호</label><input id="license-number" v-model="licenseNumber" class="input" :aria-invalid="fieldErrors.licenseNumber" inputmode="numeric" placeholder="면허번호 입력" @blur="touched.licenseNumber=true" /><p v-if="fieldErrors.licenseNumber" class="error">약사 면허번호를 입력해 주세요.</p></div></div></section>
      <section class="form-section"><h3><span>3</span> 증빙 서류</h3><div class="document-grid"><div class="field"><div class="document-label"><label for="pharmacist-license">약사 면허증</label><span v-if="hasExistingPharmacistLicense" class="existing-file">기존 서류 등록됨</span></div><FilePicker id="pharmacist-license" accept="image/jpeg,image/png,application/pdf" :hint="hasExistingPharmacistLicense?'새 파일 선택 시 기존 서류를 교체합니다':'JPG, PNG, PDF · 최대 5MB'" @change="pharmacistLicense=$event;touched.pharmacistLicense=true" /><p v-if="fieldErrors.pharmacistLicense" class="error">{{ pharmacistLicenseError }}</p></div><div class="field"><div class="document-label"><label for="pharmacy-registration">약국개설등록증</label><span v-if="hasExistingPharmacyRegistration" class="existing-file">기존 서류 등록됨</span></div><FilePicker id="pharmacy-registration" accept="image/jpeg,image/png,application/pdf" :hint="hasExistingPharmacyRegistration?'새 파일 선택 시 기존 서류를 교체합니다':'JPG, PNG, PDF · 최대 5MB'" @change="pharmacyRegistration=$event;touched.pharmacyRegistration=true" /><p v-if="fieldErrors.pharmacyRegistration" class="error">{{ pharmacyRegistrationError }}</p></div></div></section>
      <section class="form-section"><h3><span>4</span> 요일별 운영시간</h3><div class="hours-table" @change="touched.openingHours=true"><div v-for="day in weekdays" :key="day.key" class="hours-row" :class="{closed:day.closed}"><strong>{{ day.label }}</strong><div class="time-range"><input v-model="day.opensAt" class="input" type="time" :disabled="day.closed" :aria-label="`${day.label}요일 시작 시각`" /><span>–</span><input v-model="day.closesAt" class="input" type="time" :disabled="day.closed" :aria-label="`${day.label}요일 종료 시각`" /></div><label><input v-model="day.closed" type="checkbox" /> 휴무</label></div><div class="hours-row holiday-row" :class="{closed:holiday.closed}"><strong>{{ holiday.label }}</strong><div class="time-range"><input v-model="holiday.opensAt" class="input" type="time" :disabled="holiday.closed" aria-label="공휴일 시작 시각" /><span>–</span><input v-model="holiday.closesAt" class="input" type="time" :disabled="holiday.closed" aria-label="공휴일 종료 시각" /></div><label><input v-model="holiday.closed" type="checkbox" /> 휴무</label></div></div><p class="hours-helper">공휴일마다 운영시간이 다르다면 대표 운영시간을 입력해 주세요.</p><p v-if="fieldErrors.openingHours" class="error">영업일의 시작·종료 시각을 확인해 주세요. 종료 시각은 시작 시각보다 늦어야 해요.</p></section>
      <div class="submit-area"><label class="confirmation"><input v-model="ownerConfirmed" type="checkbox" @change="touched.ownerConfirmed=true" /><span>본인은 해당 약국의 개설자이며 제출 정보가 사실임을 확인합니다.</span></label><p v-if="fieldErrors.ownerConfirmed" class="error">개설자 본인 확인이 필요해요.</p><p class="helper">신청만으로 제휴 약국 표시나 담당자 권한이 부여되지 않으며, 심사 승인 후 적용됩니다.</p><p v-if="submitError" class="error" role="alert">{{ submitError }} 입력 내용과 선택한 파일은 유지됩니다.</p><p v-if="cancelError" class="error" role="alert">{{ cancelError }}</p><button class="btn btn--wide" type="submit" :disabled="!formValid||submitting||cancelling">{{ submitting?'제출 중':status==='TERMINATED'?'다시 제휴 신청하기':status==='REJECTED'?'수정 내용으로 재신청하기':status==='PENDING'?'수정 내용 저장하기':'제휴 심사 신청하기' }}</button><button v-if="status==='PENDING'||status==='REJECTED'" class="cancel-application" type="button" :disabled="submitting||cancelling" @click="cancelPartnership">{{ cancelling?'신청 취소 중':'신청 취소' }}</button></div>
    </form>
    <section v-else class="panel application-status-page">
      <RouterLink class="back-link" :to="{name:'mypage'}">← 마이페이지로 돌아가기</RouterLink>
      <span class="review-badge" :class="`status-${status.toLowerCase()}`">{{ statusLabel }}</span>
      <h1>제휴 신청 현황</h1>
      <p>제휴 승인이 완료되어 신청 내용을 수정하거나 취소할 수 없어요.</p>
    </section>
  </main>
</template>

<style scoped>
.profile-card{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:18px;margin-top:36px;padding:24px}.avatar{overflow:hidden;display:grid;width:70px;height:70px;place-items:center;border-radius:50%;background:#f6e1a8;font-size:26px;font-weight:800}.avatar img{width:100%;height:100%;object-fit:cover}.profile-card h2{margin:0 0 4px}.profile-card p{margin:0;color:var(--muted)}.mypage-grid{display:grid;grid-template-columns:1fr 1fr;gap:20px;margin-top:24px}.mypage-grid section{display:grid;align-content:start;gap:14px}.mypage-grid a:not(.btn){padding-bottom:12px;border-bottom:1px solid var(--border);font-weight:600}.partner p{color:var(--muted)}.partner>.btn{justify-self:start}.staff-link{padding:0!important;border:0!important;color:var(--muted);font-size:13px;text-decoration:underline}.review-badge{width:max-content;padding:6px 10px;border-radius:999px;background:var(--warning);color:var(--warning-text);font-size:13px;font-weight:800}.status-approved{background:#dff5e9;color:#187d60}.status-rejected{background:#fde8e6;color:var(--error-text)}.rejection-reason{display:block;margin-top:8px;color:var(--error-text)}
.partner{position:relative;overflow:hidden;background:linear-gradient(145deg,#fffefb 0%,#fffaf0 100%)}.partner::after{position:absolute;right:-34px;bottom:-42px;width:120px;height:120px;border-radius:50%;background:rgb(232 185 67 / 9%);content:'';pointer-events:none}.partner-heading{display:flex;align-items:center;gap:12px}.partner-heading small{display:block;margin-bottom:2px;color:var(--brand-strong);font-size:11px;font-weight:800;letter-spacing:.08em}.partner-heading h2{margin:0;font-size:19px}.partner-icon{display:grid;flex:0 0 42px;height:42px;place-items:center;border-radius:12px;background:var(--tinted);color:var(--brand-strong);font-size:24px;font-weight:400}.partner-description{margin:4px 0 2px;line-height:1.65}.partner-status{position:relative;z-index:1;display:grid;gap:9px;padding:15px 16px;border:1px solid #ead7a8;border-radius:12px;background:#fff9e9}.partner-status p{margin:0;font-size:13px;line-height:1.65}.status-heading{display:flex;align-items:center;gap:8px}.status-heading strong{font-size:14px}.status-dot{width:8px;height:8px;border-radius:50%;background:#d58e10;box-shadow:0 0 0 4px rgb(213 142 16 / 12%)}.partner-status--approved{border-color:#b9dfd1;background:#f2fbf7}.partner-status--approved .status-dot{background:#187d60;box-shadow:0 0 0 4px rgb(24 125 96 / 12%)}.partner-status--rejected{border-color:#ecc8c3;background:#fff5f3}.partner-status--rejected .status-dot{background:var(--error-text);box-shadow:0 0 0 4px rgb(163 50 38 / 12%)}.partner-apply{position:relative;z-index:1;display:flex!important;justify-content:space-between!important;width:100%;margin-top:2px}.review-badge{width:max-content;padding:6px 10px;border-radius:999px;background:var(--warning);color:var(--warning-text);font-size:13px;font-weight:800}.status-approved{background:#dff5e9;color:#187d60}.status-rejected{background:#fde8e6;color:var(--error-text)}.rejection-reason{display:block;margin-top:8px;color:var(--error-text)}
.role-management{position:relative;overflow:hidden;background:linear-gradient(145deg,#fffefb,#f5fbf8)}.role-management::after{position:absolute;right:-28px;bottom:-38px;width:110px;height:110px;border-radius:50%;background:rgb(40 164 126 / 8%);content:''}.role-management-heading{position:relative;z-index:1;display:flex;align-items:center;gap:12px}.role-management-heading>span{display:grid;width:42px;height:42px;place-items:center;border-radius:12px;background:#dff5e9;color:#187d60;font-size:24px}.role-management-heading small{display:block;margin-bottom:2px;color:#187d60;font-size:11px;font-weight:800;letter-spacing:.07em}.role-management-heading h2{margin:0;font-size:19px}.role-management>p{position:relative;z-index:1;margin:4px 0;color:var(--muted);line-height:1.65}.role-management-link{position:relative;z-index:1;display:flex!important;justify-content:space-between!important;width:100%}
.partnership-actions{display:grid;grid-template-columns:1fr auto;gap:8px;margin-top:4px}.edit-application-link{display:flex!important;align-items:center;justify-content:center;padding:9px 11px!important;border:1px solid currentColor!important;border-radius:8px;color:var(--brand-strong);font-size:12px;font-weight:800}.partnership-actions button{padding:9px 11px;border:1px solid #d88a80;border-radius:8px;background:white;color:var(--error-text);font-size:12px;font-weight:800}.partnership-actions button:disabled{opacity:.55}.cancel-error{color:var(--error-text)!important;font-size:12px!important}.rejected-notice,.pending-edit-notice{display:grid;gap:5px;margin:20px 28px 0;padding:15px 16px;border:1px solid #ecc8c3;border-radius:11px;background:#fff5f3}.rejected-notice strong{color:var(--error-text);font-size:13px}.rejected-notice p,.pending-edit-notice p{margin:0;line-height:1.6}.rejected-notice small{color:var(--muted)}.pending-edit-notice{border-color:#ead7a8;background:#fff9e9}.pending-edit-notice strong{color:var(--warning-text);font-size:13px}.document-label{display:flex;align-items:center;justify-content:space-between;gap:10px}.existing-file{padding:4px 7px;border-radius:999px;background:#dff5e9;color:#187d60;font-size:10px;font-weight:800}.cancel-application{min-height:44px;border:0;background:transparent;color:var(--error-text);font-weight:800}.cancel-application:hover{text-decoration:underline}.cancel-application:disabled{opacity:.5}
.partner-status--rejected{gap:12px;padding:3px 0 0;border:0;background:transparent}.partner-status--rejected .status-heading{width:max-content;padding:6px 10px;border-radius:999px;background:#fde8e6;color:var(--error-text)}.partner-status--rejected .status-dot{width:7px;height:7px;box-shadow:none}.rejection-summary{display:grid;gap:5px;padding:12px 13px;border-left:3px solid #d36b60;border-radius:0 8px 8px 0;background:#fff8f6}.rejection-summary small{color:var(--error-text);font-size:11px;font-weight:800}.rejection-summary p{margin:0!important;color:var(--text)!important;font-size:13px!important;font-weight:650;line-height:1.55!important}.partnership-actions--rejected{grid-template-columns:1fr;gap:4px;margin-top:0}.partnership-actions--rejected .edit-application-link{justify-content:space-between;border-color:var(--brand)!important;background:var(--brand);color:white}.partnership-actions--rejected .edit-application-link:hover{background:var(--brand-strong)}.partnership-actions--rejected button{justify-self:center;padding:6px 10px;border:0;background:transparent;color:var(--muted)}.partnership-actions--rejected button:hover{color:var(--error-text);text-decoration:underline}
.partner-status--pending{gap:12px;padding:3px 0 0;border:0;background:transparent}.partner-status--pending .status-heading{width:max-content;padding:6px 10px;border-radius:999px;background:#fff1cc;color:#875800}.partner-status--pending .status-dot{width:7px;height:7px;box-shadow:none}.pending-summary{display:grid;gap:5px;padding:12px 13px;border-left:3px solid #d99b28;border-radius:0 8px 8px 0;background:#fffbf1}.pending-summary small{color:#875800;font-size:11px;font-weight:800}.pending-summary p{margin:0!important;color:var(--text)!important;font-size:13px!important;font-weight:650;line-height:1.55!important}.pending-summary span{color:var(--muted);font-size:12px;line-height:1.5}.partnership-actions--pending{grid-template-columns:1fr;gap:4px;margin-top:0}.partnership-actions--pending .edit-application-link{justify-content:space-between;border-color:var(--brand)!important;background:var(--brand);color:white}.partnership-actions--pending .edit-application-link:hover{background:var(--brand-strong)}.partnership-actions--pending button{justify-self:center;padding:6px 10px;border:0;background:transparent;color:var(--muted)}.partnership-actions--pending button:hover{color:var(--error-text);text-decoration:underline}
.partner-status--terminated{gap:12px;padding:3px 0 0;border:0;background:transparent}.partner-status--terminated .status-heading{width:max-content;padding:6px 10px;border-radius:999px;background:#eeeae4;color:#625a50}.partner-status--terminated .status-dot{width:7px;height:7px;background:#7d7469;box-shadow:none}.terminated-summary{display:grid;gap:5px;padding:12px 13px;border-left:3px solid #8a8177;border-radius:0 8px 8px 0;background:#faf8f5}.terminated-summary small{color:#625a50;font-size:11px;font-weight:800}.terminated-summary p{margin:0!important;color:var(--text)!important;font-size:13px!important;font-weight:650;line-height:1.55!important}.terminated-summary span{color:var(--muted);font-size:12px;line-height:1.5}.partnership-actions--terminated{grid-template-columns:1fr;margin-top:0}.partnership-actions--terminated .edit-application-link{justify-content:space-between;border-color:var(--brand)!important;background:var(--brand);color:white}.partnership-actions--terminated .edit-application-link:hover{background:var(--brand-strong)}
.partnership{display:grid;gap:0;margin-top:24px;padding:0;overflow:hidden}.section-heading{display:flex;justify-content:space-between;gap:20px;padding:26px 28px;background:#fffbf1;border-bottom:1px solid var(--border)}.section-heading h2{margin:0 0 6px}.section-heading p{margin:0;color:var(--muted)}.section-heading>button{align-self:start;border:0;background:transparent;font-weight:700}.form-section{display:grid;gap:14px;padding:24px 28px;border-bottom:1px solid var(--border)}.form-section h3{display:flex;align-items:center;gap:9px;margin:0}.form-section h3>span{display:grid;width:26px;height:26px;place-items:center;border-radius:50%;background:var(--brand);color:white;font-size:12px}.form-section .grid-2,.document-grid{align-items:start}.search-control{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px}.search-results{display:grid;overflow:hidden;border:1px solid var(--border);border-radius:10px}.search-results button{display:grid;gap:3px;padding:12px 14px;border:0;border-bottom:1px solid var(--border);background:white;text-align:left}.search-results button:last-child{border-bottom:0}.search-results button:hover{background:var(--tinted)}.search-results span,.search-results small{color:var(--muted)}.selected-pharmacy{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:12px;padding:15px;border:1px solid #b9dfd1;border-radius:10px;background:#f2fbf7}.selected-pharmacy>div{display:grid;gap:3px}.selected-pharmacy small{color:#187d60;font-weight:800}.selected-pharmacy span{font-size:13px}.selected-pharmacy button{border:0;background:transparent;color:var(--brand-strong);font-weight:700}.document-grid{display:grid;grid-template-columns:1fr 1fr;gap:20px}.hours-table{overflow:hidden;border:1px solid var(--border);border-radius:10px}.hours-row{display:grid;grid-template-columns:34px minmax(0,1fr) 66px;align-items:center;gap:12px;padding:9px 13px;border-bottom:1px solid var(--border)}.hours-row:last-child{border-bottom:0}.hours-row.closed{background:#faf9f6;color:var(--muted)}.time-range{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:8px}.time-range .input{min-height:42px}.hours-row label{display:flex;gap:5px;font-size:13px;font-weight:700}.confirmation{display:flex;align-items:flex-start;gap:9px;font-weight:700}.confirmation input,.hours-row input[type=checkbox]{width:18px;height:18px;accent-color:var(--brand)}.submit-area{display:grid;gap:10px;padding:24px 28px 28px}.error{margin:0;color:var(--error-text);font-size:12px}.input[aria-invalid=true]{border-color:var(--error-text)}.btn:disabled{border-color:#d7d2c8;background:#d7d2c8;cursor:not-allowed}
.terminated-edit-notice{display:grid;gap:5px;margin:20px 28px 0;padding:15px 16px;border:1px solid #d8d1c8;border-radius:11px;background:#faf8f5}.terminated-edit-notice strong{color:#625a50;font-size:13px}.terminated-edit-notice p{margin:0;line-height:1.6}.hours-helper{margin:0;color:var(--muted);font-size:12px}.holiday-row{border-top:2px solid var(--border)}
.application-page{margin-top:0}.application-page>.back-link{padding:20px 28px 0;color:var(--muted);font-size:14px;font-weight:700}.application-page .section-heading{border-top:0}.application-page .section-heading h1{margin:4px 0 8px;font-size:clamp(28px,4vw,40px);letter-spacing:-.04em}.application-status-page{display:grid;justify-items:start;gap:14px;margin-top:24px;padding:36px}.application-status-page h1,.application-status-page p{margin:0}.back-link{color:var(--muted);font-weight:700}.application-status-page .review-badge{margin-top:18px}
@media(max-width:680px){.profile-card{grid-template-columns:auto minmax(0,1fr)}.profile-edit-button{grid-column:1/-1}.mypage-grid,.document-grid{grid-template-columns:1fr}.section-heading,.form-section,.submit-area{padding-right:18px;padding-left:18px}.hours-row{grid-template-columns:28px minmax(0,1fr)}.hours-row label{grid-column:2}.time-range{gap:4px}.time-range .input{padding:0 7px}}
</style>
