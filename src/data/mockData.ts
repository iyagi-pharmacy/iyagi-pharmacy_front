import { reactive } from 'vue'

export type ReservationStatus = 'pending' | 'confirmed' | 'completed' | 'failed'
export type ConsultationType = 'symptom' | 'photo' | 'interaction'

export interface Pharmacy { id: string; name: string; region: string; address: string; distance: string; hours: string; openingHours: string; phone: string; partner: boolean }
export interface Reservation { id: string; pharmacyId: string; pharmacy: string; date: string; consumer: string; status: ReservationStatus; prescriptionName: string; memo: string; depositAmount: number; paymentAmount?: number }
export interface Medication { id: string; name: string; schedule: string; profile: string; active: boolean; startedOn: string; endedOn: string; prescribedDays: number; expiresOn: string }
export interface Reminder { id: string; medicationId: string; profile: string; medication: string; type: 'MEDICATION_TIME' | 'DEPLETION' | 'EXPIRATION'; time: string; weekdays: number[]; enabled: boolean }
export interface ConsultationMessage { from: 'user' | 'ai'; text: string; card?: 'drug' | 'photo' }
export interface Conversation { id: string; type: ConsultationType; title: string; date: string; messages: ConsultationMessage[] }

export const pharmacies: Pharmacy[] = [
  { id: '1', name: '한빛약국', region: '대림동', address: '서울 영등포구 대림동', distance: '320m', hours: '오후 8시까지', openingHours: '평일 오전 9시 ~ 오후 8시', phone: '02-123-4567', partner: true },
  { id: '2', name: '온누리약국', region: '대림동', address: '서울 영등포구 대림동', distance: '640m', hours: '오후 7시 30분까지', openingHours: '평일 오전 9시 ~ 오후 7시 30분', phone: '02-234-5678', partner: true },
  { id: '3', name: '대림중앙약국', region: '대림동', address: '서울 영등포구 대림동', distance: '820m', hours: '오후 9시까지', openingHours: '평일 오전 8시 30분 ~ 오후 9시', phone: '02-345-6789', partner: false },
]

export const reservations = reactive<Reservation[]>([
  { id: 'DL-1203', pharmacyId: '1', pharmacy: '한빛약국', date: '12월 9일 오후 5:30', consumer: '김하늘', status: 'pending', prescriptionName: '전자처방전_김하늘.pdf', memo: '덴탈 마스크 1개 추가 요청', depositAmount: 5000 },
  { id: 'DL-1202', pharmacyId: '2', pharmacy: '온누리약국', date: '12월 4일 오후 5:00', consumer: '이서윤', status: 'confirmed', prescriptionName: '전자처방전_이서윤.pdf', memo: '처방약만 준비해 주세요.', depositAmount: 5000 },
  { id: 'DL-1201', pharmacyId: '3', pharmacy: '대림중앙약국', date: '11월 28일 오후 4:00', consumer: '박지우', status: 'completed', prescriptionName: '전자처방전_박지우.pdf', memo: '없음', depositAmount: 5000, paymentAmount: 8000 },
])

export const medications: Medication[] = [
  { id: '1', name: '비타민 D', schedule: '매일 오후 8:00', profile: '김하늘', active: true, startedOn: '2026-12-09', endedOn: '', prescribedDays: 30, expiresOn: '2027-06-30' },
  { id: '2', name: '아모디핀정', schedule: '월~금 오전 9:00', profile: '김하늘', active: true, startedOn: '2026-11-21', endedOn: '', prescribedDays: 60, expiresOn: '2027-04-20' },
  { id: '3', name: '유산균', schedule: '월·수·금 오전 8:00', profile: '어머니', active: false, startedOn: '2026-10-10', endedOn: '2026-12-31', prescribedDays: 90, expiresOn: '2027-02-28' },
]

export const reminders: Reminder[] = [
  { id: '1', medicationId: '1', profile: '김하늘', medication: '비타민 D', type: 'MEDICATION_TIME', time: '20:00', weekdays: [0, 1, 2, 3, 4, 5, 6], enabled: true },
  { id: '2', medicationId: '2', profile: '김하늘', medication: '아모디핀정', type: 'MEDICATION_TIME', time: '09:00', weekdays: [1, 2, 3, 4, 5], enabled: true },
]

export const conversations = reactive<Conversation[]>([
  { id: 'demo-1', type: 'symptom', title: '두통과 미열 상담', date: '오늘 오후 2:10', messages: [{ from: 'ai', text: '어떤 증상이 가장 불편한가요?' }, { from: 'user', text: '오후부터 두통과 미열이 있어요.' }, { from: 'ai', text: '아세트아미노펜 계열 일반의약품을 고려할 수 있어요.', card: 'drug' }] },
  { id: 'demo-2', type: 'interaction', title: '타이레놀과 감기약', date: '12월 8일', messages: [{ from: 'ai', text: '함께 복용하려는 두 의약품의 정확한 제품명을 알려주세요.' }, { from: 'user', text: '타이레놀정 500mg과 판콜에이내복액이에요.' }, { from: 'ai', text: '두 제품 모두 아세트아미노펜을 포함할 수 있어 중복 복용을 피해야 합니다.' }] },
  { id: 'demo-3', type: 'photo', title: '흰색 원형 알약 확인', date: '12월 5일', messages: [{ from: 'ai', text: '약 사진을 올려주세요.' }, { from: 'user', text: '흰색_원형_알약.jpg 사진을 첨부했어요.' }, { from: 'ai', text: '사진에서 흰색 원형 정제를 확인했어요. 식별 후보를 확인해 주세요.', card: 'photo' }] },
])

export const chatMessages = reactive<Record<string, { mine: boolean; text: string }[]>>({
  'DL-1202': [{ mine: false, text: '안녕하세요, 온누리약국입니다. 처방전 확인 후 예약을 확정했습니다.' }, { mine: true, text: '감사합니다. 예정 시간에 방문할게요.' }],
  'DL-1203': [{ mine: false, text: '안녕하세요, 한빛약국입니다. 처방전을 확인하고 있어요.' }],
})

export const takenRecords = reactive<Record<string, boolean>>({})
