<!-- 仅显示已判定的杀法。点击跳过、播放失败或等待超时均能回到原结算流程。 -->
<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { words, type Finish } from '../tactics'
import Finale from './Finale.vue'

const props=defineProps<{ matches:Finish[] }>()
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
function arm() {
  window.clearTimeout(timer)
  timer=window.setTimeout(finish,selected.value && !reduce ? 3800 : 1900)
}
function select(index:number) {
  choice.value=index
  failed.value=false
  arm()
}
function fallback() {
  failed.value=true
  window.clearTimeout(timer)
  timer=window.setTimeout(finish,1900)
}
function play(event:Event) {
  const clip=event.currentTarget as HTMLVideoElement
  void clip.play().catch(()=>{ if (clip.isConnected) fallback() })
}
onMounted(()=>{ surface.value?.focus({preventScroll:true}); arm() })
onUnmounted(()=>{ closed=true; window.clearTimeout(timer) })
</script>

<template>
  <div class="ending" @keydown.esc.stop.prevent="finish">
    <Finale v-if="!selected || failed" @done="finish"/>
    <button v-else ref="surface" class="finale film" :aria-label="words[selected]+'，点击跳过'" @click="finish">
      <video v-if="!reduce" :key="selected" :src="'/finales/'+selected+'.mp4'" muted playsinline
        @loadeddata="play" @error="fallback" @ended="finish" />
      <strong :key="choice">{{ words[selected] }}</strong>
      <span>点击跳过</span>
    </button>
    <div v-if="matches.length>1" class="choices" role="group" aria-label="选择杀法">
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
