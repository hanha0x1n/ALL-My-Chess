<!-- 播放可跳过的“绝杀”动画，预览和实战结算共用。结束时通知 App.vue。
     这里只管理播放过程，胜负由局面数据决定。 -->
<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'

defineProps<{name?:string}>()
const emit = defineEmits<{ done: []; skip: [] }>()
const overlay = ref<HTMLButtonElement>()
let timer: number
onMounted(() => {
  overlay.value?.focus({ preventScroll: true })
  // 即使系统关闭动画，仍然会自动收起。
  timer = window.setTimeout(() => emit('done'), 1650)
})
// 跳过动画会卸载组件，清掉定时器可避免重复通知。
onUnmounted(() => window.clearTimeout(timer))
</script>

<template>
  <button ref="overlay" type="button" class="finale" :aria-label="(name||'绝杀')+'，点击跳过'"
    @click="emit('skip')" @keydown.esc.stop.prevent="emit('skip')">
    <svg viewBox="0 0 440 240" aria-hidden="true">
      <defs>
        <linearGradient id="gold" x2="0" y2="1">
          <stop stop-color="#fffbe0"/><stop offset=".4" stop-color="#ffde76"/>
          <stop offset=".72" stop-color="#ffac32"/><stop offset="1" stop-color="#fff1a9"/>
        </linearGradient>
        <linearGradient id="streak">
          <stop stop-color="#ee7200" stop-opacity="0"/><stop offset=".55" stop-color="#fff0af"/>
          <stop offset="1" stop-color="#ffae00" stop-opacity="0"/>
        </linearGradient>
      </defs>
      <!-- 先扫出底色，再盖上字形，最后闪过亮光。 -->
      <g class="brush" transform="rotate(-10 220 120)">
        <path fill="#34190f" d="M4 136 68 120 36 117 123 99 96 96 300 81 262 90 430 83 356 101 409 100 293 131 341 130 156 151 179 145 19 151 73 137Z"/>
        <path fill="#8c3314" d="M0 132 194 107 132 108 440 84 248 123 288 125 35 145 95 133Z"/>
        <path fill="#e77e24" d="M12 152 190 129 149 139 384 110 268 130Z"/>
      </g>
      <g class="letters" fill="url(#gold)" stroke="#7b310b" stroke-width="4" stroke-linejoin="round" paint-order="stroke">
        <text v-if="name" x="220" y="122" text-anchor="middle" dominant-baseline="central"
          :font-size="name.length===2?162:name.length===3?126:100" font-weight="bold" font-family="var(--brush)">{{name}}</text>
        <g v-else>
        <!-- 两字错落排布，用收尖的笔画保留小屏轮廓。 -->
        <g transform="translate(68 11) skewX(-9)">
          <path d="M46 17 68 28 35 64 53 61 71 42 85 54 38 99 71 89 64 101 18 119 11 103 44 73 19 83 12 68Q31 50 46 17ZM12 137 74 111 70 123 20 154Z"/>
          <path fill-rule="evenodd" d="M100 14 121 22 112 34 140 27 157 38 129 65 155 60 170 71 155 111 88 117 91 105 138 97 146 76 92 84 91 70 112 67 128 45 102 49 72 73 69 68ZM111 77 128 74 124 105 109 106Z"/>
          <path d="M75 69 96 76 93 135 Q98 145 146 132 L166 102 169 138 Q161 157 94 157Q71 155 74 132Z"/>
        </g>
        <g transform="translate(218 63) skewX(-9)">
          <path d="M123 5 147 17Q102 59 17 73L10 68Q79 42 123 5Z M40 13 Q139 35 156 51 L159 70 Q105 44 37 19Z"/>
          <path d="M9 88 151 63 172 78 15 105Z M77 57 99 62 99 147 Q97 168 80 173 L48 147 77 151Z M51 105 70 116 Q38 146 0 150 L4 144Z M112 101 Q157 110 171 134 L164 154 109 109Z"/>
        </g>
        </g>
      </g>
      <path class="flash" fill="url(#streak)" d="M0 159 234 104 440 69 218 125Z"/>
    </svg>
  </button>
</template>

<style scoped>
.finale {
  position:absolute; inset:0; z-index:5; width:100%; height:100%; padding:0; border:0;
  background:radial-gradient(ellipse closest-side,#36180955,transparent); cursor:pointer;
  animation:fade 1.65s both; -webkit-tap-highlight-color:transparent;
}
.finale:focus {outline:none}
.finale:focus-visible {outline:2px solid #ffe394;outline-offset:-3px}
svg {width:50%; height:auto; overflow:visible; filter:drop-shadow(0 3px 3px #421c0da6)}
.brush,.flash,.letters { transform-origin:center }
.brush { animation:sweep .31s .12s both }
.letters { filter:drop-shadow(0 5px 0 #73320d); animation:stamp .33s .19s both }
.flash { animation:shine .48s .3s both;filter:drop-shadow(0 0 9px #ffbb30) }
/* 对应笔刷、文字、亮光和整层淡出四段动画。 */
@keyframes sweep {
  from { transform:rotate(-10deg) scaleX(0) }
  to { transform:rotate(-10deg) scaleX(1) }
}
@keyframes stamp {
  0% {opacity:0;transform:scale(1.65)}
  64% {opacity:1;transform:scale(.93)}
  100% {transform:scale(1)}
}
@keyframes shine {
  0% {opacity:0;transform:translate(-24%,7%)}
  26% {opacity:1}
  100% {opacity:0;transform:translate(20%,-5%)}
}
@keyframes fade {
  0%,100% {opacity:0}
  12%,82% {opacity:1}
}
@media(prefers-reduced-motion:reduce) {
  .finale,.brush,.letters {animation:none}
  .flash {display:none}
}
</style>
