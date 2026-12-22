<script setup lang="ts">
import { useWebPushStore } from '../stores/webPush'

const push = useWebPushStore()
</script>

<template>
  <section class="panel web-push-settings" aria-labelledby="web-push-title">
    <div>
      <h2 id="web-push-title">이 기기의 웹 푸시</h2>
      <p v-if="!push.supported" class="helper">이 브라우저나 접속 환경에서는 웹 푸시를 사용할 수 없어요.</p>
      <p v-else class="helper">{{ push.subscriptionId === null ? '이 기기에 복약 알림을 받을 수 있어요.' : '이 기기에 알림 구독이 연결됐어요.' }}</p>
    </div>
    <div v-if="push.supported" class="push-actions">
      <button v-if="push.subscriptionId === null" class="btn" type="button" :disabled="push.busy" @click="push.enable()">알림 켜기</button>
      <button v-else class="btn" type="button" :disabled="push.busy" @click="push.sendTest()">테스트 알림 보내기</button>
      <button v-if="push.browserSubscribed" class="btn btn--secondary" type="button" :disabled="push.busy" @click="push.disable()">알림 끄기</button>
    </div>
    <p v-if="push.error" class="push-error" role="alert">{{ push.error }}</p>
    <p v-if="push.notice" class="helper" role="status">{{ push.notice }}</p>
  </section>
</template>

<style scoped>
.web-push-settings { display: grid; gap: 14px; margin-top: 20px; }
.web-push-settings h2 { margin: 0 0 4px; font-size: 18px; }
.push-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.push-actions button:disabled { opacity: .55; }
.push-error { margin: 0; color: var(--error-text); }
</style>
