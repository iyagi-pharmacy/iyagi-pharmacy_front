export type ReservationStatus = 'pending' | 'confirmed' | 'completed' | 'failed'
export interface Reservation { id: string; pharmacy: string; date: string; consumer: string; status: ReservationStatus }

export const pharmacies = [
  { name: '한빛약국', distance: '320m', hours: '오후 8시까지', partner: true },
  { name: '온누리약국', distance: '640m', hours: '오후 7시 30분까지', partner: true },
  { name: '대림중앙약국', distance: '820m', hours: '오후 9시까지', partner: false },
]

export const reservations: Reservation[] = [
  { id: 'DL-1203', pharmacy: '한빛약국', date: '12월 9일 오후 5:30', consumer: '김하늘', status: 'pending' },
  { id: 'DL-1202', pharmacy: '온누리약국', date: '12월 4일 오후 5:00', consumer: '이서윤', status: 'confirmed' },
  { id: 'DL-1201', pharmacy: '대림중앙약국', date: '11월 28일 오후 4:00', consumer: '박지우', status: 'completed' },
]

export const medications = [
  { name: '비타민 D', schedule: '매일 오후 8:00', profile: '김하늘', active: true },
  { name: '아모디핀정', schedule: '매일 오전 9:00', profile: '김하늘', active: true },
  { name: '유산균', schedule: '월·수·금 오전 8:00', profile: '어머니', active: false },
]
