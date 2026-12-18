<!-- 同机对局与好友联机入口。选择时限与下方阵营，续局和新开局分开处理。 -->
<script setup lang="ts">
import { ref } from 'vue'
import PositionEditor from './PositionEditor.vue'
import { levels, type Options } from '../positionCode'
import { presets } from '../localMatch'
defineProps<{ summary:string; warning:string }>()
const emit = defineEmits<{ start:[preset:number,black:boolean,mode:Options]; resume:[]; settings:[]; friends:[fen?:string] }>()
const mode = ref(0)
const black = ref(false)
const computer=ref(false)
const editing=ref(false)
const level=ref(1)
const fen=ref<string>()
function useBoard(text:string){fen.value=text;editing.value=false}
</script>

<template>
  <PositionEditor v-if="editing" :initial="fen" @apply="useBoard" @close="editing=false"/>
  <div v-else class="home">
    <div class="scene">
      <svg class="sky" viewBox="0 0 500 200" aria-hidden="true">
        <circle fill="#bd442a" opacity=".83" cx="86" cy="85" r="66"/>
        <path fill="#153934" d="M302 55q16-3 23 6 6-9 21-12-13 5-20 17-9-9-24-11M371 45q8-2 15 3 3-6 13-8-9 4-13 12-5-5-15-7M403 74q14-3 21 3 4-8 16-11-11 6-15 16-10-8-22-8M273 31q6-2 11 2 3-5 10-6-7 4-10 9-6-4-11-5"/>
      </svg>
      <h1>中国象棋<span class="stamp">弈</span></h1>
      <div class="still" aria-hidden="true">
        <i class="black-general"></i><i class="red-horse"></i><i class="red-general"></i>
      </div>
    </div>
    <div class="paper">
      <div class="caption"><h2>{{computer?'人机对战':'本地对局'}}</h2>
        <button class="gear" @click="emit('settings')"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h5m5 0h8M3 12h11m5 0h2M3 18h3m5 0h10"/><circle cx="10.5" cy="6" r="2.4"/><circle cx="16.5" cy="12" r="2.4"/><circle cx="8.5" cy="18" r="2.4"/></svg>设置</button>
      </div>
      <div class="modes" aria-label="对局模式">
        <button :aria-pressed="!computer" @click="computer=false">双人同机</button>
        <button :aria-pressed="computer" @click="computer=true">人机对战</button>
        <button @click="emit('friends',fen)">好友联机</button>
      </div>
      <div class="custom"><span>{{fen?'自定义':'标准开局'}} · {{fen?.includes(' b ')?'黑':'红'}}方先行</span>
        <button v-if="fen" @click="fen=undefined">恢复标准</button>
        <button @click="editing=true">{{fen?'编辑棋局':'自定义棋局'}}</button>
      </div>
      <fieldset v-if="computer" class="difficulty"><legend>皮卡鱼 · 本地计算</legend>
        <div class="choices"><button v-for="(name,i) in levels" :key="name" :aria-pressed="level===i" @click="level=i">{{name}}</button></div>
      </fieldset>
      <div v-if="summary" class="resume">
        <span>{{ summary }}</span>
        <button @click="emit('resume')">继续上一局</button>
      </div>
      <fieldset><legend>对局时限 <span class="opening">首手 {{presets[mode]?.opening}} 秒{{presets[mode]?.sandbox ? '' : ' · 实战无沙盘'}}</span></legend>
        <div class="choices">
          <button v-for="(rule,i) in presets" :key="rule.name" :aria-pressed="mode===i" @click="mode=i">
            <strong>{{rule.name}}</strong><span>局 {{rule.minutes}} 分</span><span>步 {{rule.seconds}} 秒</span>
          </button>
        </div>
      </fieldset>
      <fieldset class="sides"><legend>下方执子</legend>
        <div class="choices">
          <button :aria-pressed="!black" @click="black=false"><i></i>红方</button>
          <button :aria-pressed="black" @click="black=true"><i></i>黑方</button>
        </div>
      </fieldset>
      <p v-if="warning" role="alert">{{warning}}</p>
      <button class="primary begin" @click="emit('start',mode,black,{fen,difficulty:computer?level:undefined})">{{summary ? '另开新局' : '开始对局'}}</button>
    </div>
    <small>v6.11.1</small>
  </div>
</template>

<style scoped>
.home {position:relative;width:min(1100px,96vw);display:grid;grid-template-columns:1.25fr 1fr;align-items:center;gap:6%;padding-block:12px 26px}
small {position:absolute;bottom:0;right:8px;color:#fff8e4;text-shadow:0 1px 4px #153631}
.scene {position:relative;container-type:inline-size;aspect-ratio:1.14;width:100%;isolation:isolate;overflow:clip}
.sky {position:absolute;left:0;top:0;width:100%}
h1 {position:absolute;top:22%;left:3%;font:900 20cqw/1.2 var(--brush);letter-spacing:.035em;color:#102f2d;white-space:nowrap;text-shadow:1px 2px 1px #fff5dc}
.stamp {vertical-align:top;width:7cqw;height:8cqw;font-size:5.1cqw;margin:3cqw 0 0 2cqw;text-shadow:none}
.still {position:absolute;inset:49% 0 0}
.still::before {content:"";position:absolute;inset:-50% -12%;transform:perspective(600px) rotateX(57deg) rotateZ(-14deg);background:repeating-linear-gradient(#173c3990 0 2px,transparent 2px 20cqw),repeating-linear-gradient(90deg,#173c3990 0 2px,transparent 2px 20cqw),#efe0ba90;mask-image:radial-gradient(ellipse,#000 15%,transparent 68%)}
.still i {position:absolute;width:29%;aspect-ratio:1;background:url('/pieces.png') 66.6667% 0/700% 200%;filter:drop-shadow(0 1.7cqw 0 #956132) drop-shadow(.7cqw 2cqw 1.1cqw #0925238a);transform:rotateX(40deg) rotate(12deg)}
.black-general {left:48%;top:0}
.still .red-general {left:26%;top:28%;width:34%;background-position-y:100%;transform:rotateX(39deg) rotate(-12deg)}
.still .red-horse {left:8%;top:4%;width:23%;background-position:16.6667% 100%;transform:rotateX(41deg) rotate(-22deg)}
.paper {background:linear-gradient(120deg,#fffdf3ef,#fff7e6ee),url('/mountains.jpg') top/cover;border-radius:16px;border:1px solid #bea77e;outline:1px solid #bc935477;outline-offset:-8px;padding:clamp(26px,3.5vw,46px);box-shadow:0 16px 42px #0c302b32}
.caption,.choices,.resume,.sides {display:flex;align-items:center;justify-content:space-between;gap:10px}
h2 {margin:0;font-size:clamp(26px,3vw,34px);letter-spacing:.09em}
.modes {display:grid;grid-template-columns:repeat(3,1fr);gap:5px;margin-top:12px}
.modes button {font-size:clamp(13px,1.35vw,16px);padding:11px 2px}
.modes [aria-pressed=true] {background:var(--ink);color:#fff9e7}
.custom {display:flex;align-items:center;gap:5px;border-bottom:1px solid #ae93615c;margin-top:6px}
.custom span {flex:1;font-size:13px;color:#52655c}
.custom button {border:none;background:transparent;color:var(--verm);font-size:14px;padding:9px 2px}
@media(max-height:780px){.paper fieldset{margin-top:11px}.paper .begin{margin-top:16px}.paper .choices button{padding-block:8px}}
@media(max-width:380px){h2{font-size:22px}.caption{gap:5px}}
.gear {border:0;background:none;padding:8px 0}
.gear svg {stroke:currentColor;stroke-width:1.7;fill:none;width:19px;height:19px}
.sub {font-size:14px;color:#57675d;border-bottom:1px solid #ae93615c;padding-bottom:18px;margin-top:4px;letter-spacing:.06em}
fieldset {padding:0;margin:22px 0 0;border:0;min-width:0}
legend {padding:0;font-size:15px;font-weight:600;margin-bottom:10px}
.opening {margin-left:6px;color:#815026;font-size:13px;font-weight:500}
.choices button {flex:1;flex-direction:column;gap:1px;padding:13px 2px;border:1px solid #ae93616b;background:#fffaf1;color:#344942}
.choices strong {font-size:17px;margin-bottom:4px}
.choices span {font-size:13px;font-weight:400}
.choices [aria-pressed=true] {background:#e0ebe0;border-color:#246055;box-shadow:inset 0 0 0 .5px #246055;color:#12473e}
.sides legend {float:left;margin:0}
.sides .choices {width:68%}
.sides button {flex-direction:row;gap:6px;padding:11px 0}
.sides i {width:12px;height:12px;background:var(--verm);border-radius:50%}
.sides button+button i {background:#1e292c}
.begin {margin-top:26px;width:100%;font-size:19px;padding:15px;letter-spacing:.16em;outline:1px solid #ebce8f80;outline-offset:-5px}
.resume {margin-top:12px;font-size:14px;flex-wrap:wrap}
.resume button {padding:9px;color:var(--verm);border-color:#a4322366}
[role=alert] {color:#9b3523;font-size:14px;margin-top:6px}
@media (max-width:740px),(orientation:portrait) {
 .home {width:min(94vw,430px);grid-template-columns:1fr;gap:0;padding-block:0 22px}
 .scene {width:min(100%,47svh);justify-self:center;aspect-ratio:2.25}
 h1 {top:32%}
 .still {display:none}
 .sky {top:-5%}
 .paper {padding:24px 25px 27px}
 fieldset {margin-top:16px}
 .sub {padding-bottom:12px;margin-top:1px}
 .begin {margin-top:18px}
}
@media(max-height:660px) {
 .paper {padding-block:14px 18px}
 fieldset,.begin {margin-top:10px}
 .choices button,.begin {padding-block:8px}
 .sub {display:none}
}
@media(orientation:landscape) and (max-height:530px) {
 .home {width:min(97vw,835px);grid-template-columns:1fr 1.38fr;gap:3%;padding:0}
 .scene {width:100%;aspect-ratio:1.14}
 .still {display:block}
 h1 {top:21%}
 small {left:6px}
 .paper {padding:10px 18px 15px}
 legend {margin-bottom:5px;font-size:13px}
 .choices button,.begin {padding-block:5px}
 .choices span {font-size:12px}
 .choices strong {font-size:14px;margin:0}
 h2 {font-size:22px}
 .resume {margin-top:0}
}
@media (max-height:660px) {
 .paper .modes {margin-top:4px}
 .paper .modes button,.paper .custom button {padding-block:5px}
 .paper .custom {margin-top:3px}
 .paper .choices button {padding-block:5px}
 .paper .begin,.paper fieldset {margin-top:8px}
}
@media (orientation:landscape) and (max-height:420px) {
 .paper {padding:10px 16px}
 .paper .gear,.paper .choices button,.paper .custom button {padding-block:3px}
 .paper legend {margin-bottom:3px}
 .paper .begin,.paper fieldset {margin-top:5px}
 .paper .begin {padding-block:6px;font-size:16px}
 .paper .caption h2 {font-size:19px}
 .paper .choices button {gap:0}
 .paper .choices strong {margin-bottom:0}
 .paper .modes button {padding-block:4px}
 .paper .sides button {padding-block:4px}
 .paper .difficulty legend {display:none}
}
@media (orientation:portrait) and (max-height:610px) {
 .scene {width:74%;aspect-ratio:2.7}
 .paper .difficulty legend {display:none}
 .paper legend {margin-bottom:4px}
 .paper .gear {padding-block:4px}
}
</style>
