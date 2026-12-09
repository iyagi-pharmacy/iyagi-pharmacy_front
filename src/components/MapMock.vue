<script setup lang="ts">
withDefaults(defineProps<{ selected?: string; compact?: boolean }>(), {
  selected: '한빛약국',
  compact: false,
})
</script>

<template>
  <div
    class="map"
    :class="{ 'map--compact': compact }"
    role="img"
    aria-label="대림역 주변 약국 지도 목업"
  >
    <span class="river"></span><span class="park park--one"></span
    ><span class="park park--two"></span>
    <span v-for="n in 7" :key="n" class="road" :class="`road--${n}`"></span>
    <strong class="place place--station">대림역</strong
    ><strong class="place place--stream">도림천</strong>
    <span class="pin pin--one" :class="{ selected: selected === '한빛약국' }">한빛약국</span>
    <span class="pin pin--two" :class="{ selected: selected === '온누리약국' }">온누리약국</span>
  </div>
</template>

<style scoped>
.map {
  position: relative;
  min-height: 430px;
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: 16px;
  background: #e8e1cf;
}
.map--compact {
  min-height: 300px;
}
.river,
.park,
.road,
.place,
.pin {
  position: absolute;
}
.river {
  top: -12%;
  right: 5%;
  width: 18%;
  height: 130%;
  border-radius: 45%;
  background: #cfdad3;
  transform: rotate(-10deg);
}
.park {
  background: #d8dfc3;
  transform: rotate(18deg);
}
.park--one {
  top: 14%;
  left: 8%;
  width: 16%;
  height: 21%;
}
.park--two {
  bottom: 10%;
  left: 38%;
  width: 22%;
  height: 20%;
}
.road {
  z-index: 2;
  width: 125%;
  height: 14px;
  border-radius: 20px;
  background: #fffdf5;
  transform-origin: left center;
}
.road--1 {
  top: 16%;
  left: -7%;
  transform: rotate(9deg);
}
.road--2 {
  top: 45%;
  left: -9%;
  transform: rotate(-7deg);
}
.road--3 {
  top: 70%;
  left: -8%;
  transform: rotate(5deg);
}
.road--4 {
  top: -5%;
  left: 28%;
  transform: rotate(73deg);
}
.road--5 {
  top: -4%;
  left: 59%;
  transform: rotate(96deg);
}
.road--6 {
  top: 14%;
  left: -10%;
  transform: rotate(35deg);
}
.road--7 {
  top: 85%;
  left: 13%;
  transform: rotate(-42deg);
}
.place {
  z-index: 3;
  color: #706250;
  font-size: 17px;
}
.place--station {
  left: 11%;
  bottom: 26%;
}
.place--stream {
  right: 9%;
  bottom: 9%;
}
.pin {
  z-index: 4;
  padding: 10px 16px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--raised);
  font-size: 13px;
  font-weight: 800;
  box-shadow: 0 5px 16px rgb(64 48 37 / 12%);
}
.pin::before {
  content: '+';
  display: inline-grid;
  width: 18px;
  height: 18px;
  margin-right: 6px;
  place-items: center;
  border: 1px solid currentColor;
  border-radius: 50%;
}
.pin.selected {
  border-color: var(--brand);
  background: var(--brand);
  color: white;
}
.pin--one {
  top: 25%;
  left: 39%;
}
.pin--two {
  right: 19%;
  bottom: 22%;
}
@media (max-width: 720px) {
  .map,
  .map--compact {
    min-height: 270px;
    border-radius: 12px;
  }
  .pin {
    padding: 8px 11px;
  }
}
</style>
