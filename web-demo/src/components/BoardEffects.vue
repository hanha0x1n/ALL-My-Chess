<!-- 技能反馈只读取已经结算的动作。联机同步和回放复用，棋盘翻转后按显示坐标绘制。 -->
<script setup lang="ts">
import {orient} from '../boardView'
import type {Effect} from '../variantSkills'
defineProps<{effects:Effect[];flipped?:boolean}>()
const x=(at:number,flip=false)=>orient(at,flip)%9+.5
const y=(at:number,flip=false)=>Math.floor(orient(at,flip)/9)+.5
</script>
<template>
  <svg aria-hidden="true" class="events" viewBox="0 0 9 10" preserveAspectRatio="none">
    <g v-for="(fx,i) of effects" :key="i" :class="fx.kind" :transform="'translate('+x(fx.at,flipped)+' '+y(fx.at,flipped)+')'">
      <template v-if="fx.kind==='burst'">
        <rect x="-1.48" y="-1.48" width="2.96" height="2.96" rx=".12" fill="#f5782c44" stroke="#bc3015" stroke-width=".034"/>
        <circle r="1.36" fill="#feac5280" stroke="#fff2b9" stroke-width=".1" class="wave"/>
        <path v-for="n in 16" :key="n" d="M0 -.21 L.064 -.68 0 -1.5 -.055 -.68Z" :transform="'rotate('+n*22.5+')'" fill="#f86a1b"/>
      </template>
      <template v-else>
        <line v-if="fx.kind==='mortar'&&fx.from!==undefined" :x1="x(fx.from,flipped)-x(fx.at,flipped)" :y1="y(fx.from,flipped)-y(fx.at,flipped)" x2="0" y2="0" stroke="#d15825" stroke-width=".08" stroke-dasharray=".18 .12"/>
        <circle class="wave" r=".56" fill="none" stroke="currentColor" stroke-width=".066"/>
        <path v-if="fx.kind==='shield'||fx.kind==='block'||fx.kind==='clean'" d="M0 -.5 L.41 -.34 V-.04 Q.4 .31 0 .52 Q-.4 .31 -.41 -.04 V-.34Z" fill="#2e98b780" stroke="#ecffff" stroke-width=".046"/>
        <path v-if="fx.kind==='block'" d="M.08 -.44 -.1 -.09 .08 -.04 -.12 .42" stroke="white" fill="none" stroke-width=".055"/>
        <path v-if="fx.kind==='heart'||fx.kind==='loss'" d="M0 .4 Q-.7 -.08 -.32 -.33 Q-.1 -.42 0 -.21 Q.1 -.42 .32 -.33 Q.7 -.08 0 .4Z" fill="currentColor" stroke="white" stroke-width=".034"/>
        <path v-if="fx.kind==='revive'" d="M0 -.38 V.38 M-.38 0 H.38" stroke="#fff" stroke-width=".11"/>
      </template>
    </g>
  </svg>
</template>
<style scoped>
.events{position:absolute;inset:0;width:100%;height:100%;z-index:8;pointer-events:none;overflow:hidden}
.events g{color:#0eb6d7;animation:flash .64s both}
.events .block{animation-delay:.15s}
.events .heart,.events .loss{color:#d52b57}
.events .revive,.events .clean{color:#0e9b57}
.events .mortar,.events .fuse{color:#e45e0e}
.wave{transform-box:fill-box;transform-origin:center;animation:ripple .62s ease-out both}
.block .wave{animation-delay:.15s}
@keyframes ripple{from{transform:scale(.45)}to{transform:scale(1.38)}}
@keyframes flash{0%,100%{opacity:0}18%,50%{opacity:1}}
@media(prefers-reduced-motion:reduce){.wave{animation:none}}
</style>
