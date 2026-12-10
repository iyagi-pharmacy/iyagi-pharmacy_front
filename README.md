# iyagi-pharmacy_front

This template should help get you started developing with Vue 3 in Vite.

## Recommended IDE Setup

[VS Code](https://code.visualstudio.com/) + [Vue (Official)](https://marketplace.visualstudio.com/items?itemName=Vue.volar) (and disable Vetur).

## Recommended Browser Setup

- Chromium-based browsers (Chrome, Edge, Brave, etc.):
  - [Vue.js devtools](https://chromewebstore.google.com/detail/vuejs-devtools/nhdogjmejiglipccpnnnanhbledajbpd)
  - [Turn on Custom Object Formatter in Chrome DevTools](http://bit.ly/object-formatters)
- Firefox:
  - [Vue.js devtools](https://addons.mozilla.org/en-US/firefox/addon/vue-js-devtools/)
  - [Turn on Custom Object Formatter in Firefox DevTools](https://fxdx.dev/firefox-devtools-custom-object-formatters/)

## Type Support for `.vue` Imports in TS

TypeScript cannot handle type information for `.vue` imports by default, so we replace the `tsc` CLI with `vue-tsc` for type checking. In editors, we need [Volar](https://marketplace.visualstudio.com/items?itemName=Vue.volar) to make the TypeScript language service aware of `.vue` types.

## Customize configuration

See [Vite Configuration Reference](https://vite.dev/config/).

## Project Setup

```sh
npm install
```

### Compile and Hot-Reload for Development

```sh
npm run dev
```

### Type-Check, Compile and Minify for Production

```sh
npm run build
```

### Lint with [ESLint](https://eslint.org/)

```sh
npm run lint
```

### Vue 단위·컴포넌트 테스트

Vitest, Vue Test Utils, jsdom으로 TypeScript 로직과 Vue 컴포넌트를 테스트합니다.

```sh
# 변경을 감지해 테스트를 다시 실행 (종료: q)
npm test

# 전체 테스트를 한 번 실행 (CI에서도 사용)
npm run test:unit

# 특정 테스트 파일만 실행
npm run test:unit -- src/components/__tests__/FilePicker.spec.ts
```

테스트 파일은 `src/` 아래에 `*.spec.ts` 또는 `*.test.ts`로 작성합니다.
`describe`, `it`, `expect`, `vi` 등은 `vitest`에서 직접 import합니다.
`@/`는 `src/` 경로로 해석되며, `.vue` 파일을 import해 `mount()`할 수 있습니다.
예제는 `src/components/__tests__/FilePicker.spec.ts`를 참고하세요.

`src/test/setup.ts`에서 각 테스트가 끝나면 마운트한 컴포넌트를 자동 해제합니다.
테스트 설정은 `vitest.config.ts`에 있으며 개발용 DevTools 플러그인은 로드하지 않습니다.
Vite의 경로 별칭이나 Vue 플러그인 설정을 변경하면 테스트 설정도 함께 확인하세요.
`npm run type-check`와 `npm run build`는 `tsconfig.vitest.json`을 통해 테스트 코드의 타입도 검사합니다.

jsdom은 DOM을 모사하는 환경이므로 실제 브라우저의 지도 SDK, 화면 배치,
서버 연동·접근 권한과 전체 사용자 흐름은 별도의 통합·E2E 검증이 필요합니다.
