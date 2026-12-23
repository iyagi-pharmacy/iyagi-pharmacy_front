import { enableAutoUnmount } from '@vue/test-utils'
import { afterEach } from 'vitest'

// 각 테스트 종료 후 mount한 컴포넌트 해제 및 수명 주기 정리
enableAutoUnmount(afterEach)
