<!-- 人机、好友房、排位和历史共用的只读复盘。搜索与沙盘都不写回正式对局。 -->
<script setup lang="ts">
import {computed,ref,shallowRef,onMounted,onBeforeUnmount,triggerRef} from 'vue'
import ChessBoard from './ChessBoard.vue'
import {labels,move,endings,type Game} from '../game'
import {notation} from '../notation'
import {analysePosition,releaseEngine} from '../engine'
import {MissingScore,assess,boardOnly,finalScore,height,nextIndex,scoreText,type Analysis} from '../review'
import {sandbox,choose,current,undo,type Session} from '../session'
import {moveHints} from '../boardView'
import {announceStep,stopVoice} from '../matchAudio'
import {playPiece} from '../pieceSound'
import type {Settings} from '../localMatch'

const props=defineProps<{frames:Game[];initial?:number;flipped?:boolean;prefs:Settings;result:string}>()
const emit=defineEmits<{close:[]}>()
// 房间心跳可能重建外层数组，复盘固定为进入时的已完成棋谱。
const frames=props.frames.map(boardOnly)
const count=frames.length-1
const cursor=ref(props.initial??Math.min(count,1))
const view=ref<'actual'|'prior'|'best'>('actual')
const data=shallowRef<(Analysis|undefined)[]>(frames.map(finalScore))
const done=computed(()=>data.value.filter(Boolean).length)
const trial=ref<Session>()
const notice=ref('')
const error=ref('')
const paused=ref(false)
let pending:AbortController|undefined
let destroyed=false
// 一次只让引擎搜索一个局面。切后台、试走或退出即取消，恢复时接着已有结果继续。
function pause(){
  paused.value=true
  pending?.abort()
  pending=undefined
}
async function run(){
  if(destroyed||pending||trial.value||document.hidden)return
  paused.value=false
  error.value=''
  const task=pending=new AbortController()
  try{
    while(!task.signal.aborted){
      const index=nextIndex(data.value,cursor.value)
      if(index<0)break
      const found=await analysePosition(frames[index]!,task.signal).catch(e=>{
        if(e instanceof MissingScore)return {kind:'missing',red:0} as const
        throw e
      })
      if(task.signal.aborted)return
      data.value[index]=found
      triggerRef(data)
    }
  }catch(e){
    if(!task.signal.aborted){
      error.value='皮卡鱼未能分析第 '+nextIndex(data.value,cursor.value)+' 手局面'
      console.warn('复盘暂停',e)
    }
  }finally{if(pending===task)pending=undefined}
}
function visibility(){
  if(document.hidden){stopVoice();pause()}
  else if(!trial.value)void run()
}
const prior=computed(()=>frames[Math.max(0,cursor.value-1)]!)
const actual=computed(()=>frames[cursor.value]!)
const before=computed(()=>data.value[cursor.value-1])
const after=computed(()=>data.value[cursor.value])
const proposal=computed(()=>{
  const best=before.value?.best
  return best?move(prior.value,best.from,best.to):undefined
})
const base=computed(()=>view.value==='prior'?prior.value:view.value==='best'&&proposal.value?proposal.value:actual.value)
const board=computed(()=>trial.value?current(trial.value):base.value)
const targets=computed(()=>trial.value&&trial.value.selected!==null&&props.prefs.legal?
  moveHints(board.value,trial.value.selected):undefined)
const judgment=computed(()=>frames.map((p,i)=>i&&p.last?
  assess(frames[i-1]!.turn,p.last,data.value[i-1],data.value[i]):undefined))
const keyMoves=computed(()=>judgment.value.flatMap((p,i)=>p?.key?[i]:[]))
const verdict=computed(()=>judgment.value[cursor.value])
const line=computed(()=>before.value?.line?.slice(1).join('　'))
function jump(at:number){
  if(at<0||at>count||trial.value)return
  stopVoice()
  if(props.prefs.sound&&Math.abs(at-cursor.value)===1)playPiece(at>cursor.value?'place':'undo')
  cursor.value=at
  view.value='actual'
}
function nextKey(){
  const next=keyMoves.value.find(i=>i>cursor.value)??keyMoves.value[0]
  if(next!==undefined)jump(next)
}
const x=(i:number)=>count?2+i/count*296:2
const y=(a:Analysis)=>36-height(a)*30
const available=(a?:Analysis)=>a&&a.kind!=='missing'
const gap=computed(()=>after.value?.kind==='missing'||before.value?.kind==='missing')
const curve=computed(()=>{
  let d=''
  data.value.forEach((a,i)=>{if(a&&available(a))d+=(available(data.value[i-1])?' L':' M')+x(i)+' '+y(a)})
  return d
})
function simulate(){
  if(base.value.end)return
  pause()
  stopVoice()
  notice.value=''
  trial.value=sandbox(base.value,frames[cursor.value-(view.value==='prior'?2:1)])
}
function leaveTrial(){
  stopVoice()
  trial.value=undefined
  void run()
}
function choosePoint(at:number){
  const s=trial.value
  if(!s)return
  const state=choose(s,at)
  notice.value=state==='long-check'?'长将请变招':state==='illegal'?'此处不能走':''
  if(state==='moved')announceStep(s.history,s.history.length-1,props.prefs,s.prior,true)
  else if(props.prefs.sound&&(state==='selected'||state==='cancelled'))playPiece(state==='selected'?'lift':'place')
}
function takeBack(){
  if(!trial.value||!undo(trial.value))return
  stopVoice();notice.value=''
  if(props.prefs.sound)playPiece('undo')
}
function back(e:Event){
  if(e instanceof KeyboardEvent&&e.key!=='Escape')return
  e.preventDefault();e.stopImmediatePropagation()
  if(trial.value)leaveTrial()
  else emit('close')
}
onMounted(()=>{
  window.addEventListener('keydown',back,true)
  window.addEventListener('chess-back',back,true)
  document.addEventListener('visibilitychange',visibility)
  void run()
})
onBeforeUnmount(()=>{
  destroyed=true;pause();stopVoice();releaseEngine()
  window.removeEventListener('keydown',back,true)
  window.removeEventListener('chess-back',back,true)
  document.removeEventListener('visibilitychange',visibility)
})
</script>

<template>
<div class="analysis" :class="{simulation:trial}">
  <div class="study-board">
    <ChessBoard :view="trial?'trial':'preview'" :game="board" :playing="!trial" :flipped="flipped"
      :selected="trial?.selected??null" :targets="targets" :show-lights="!!trial&&prefs.lights"
      :show-recent="view!=='prior'||!!trial" @choose="choosePoint">
      <span v-if="trial" class="trial-seal">沙盘</span>
    </ChessBoard>
  </div>
  <section class="paper">
    <div class="row title">
      <h2>{{trial?'复盘沙盘':'对局复盘'}}</h2>
      <button v-if="trial" @click="leaveTrial">返回复盘</button>
      <button v-else @click="emit('close')">退出复盘</button>
    </div>
    <template v-if="trial">
      <p>从第 {{cursor}} 手{{view==='prior'?'走前':view==='best'?'推荐着法后':'实战局面'}}模拟 · 已走 {{trial.history.length-1}} 手</p>
      <strong class="turn" :class="board.turn">{{board.end?endings[board.end]:labels[board.turn]+'行棋'}}</strong>
      <p role="status">{{notice||'模拟走法不会改变原局和评分'}}</p>
      <div class="row nav"><button :disabled="trial.history.length<2" @click="takeBack">悔棋</button><button @click="simulate">重置沙盘</button></div>
    </template>
    <template v-else>
      <div class="row summary"><span>{{result}} · {{count}} 手</span><span role="status">皮卡鱼 · {{done===frames.length?'分析完成':(error||paused?'已暂停':'分析中')+' '+done+'/'+frames.length}}</span></div>
      <div class="plot">
        <div class="axis"><b class="red">红优</b><b>黑优</b></div>
        <svg viewBox="0 0 300 72" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 36H300" stroke="#a99e86" stroke-dasharray="3 3"/>
          <path :d="curve" fill="none" stroke="#22655a" stroke-linejoin="round" stroke-width="2" vector-effect="non-scaling-stroke"/>
          <path :d="'M'+x(cursor)+' 0V72'" stroke="#996222" stroke-width="1.3"/>
          <circle v-for="i in keyMoves" :key="i" :cx="x(i)" :cy="y(data[i]!)" r="2.6" fill="#d4812b"/>
          <circle v-if="after&&available(after)" :cx="x(cursor)" :cy="y(after)" r="3.6" fill="#164e47" stroke="#fff7df" stroke-width="1.4"/>
        </svg>
        <input type="range" aria-label="复盘手数" min="0" :max="count" :value="cursor" @input="jump(+($event.target as HTMLInputElement).value)">
      </div>
      <div class="row position">
        <strong :class="cursor?prior.turn:''">{{cursor?'第 '+cursor+' 手 · '+labels[prior.turn]:'初始局面'}}</strong>
        <b>{{cursor?scoreText(before)+' → ':''}}{{scoreText(after)}}</b>
      </div>
      <div v-if="cursor" class="row compare">
        <button :aria-pressed="view==='prior'" @click="view='prior'">走前</button>
        <button :aria-pressed="view==='actual'" @click="view='actual'"><small>实战</small>{{notation(prior,actual.last!)}}</button>
        <button :disabled="!proposal" :aria-pressed="view==='best'" @click="view='best'"><small>皮卡鱼推荐</small>{{before?.line?.[0]??(gap?'—':'…')}}</button>
      </div>
      <div class="insight">
        <div v-if="error" class="row"><span role="alert">{{error}}</span><button @click="run">重试</button></div>
        <span v-else-if="gap">本手缺少有效评分，可继续查看其他手</span>
        <template v-else-if="cursor">
          <b :class="{caution:verdict?.key}">{{verdict?.label??'分析中…'}}{{verdict?.loss&&verdict.loss>0?' · 约失 '+verdict.loss+' 分':''}}</b>
          <span v-if="line">推荐后续　{{line}}</span>
        </template>
        <span v-else>{{after?.line?'首选　'+after.line.join('　'):'正在分析开局…'}}</span>
      </div>
      <div class="row nav">
        <button :disabled="!cursor" @click="jump(cursor-1)">上一步</button>
        <button :disabled="cursor===count" @click="jump(cursor+1)">下一步</button>
        <button :disabled="!keyMoves.length" @click="nextKey">关键手 {{keyMoves.length}}</button>
        <button class="primary" :disabled="!!base.end" @click="simulate">沙盘</button>
      </div>
      <p class="foot">{{base.end?'此局面已结束，点「走前」可进入沙盘':'拖动走势选手数 · 评分为局面估值，不计入段位'}}</p>
    </template>
  </section>
</div>
</template>
<style scoped>
.analysis{display:grid;grid-template-columns:minmax(0,1fr) clamp(364px,35vw,452px);align-items:center;gap:clamp(20px,4vw,60px);width:min(100%,1170px,calc(var(--room)*.9 + 445px))}
.study-board{position:relative;width:100%;max-width:calc(var(--room)*.9);justify-self:center}
.paper{background:#fffaf0f5;box-shadow:0 13px 42px #1d3c3626;border:1px solid #cbb38e;border-radius:15px;padding:clamp(18px,2.4vw,32px);display:grid;gap:15px;min-width:0}
.row{display:flex;align-items:center;justify-content:space-between;gap:7px}
.title h2{margin:0;font:bold 30px/1.25 var(--brush);letter-spacing:.08em}
.title button{padding:7px 12px;font-size:14px;background:transparent}
.red{color:var(--verm)}.black{color:#182b31}
.summary,.foot,.axis{font-size:13px;color:#526962}
.summary span:last-child{font-weight:bold;color:#246052}
.plot{display:grid;grid-template-columns:38px 1fr;background:linear-gradient(#b5524010 50%,#164e4710 50%);position:relative;border-radius:6px}
.axis{display:grid;align-content:space-between;padding:6px 0 6px 6px}
.plot svg{width:100%;height:91px;overflow:visible}
.plot input{position:absolute;inset:0 0 0 31px;width:calc(100% - 24px);height:100%;margin:0;opacity:0;cursor:crosshair}
.plot:focus-within{outline:2px solid #bc8a44}
.position strong,.turn{font:700 22px var(--brush)}
.position b{font-size:14px;font-variant-numeric:tabular-nums}
.compare button{display:grid;gap:2px;align-content:center;white-space:nowrap;flex:2;height:66px;padding:4px;font-size:19px;font-family:var(--brush)}
.compare small{font:13px "Microsoft YaHei",sans-serif}
.compare button:first-child{flex:1;font-family:inherit;font-size:15px}
.compare button[aria-pressed=true]{background:#e1eddf;border-color:#266b60;box-shadow:inset 0 -3px #266b60}
.insight{display:grid;gap:3px;align-content:center;min-height:48px;font-size:14px;color:#4b625c}
.insight b{color:var(--ink);font-size:16px}
.insight .caution{color:#a13e1f}
.insight button{white-space:nowrap}
.nav button{flex:1;white-space:nowrap;padding:11px 2px}
.nav button:nth-child(3){flex:1.35}
.foot{text-align:center}
@media(max-width:760px) and (orientation:portrait),(max-width:620px){
 .analysis{width:min(100%,max(308px,calc((var(--room) - 348px)*.9)),550px);grid-template-columns:minmax(0,1fr);gap:14px}
 .paper{padding:13px;gap:9px}.plot svg{height:58px}.title h2{font-size:24px}
 .title button{padding:6px 10px}.compare button{height:54px;font-size:17px}
 .position strong{font-size:18px}.position b,.summary,.foot{font-size:12px}
 .nav button{padding:9px 1px;font-size:14px}.insight{min-height:41px;gap:0}.row{gap:4px}
}
@media(orientation:landscape) and (max-height:550px){
 .paper{padding:12px;gap:6px}.plot svg{height:49px}.title h2{font-size:23px}.foot{display:none}
 .compare button{height:50px}.nav button{padding-block:7px}.insight{min-height:42px}
}
</style>
