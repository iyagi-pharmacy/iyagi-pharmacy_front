import { createRouter, createWebHistory } from 'vue-router'
import HomeView from '../views/HomeView.vue'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    { path: '/', name: 'home', component: HomeView },
    { path: '/login', name: 'login', component: () => import('../views/AuthView.vue') },
    { path: '/signup', name: 'signup', component: () => import('../views/SignupView.vue') },
    { path: '/pharmacies', name: 'pharmacies', component: () => import('../views/PharmacyMapView.vue') },
    { path: '/pharmacies/:id', name: 'pharmacy-detail', component: () => import('../views/PharmacyDetailView.vue') },
    { path: '/pickup/:pharmacyId?', name: 'pickup', component: () => import('../views/PickupView.vue') },
    { path: '/pickup/error', name: 'pickup-error', component: () => import('../views/PickupErrorView.vue') },
    { path: '/reservations', name: 'reservations', component: () => import('../views/ReservationsView.vue') },
    { path: '/reservations/:id', name: 'reservation-detail', component: () => import('../views/ReservationDetailView.vue') },
    { path: '/consult', name: 'consult', component: () => import('../views/ConsultView.vue') },
    { path: '/consult/history', name: 'consult-history', component: () => import('../views/ConversationHistoryView.vue') },
    { path: '/drugs/:id', name: 'drug-detail', component: () => import('../views/DrugDetailView.vue') },
    { path: '/medications', name: 'medications', component: () => import('../views/MedicationsView.vue') },
    { path: '/medications/new', name: 'medication-new', component: () => import('../views/MedicationFormView.vue') },
    { path: '/medications/:id', name: 'medication-detail', component: () => import('../views/MedicationDetailView.vue') },
    { path: '/medications/:id/edit', name: 'medication-edit', component: () => import('../views/MedicationFormView.vue') },
    { path: '/reminders', name: 'reminders', component: () => import('../views/RemindersView.vue') },
    { path: '/reminders/new', name: 'reminder-new', component: () => import('../views/RemindersView.vue') },
    { path: '/reminders/:id/edit', name: 'reminder-edit', component: () => import('../views/RemindersView.vue') },
    { path: '/mypage', name: 'mypage', component: () => import('../views/MyPageView.vue') },
    { path: '/staff/login', name: 'staff-login', component: () => import('../views/StaffLoginView.vue') },
    { path: '/staff', name: 'staff', component: () => import('../views/StaffView.vue') },
    { path: '/staff/reservations/:id', name: 'staff-reservation', component: () => import('../views/StaffReservationView.vue') },
    { path: '/staff/chat/:id', name: 'staff-chat', component: () => import('../views/ChatView.vue') },
    { path: '/chat/:id', name: 'chat', component: () => import('../views/ChatView.vue') },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
})

export default router
