<!-- 红黑合计一组得分。缺样本时断开该轴，点选任一维度可定位到本局实战着法。 -->
<script setup lang="ts">
import {computed,onMounted,onBeforeUnmount,ref} from 'vue'
import {labels,type Game} from '../game'
import {notation} from '../notation'
import {dimensions,summarize,points} from '../reviewRadar'
import type {Lesson} from '../reviewCoach'

const props=defineProps<{frames:Game[];judgments:(Lesson|undefined)[];working:boolean;error:string}>()
const emit=defineEmits<{close:[];locate:[ply:number]}>()
const modal=ref<HTMLDialogElement>()
onMounted(()=>modal.value?.showModal())
onBeforeUnmount(()=>modal.value?.close())

const stats=computed(()=>summarize(props.frames,props.judgments))
const selected=ref(0)
const active=computed(()=>stats.value.axes[selected.value]!)
const total=props.frames.length-1
const scale=Object.entries(points).map(([grade,n])=>grade+' '+n).join('　')
function moveName(i:number){
  const g=props.frames[i-1]!
  return labels[g.turn]+' '+notation(g,props.frames[i]!.last!)
}

// 六个顶点共用 0–100 刻度，中心为 0。只连相邻有效点，没下到残局时不会画出零分。
function xy(i:number,r:number){
  const angle=i*Math.PI/3
  return [180+r*Math.sin(angle),153-r*Math.cos(angle)] as const
}
const rings=[20,40,60,80,100].map(radius=>dimensions.map((_,i)=>xy(i,radius).join(',')).join(' '))
const anchors=dimensions.map((_,i)=>{
  const [x,y]=xy(i,100)
  const [lx,ly]=xy(i,148)
  return {x,y,style:{left:lx/360*100+'%',top:(i%3===0?(i===0?23:283):ly)/306*100+'%'}}
})
const dots=computed(()=>stats.value.axes.map((axis,i)=>axis.score===undefined?undefined:xy(i,axis.score)))
const edges=computed(()=>dots.value.flatMap((p,i)=>{
  const q=dots.value[(i+1)%dots.value.length]
  return p&&q?[p.join(' ')+'L'+q.join(' ')]:[]
}))
</script>

<template>
<dialog ref="modal" class="radar" aria-labelledby="radar-title" @cancel.prevent="emit('close')" @click.self="emit('close')">
  <div class="content">
    <div class="heading">
      <h2 id="radar-title">本局六维图</h2>
      <button class="dismiss" aria-label="关闭六维图" @click="emit('close')">×</button>
    </div>
    <div class="meta">
      <b>红黑合评</b>
      <span>{{!total?'本局未走子':working?'分析中':error?'已暂停':'已评'}}{{total?' '+stats.rated+' / '+total+' 手':''}}</span>
    </div>
    <div class="chart">
      <svg viewBox="0 0 360 306" aria-hidden="true" fill="none">
        <polygon :points="rings[4]" fill="#e2ecdc" opacity=".55"/>
        <polygon v-for="(ring,i) in rings" :key="i" :points="ring" :stroke="i===4?'#9c9879':'#b2bda7'" :stroke-dasharray="i===4?'none':'3 3'"/>
        <line v-for="(p,i) in anchors" :key="i" x1="180" y1="153" :x2="p.x" :y2="p.y"
          :stroke="i===selected?'#b38336':'#bcc0aa'" :stroke-width="i===selected?2:1"/>
        <g class="profile-shape">
          <path :d="edges.map(edge=>'M180 153L'+edge+'Z').join('')" fill="#197866" fill-opacity=".25"/>
          <path :d="edges.map(edge=>'M'+edge).join('')" stroke="#125d50" stroke-width="2.6" stroke-linecap="round"/>
          <template v-for="(p,i) in dots" :key="i">
            <circle v-if="p" :cx="p[0]" :cy="p[1]" :r="selected===i?6:4.5" :fill="selected===i?'#b33521':'#125d50'" stroke="#fff9eb" stroke-width="1.6"/>
          </template>
        </g>
      </svg>
      <button v-for="(axis,i) in stats.axes" :key="axis.name" class="axis-btn" :style="anchors[i]!.style"
        :aria-pressed="i===selected" :aria-label="axis.name+'，'+(axis.score===undefined?'暂无样本':axis.score+'分，'+axis.count+'手')" @click="selected=i">
        <b>{{axis.name}}</b><strong>{{axis.score??'—'}}</strong>
      </button>
    </div>
    <p class="guide">点维度查看评分依据　<span>— 暂无样本</span></p>
    <div class="details">
      <p><strong>{{active.name}} · {{active.count}} 手</strong>{{active.hint}}</p>
      <button v-if="active.example" class="example" @click="emit('locate',active.example.ply)">
        <span>{{points[active.example.grade]<points.中?'回看失误':'代表手'}} · 第 {{active.example.ply}} 手</span>
        <b>{{moveName(active.example.ply)}}</b><small>{{active.example.grade}}</small> ›
      </button>
      <p v-else class="empty">{{working?'等待更多着法完成分析':'本局暂无可评分的相关着法'}}</p>
    </div>
    <p class="formula">合并双方实战着法，逐项取平均分<br>{{scale}}</p>
  </div>
</dialog>
</template>
<style scoped>
.radar{width:min(448px,95vw);max-width:none;max-height:94svh;overflow:auto;overscroll-behavior:contain;color:#183e38;background:#fffaf0;border:1px solid #c5ad81;box-shadow:0 18px 70px #001f2470}
.content{padding:20px 22px 16px;display:grid;gap:10px;background:radial-gradient(ellipse at 50% 37%,#eff2e3,transparent 64%)}
.heading,.meta{display:flex;align-items:center;justify-content:space-between}
.heading h2{font:700 29px/1.2 var(--brush);margin:0;letter-spacing:.08em}
.dismiss{font:25px/1 sans-serif;width:34px;height:34px;padding:0;border-radius:50%;background:transparent}
.meta{font-size:13px;color:#546860;border-top:1px solid #d8cdb4;padding-top:10px}
.meta b{color:#875117;letter-spacing:.08em}
.chart{position:relative;width:100%;aspect-ratio:360/306;margin:auto}
.chart svg{position:absolute;inset:0;width:100%;height:100%}
.axis-btn{position:absolute;transform:translate(-50%,-50%);width:20%;height:16%;padding:0;display:grid;gap:0;align-content:center;background:transparent;border:1px solid transparent;line-height:1.23}
.axis-btn[aria-pressed=true]{border-color:#bd9959;background:#f9edcf;color:#923717}
.axis-btn b{font-size:15px;letter-spacing:.08em}
.axis-btn strong{font-size:17px;font-variant-numeric:tabular-nums}
.guide,.formula{font-size:12px;color:#596b62;margin:0;line-height:1.65}
.details{padding:12px;background:#f2edde;border-radius:10px;text-align:left}
.details p{font-size:14px;line-height:1.6;margin:0}
.details strong{color:#84521b;margin-right:8px;white-space:nowrap}
.example,.details .empty{display:flex;align-items:center;gap:6px;margin-top:9px;min-height:44px;width:100%;font-size:14px}
.example{padding:8px 10px;border-color:#c8bea7}
.example span{font-size:13px;font-weight:500;margin-right:auto}
.example small{font-size:12px;background:#eae6d9;color:#475d55;padding:1px 5px;border-radius:3px}
.details .empty{justify-content:center;color:#63716c;font-size:13px}
@media(max-width:415px){
 .content{padding:15px;gap:8px}.heading h2{font-size:25px}.details p{font-size:13px}
 .details{padding:10px}.axis-btn b{font-size:14px}.axis-btn strong{font-size:15px}
}
@media(max-width:355px),(orientation:landscape) and (max-width:620px){
 .content{padding:12px 9px}.example{font-size:12px;gap:3px;padding:6px}.example span,.formula{font-size:11px}
}
@media(orientation:landscape) and (max-height:550px){
 .radar{width:min(96vw,740px)}.content{grid-template-columns:46% 1fr;align-items:center;padding:12px;gap:6px 14px}
 .chart{grid-column:1;grid-row:1/6}.heading,.meta,.guide,.details,.formula{grid-column:2}.details{padding:7px}
}
</style>
