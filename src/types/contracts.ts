export type UserRole = 'CONSUMER' | 'PHARMACY_STAFF' | 'ADMIN'
export type Gender = 'MALE' | 'FEMALE' | 'OTHER'
export type PartnershipStatus = 'PENDING' | 'APPROVED' | 'REJECTED'
export type ReservationStatus = 'PENDING' | 'CONFIRMED' | 'COMPLETED' | 'CANCELLED' | 'REJECTED'
export type PaymentStatus = 'READY' | 'PAID' | 'FAILED' | 'REFUNDED'
export type MedicationStatus = 'ACTIVE' | 'INACTIVE' | 'COMPLETED'
export type ReminderType = 'MEDICATION_TIME' | 'DEPLETION' | 'EXPIRATION'
export type ConversationType = 'SYMPTOM' | 'PHOTO' | 'INTERACTION'

export interface UserSummary {
  id: number
  loginId: string
  email: string
  fullName: string
  nickname: string
  birthDate: string | null
  age: number | null
  gender: Gender
  phoneNumber: string
  regionCode: string
  role: UserRole
  profileImageUrl?: string
}

export interface PharmacySummary {
  id: number
  name: string
  address: string
  phoneNumber: string
  distanceMeters: number
  businessHours: string
  partnershipStatus: PartnershipStatus
  pickupAvailable: boolean
}

export interface ReservationSummary {
  id: number
  reservationNumber: string
  consumerId: number
  pharmacyId: number
  pharmacyName: string
  pickupAt: string
  status: ReservationStatus
  prescriptionFileName: string
  requestMemo?: string
  confirmedAt?: string
  completedAt?: string
}

export interface PaymentSummary {
  id: number
  reservationId: number
  amount: number
  status: PaymentStatus
  paidAt?: string
  refundedAmount?: number
  refundedAt?: string
}

export type FamilyRelationship = 'PARENT' | 'SPOUSE' | 'CHILD' | 'SIBLING' | 'OTHER'
export interface MedicationProfileSummary {
  profileId: number
  name: string
  relationship: 'SELF' | FamilyRelationship
}
export interface UserMedicationSummary {
  medicationId: number
  profileId: number
  drugId: number | null
  drugName: string | null
  enteredName: string | null
  imageUrl: string | null
  startedOn: string
  endedOn: string | null
  prescribedDays: number | null
  expiresOn: string | null
  status: MedicationStatus
}
export interface MedicationDose {
  reminderId: number
  medicationId: number
  medicationName: string
  scheduledAt: string
}

export interface MedicationReminder {
  reminderId: number
  medicationId: number
  reminderType: 'DOSE'
  localTime: string
  weekdays: number[]
  timeZone: string
  active: boolean
  nextTriggerAt: string | null
}

export interface ReminderSummary {
  id: number
  medicationId: number
  type: ReminderType
  localTime?: string
  timezone: string
  weekdays: number[]
  enabled: boolean
}
export interface ConversationSummary { id: number; type: ConversationType; title: string; updatedAt: string }
export interface ChatMessageSummary { id: number; roomId: number; senderUserId: number; content: string; sentAt: string }

export interface ApiError { code: string; message: string; fieldErrors?: Record<string, string> }
export interface PageResponse<T> { content: T[]; page: number; size: number; totalElements: number; totalPages: number }
