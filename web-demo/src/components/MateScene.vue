<!-- 仅显示已判定的杀法。点击跳过、播放失败或等待超时均能回到原结算流程。 -->
<script lang="ts">
// 安卓直接向 window 发送返回事件。应用启动时先注册此入口，播放期间只关闭最上层的绝杀。
let activeSkip: (() => void) | undefined
export function handleMateBack(event: Event) {
  if (!activeSkip || (event instanceof KeyboardEvent && event.key !== 'Escape')) return
  event.preventDefault()
  event.stopImmediatePropagation()
  activeSkip()
}
</script>
<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import { hasVideo, words, type Finish } from '../tactics'
import {playMateSuffix,cancelMateSuffix} from '../matchAudio'
import Finale from './Finale.vue'

import { travelMs } from '../moveTiming'
import type { Step } from '../rules/movement'
const props=defineProps<{ matches:Finish[]; last?:Step }>()
// 等最后一子落稳，再播绝杀。只有已识别的杀法才进入第二段，不影响已停止的对局时钟。
const phase=ref<'landing'|'intro'|'name'|'film'>('landing')
const emit=defineEmits<{ done:[] }>()
const choice=ref(0)
const selected=computed(()=>props.matches[choice.value])
const failed=ref(false)
const surface=ref<HTMLButtonElement>()
const reduce=window.matchMedia('(prefers-reduced-motion: reduce)').matches
let timer:number
let closed=false
function finish() {
  if (closed) return
  closed=true
  window.clearTimeout(timer)
  emit('done')
}
function afterIntro(){
  if(closed)return
  if(!selected.value)return finish()
  playMateSuffix(selected.value)
  if(!hasVideo(selected.value)){
    phase.value='name'
    return
  }
  phase.value='film'
  arm()
  void nextTick(()=>surface.value?.focus({preventScroll:true}))
}
function arm() {
  window.clearTimeout(timer)
  timer=window.setTimeout(finish,selected.value && !reduce ? 3800 : 1900)
}
function select(index:number) {
  choice.value=index
  failed.value=false
  arm()
}
function fallback(event?:Event) {
  if(closed||event&&!(event.target as HTMLVideoElement).isConnected)return
  failed.value=true
  window.clearTimeout(timer)
  timer=window.setTimeout(finish,1900)
}
function play(event:Event) {
  const clip=event.currentTarget as HTMLVideoElement
  void clip.play().catch(()=>{ if (clip.isConnected) fallback() })
}
onMounted(()=>{
  activeSkip=finish
  window.addEventListener('keydown',handleMateBack,true)
  const delay=travelMs(props.last)
  if(delay)timer=window.setTimeout(()=>phase.value='intro',delay+30)
  else phase.value='intro'
})
onUnmounted(()=>{
  closed=true
  window.clearTimeout(timer)
  if(activeSkip===finish){activeSkip=undefined;cancelMateSuffix()}
  window.removeEventListener('keydown',handleMateBack,true)
})
</script>

<template>
  <div class="ending">
    <Finale v-if="phase==='intro'" key="intro" @done="afterIntro" @skip="finish"/>
    <Finale v-else-if="phase==='name' && selected" key="name" :name="words[selected]" @done="finish" @skip="finish"/>
    <button v-else-if="phase==='film' && selected" ref="surface" class="finale film" :aria-label="words[selected]+'，点击跳过'" @click="finish">
      <video v-if="!reduce && !failed" :key="selected" :src="'/finales/'+selected+'.mp4'" muted playsinline
        @loadeddata="play" @error="fallback" @ended="finish" />
      <strong :key="choice">{{ words[selected] }}</strong>
      <span>点击跳过</span>
    </button>
    <div v-if="phase==='film' && matches.length>1" class="choices" role="group" aria-label="选择杀法">
      <button v-for="(id,i) in matches" :key="id" :aria-pressed="choice===i" @click="select(i)">{{words[id]}}</button>
    </div>
  </div>
</template>

<style scoped>
.ending {position:absolute;inset:0;z-index:10;container-type:inline-size}
.film {
  position:absolute;inset:0;width:100%;height:100%;padding:0;border:0;overflow:hidden;
  display:grid;place-items:center;isolation:isolate;border-radius:2%;
  background:radial-gradient(ellipse at center,#53280ff5,#131c19db 55%,#141c1970);
}
video {position:absolute;width:112%;max-width:none;mix-blend-mode:screen;pointer-events:none;
  mask-image:linear-gradient(transparent,#000 24%,#000 76%,transparent)}
strong {z-index:1;color:#ffecb5;font:900 13cqw/1.2 var(--brush);letter-spacing:.08em;
  text-shadow:0 3px 0 #913411,0 0 18px #ee8124,0 5px 12px #1c0c00}
.film span {position:absolute;bottom:7%;font-size:clamp(12px,3cqw,17px);letter-spacing:.18em;color:#fff3d0}
.choices {position:absolute;top:68%;width:100%;display:flex;flex-wrap:wrap;justify-content:center;gap:6px;z-index:6}
.choices button {color:#ffedbe;border:1px solid #d8b774;background:#272010ef;padding:7px 12px;font-size:clamp(12px,3.5cqw,17px)}
.choices [aria-pressed=true] {background:#f8d894;color:#422710}
@media(prefers-reduced-motion:no-preference){
  strong {animation:stamp .36s ease-out both}
  @keyframes stamp {from {opacity:.1;transform:scale(1.5) rotate(-6deg)} 70%{transform:scale(.93)}}
}
</style>
