import { fileURLToPath, URL } from 'node:url'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  // 테스트용 .vue 파일 변환 지원 및 개발용 DevTools 로드 제외
  plugins: [vue()],
  resolve: {
    alias: {
      // 앱과 동일한 @/ → src/ 경로 별칭 적용
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  test: {
    // document, File 등 DOM API를 사용하는 컴포넌트의 테스트 환경
    environment: 'jsdom',
    include: ['src/**/*.{test,spec}.ts'],
    // 각 테스트 파일 실행 전 공통 정리 훅 등록
    setupFiles: ['./src/test/setup.ts'],
    // 다음 테스트 실행 전 vi.spyOn 등으로 교체한 구현의 원본 복원
    restoreMocks: true,
  },
})
