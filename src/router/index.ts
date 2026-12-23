import { createRouter, createWebHistory, type RouteLocationNormalized } from 'vue-router'
import HomeView from '../views/HomeView.vue'
import pinia from '../stores'
import { useAuthStore } from '../stores/auth'
import type { UserRole } from '../types/contracts'

declare module 'vue-router' {
  interface RouteMeta {
    public?: boolean
    guestOnly?: boolean
    roles?: UserRole[]
  }
}

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    { path: '/', name: 'home', component: HomeView, meta: { roles: ['CONSUMER', 'PHARMACY_STAFF', 'ADMIN'] } },
    { path: '/login', name: 'login', component: () => import('../views/AuthView.vue'), meta: { public: true, guestOnly: true } },
    { path: '/signup', name: 'signup', component: () => import('../views/SignupView.vue'), meta: { public: true, guestOnly: true } },
    { path: '/signup/social', name: 'social-signup', component: () => import('../views/SignupView.vue'), meta: { public: true, guestOnly: true } },
    { path: '/session-error', name: 'session-error', component: () => import('../views/SessionErrorView.vue'), meta: { public: true } },
    { path: '/pharmacies', name: 'pharmacies', component: () => import('../views/PharmacyMapView.vue') },
    { path: '/pharmacies/:id', name: 'pharmacy-detail', component: () => import('../views/PharmacyDetailView.vue') },
    { path: '/pickup/payment/success', name: 'pickup-payment-success', component: () => import('../views/PickupPaymentReturnView.vue') },
    { path: '/pickup/error', name: 'pickup-error', component: () => import('../views/PickupErrorView.vue') },
    { path: '/pickup/:pharmacyId?', name: 'pickup', component: () => import('../views/PickupView.vue') },
    { path: '/reservations', name: 'reservations', component: () => import('../views/ReservationsView.vue') },
    { path: '/reservations/:id', name: 'reservation-detail', component: () => import('../views/ReservationDetailView.vue') },
    { path: '/consult', name: 'consult', component: () => import('../views/ConsultView.vue') },
    { path: '/consult/history', name: 'consult-history', component: () => import('../views/ConversationHistoryView.vue') },
    { path: '/drugs/:id', name: 'drug-detail', component: () => import('../views/DrugDetailView.vue') },
    { path: '/medications', name: 'medications', component: () => import('../views/MedicationsView.vue') },
    { path: '/medications/new', name: 'medication-new', component: () => import('../views/MedicationRegistrationView.vue') },
    { path: '/medications/:id', name: 'medication-detail', component: () => import('../views/MedicationDetailView.vue') },
    { path: '/medications/:id/edit', name: 'medication-edit', component: () => import('../views/MedicationRegistrationView.vue') },
    { path: '/reminders', name: 'reminders', component: () => import('../views/RemindersView.vue') },
    { path: '/reminders/new', name: 'reminder-new', component: () => import('../views/RemindersView.vue') },
    { path: '/reminders/:id/edit', name: 'reminder-edit', component: () => import('../views/RemindersView.vue') },
    { path: '/mypage', name: 'mypage', component: () => import('../views/MyPageView.vue') },
    { path: '/partnership/apply', name: 'partnership-apply', component: () => import('../views/MyPageView.vue'), meta: { roles: ['CONSUMER'] } },
    { path: '/admin/partnerships', name: 'admin-partnerships', component: () => import('../views/AdminPartnershipsView.vue'), meta: { roles: ['ADMIN'] } },
    { path: '/admin/partnerships/:id', name: 'admin-partnership-detail', component: () => import('../views/AdminPartnershipDetailView.vue'), meta: { roles: ['ADMIN'] } },
    { path: '/staff/login', redirect: '/login' },
    { path: '/staff', name: 'staff', component: () => import('../views/StaffView.vue'), meta: { roles: ['PHARMACY_STAFF'] } },
    { path: '/staff/reservations/:id', name: 'staff-reservation', component: () => import('../views/StaffReservationView.vue'), meta: { roles: ['PHARMACY_STAFF'] } },
    { path: '/chat', name: 'pickup-chat-rooms', component: () => import('../views/PickupChatRoomsView.vue'), meta: { roles: ['CONSUMER', 'PHARMACY_STAFF'] } },
    { path: '/staff/chat/:id', name: 'staff-chat', component: () => import('../views/ChatView.vue'), meta: { roles: ['PHARMACY_STAFF'] } },
    { path: '/chat/:id', name: 'chat', component: () => import('../views/ChatView.vue'), meta: { roles: ['CONSUMER'] } },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
})

function requestedPath(to: RouteLocationNormalized) {
  return to.fullPath !== '/login' ? to.fullPath : undefined
}

router.beforeEach(async (to) => {
  const auth = useAuthStore(pinia)
  const retryFailedCheck = Boolean(auth.initializationError && to.name !== 'session-error')

  try {
    // 로그인·회원가입 진입 시 서버 세션을 다시 확인해 만료된 메모리 상태를 제거한다.
    await auth.initialize(to.meta.guestOnly === true || retryFailedCheck)
  } catch {
    // 아래에서 세션 조회 실패 화면으로 이동하며 기존 인증 상태는 확정하지 않는다.
  }

  if (auth.initializationError) {
    if (to.name === 'session-error') return true
    return { name: 'session-error', query: { redirect: to.fullPath } }
  }

  if (to.meta.public) {
    if (to.meta.guestOnly && auth.isLoggedIn) return auth.homePath
    return true
  }

  if (!auth.isLoggedIn) {
    return {
      name: 'login',
      query: {
        redirect: requestedPath(to),
        reason: auth.lastAuthErrorCode === 'SESSION_EXPIRED' ? 'session-expired' : undefined,
      },
    }
  }

  if (to.meta.roles && !to.meta.roles.includes(auth.user!.role)) return auth.homePath
  return true
})

export default router
