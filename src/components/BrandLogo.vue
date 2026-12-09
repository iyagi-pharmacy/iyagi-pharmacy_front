<script setup lang="ts">
withDefaults(defineProps<{ size?: 'small' | 'medium' | 'large'; light?: boolean }>(), {
  size: 'medium',
  light: false,
})
</script>

<template>
  <span class="brand-logo" :class="[`brand-logo--${size}`, { 'brand-logo--light': light }]" aria-label="AI약이">
    <svg class="brand-a" viewBox="0 0 72 72" aria-hidden="true">
      <path
        fill="currentColor"
        fill-rule="evenodd"
        d="M36 6C17.8 6 6 19.8 6 38.4c0 13.1 6.2 23.8 17.2 29.1 3.4 1.6 7.3-.8 7.3-4.6V50.4c0-2.1-1.2-4-3.1-4.9-3.7-1.8-6.4-5-7.5-9.1h32.2c-1.1 4.1-3.8 7.3-7.5 9.1-1.9.9-3.1 2.8-3.1 4.9v12.5c0 3.8 3.9 6.2 7.3 4.6C59.8 62.2 66 51.5 66 38.4 66 19.8 54.2 6 36 6Zm-15.9 22.8C22.3 20.7 28 16.1 36 16.1s13.7 4.6 15.9 12.7H20.1Z"
        clip-rule="evenodd"
      />
    </svg>
    <span class="brand-i">I</span>
    <span class="brand-character brand-character--medicine">약</span>
    <span class="brand-character">이</span>
  </span>
</template>

<style scoped>
.brand-logo {
  display: inline-flex;
  align-items: baseline;
  color: var(--brand);
  font-family: 'Noto Sans KR', sans-serif;
  font-size: 28px;
  font-weight: 900;
  line-height: 1;
  letter-spacing: -0.13em;
  white-space: nowrap;
}
.brand-character { display: inline-block; }
.brand-a { width: .94em; height: .94em; margin-right: -.08em; overflow: visible; align-self: center; }
.brand-i { display: inline-block; margin-right: .02em; font-family: Inter, sans-serif; font-size: .94em; font-weight: 900; letter-spacing: 0; }
.brand-character--medicine { position: relative; margin: 0 .02em; padding-bottom: .08em; }
.brand-character--medicine::before { content: '+'; position: absolute; top: -.4em; right: -.18em; color: var(--accent); font-size: .42em; font-weight: 900; letter-spacing: 0; }
.brand-character--medicine::after { content: ''; position: absolute; right: .02em; bottom: -.06em; left: .12em; height: .11em; border-radius: 999px; background: var(--accent); }
.brand-logo--small { font-size: 24px; }
.brand-logo--large { font-size: 48px; }
.brand-logo--light { color: var(--page); }
@media (max-width: 480px) { .brand-logo--large { font-size: 40px; } }
</style>
