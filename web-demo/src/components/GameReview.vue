<!-- 人机、好友房、排位和历史共用的只读复盘。搜索与沙盘都不写回正式对局。 -->
<script setup lang="ts">
import {lesson,acceptance,good,poor,type Lesson,type Variation} from '../reviewCoach'
import {nextTick,computed,ref,shallowRef,onMounted,onBeforeUnmount,triggerRef} from 'vue'
import ChessBoard from './ChessBoard.vue'
import ReviewRadar from './ReviewRadar.vue'
import {labels,move,endings,type Game} from '../game'
import {notation} from '../notation'
import {analysePosition,releaseEngine} from '../engine'
import {MissingScore,boardOnly,finalScore,height,nextIndex,scoreText,type Analysis} from '../review'
import {sandbox,choose,current,undo,type Session} from '../session'
import {moveHints} from '../boardView'
import {useMoveNotice} from '../useMoveNotice'
import {stopVoice,voiceFor} from '../matchAudio'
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
const working=ref(false)
const done=computed(()=>data.value.filter(Boolean).length)
const trial=ref<Session>()
const notice=ref('')
const {notice:call,hideNotice,announceMove}=useMoveNotice()
// 只有主动向前播放才触发棋盘反馈。分析刷新、回退、切换筛选和返回都保持静态。
const played=shallowRef<Game>()
function quiet(){
  played.value=undefined
  hideNotice()
  stopVoice()
}
function forward(line:Game[],at:number,previous?:Game){
  played.value=line[at]
  announceMove(line,at,props.prefs,previous,true)
}
const error=ref('')
const paused=ref(false)
let pending:AbortController|undefined
let destroyed=false
// 一次只让引擎搜索一个局面。切后台、试走或退出即取消，恢复时接着已有结果继续。
function pause(){
  stopDemo()
  paused.value=true
  pending?.abort()
  pending=undefined
}
async function run(){
  if(destroyed||pending||trial.value||document.hidden)return
  paused.value=false
  working.value=true
  error.value=''
  const task=pending=new AbortController()
  try{
    // 恢复时补齐在额外验算期间被打断的手数。
    for(let i=1;i<=count&&!task.signal.aborted;i++)await evaluateHand(i,task.signal)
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
      await evaluateHand(index,task.signal)
      if(!task.signal.aborted)await evaluateHand(index+1,task.signal)
      // 跳转时前两手的估值可能稍后才到，补判是否抓住了上一手失误。
      if(!task.signal.aborted&&judgment.value[index+2]?.grade==='中'){
        judgment.value[index+2]=lesson(frames,index+2,data.value[index+1],data.value[index+2],undefined,found)
        triggerRef(judgment)
      }
    }
  }catch(e){
    if(!task.signal.aborted){
      error.value='皮卡鱼未能分析第 '+nextIndex(data.value,cursor.value)+' 手局面'
      console.warn('复盘暂停',e)
    }
  }finally{if(pending===task){pending=undefined;working.value=false}}
}
function visibility(){
  if(document.hidden){quiet();pause()}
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
const board=computed(()=>trial.value?current(trial.value):demo.value?.boards[tick.value]??base.value)
const targets=computed(()=>trial.value&&trial.value.selected!==null&&props.prefs.legal?
  moveHints(board.value,trial.value.selected):undefined)
// 两侧局面都算完再评价这一手。缓存成品，切换筛选和播放模拟无需重算。
const judgment=shallowRef<(Lesson|undefined)[]>(frames.map(()=>undefined))
const radar=ref(false)
// 逐手评语就地写入 shallowRef。打开图表时才创建快照，让后续完成的评分也能刷新。
const radarJudgments=computed(()=>judgment.value.slice())
function locate(ply:number){
  radar.value=false
  filter.value='全局'
  jump(ply,true)
}
const verdict=computed(()=>judgment.value[cursor.value])
const filter=ref<'好差棋'|'好棋'|'差棋'|'全局'>(props.initial===undefined?'好差棋':'全局')
const filters=['好差棋','好棋','差棋','全局'] as const
const keyMoves=computed(()=>judgment.value.flatMap((p,i)=>p&&p.grade!=='中'?[i]:[]))
const visible=computed(()=>filter.value==='全局'?frames.slice(1).map((_,i)=>i+1):
  keyMoves.value.filter(i=>filter.value==='好差棋'||(filter.value==='好棋'?good:poor)(judgment.value[i]!.grade)))
let follow=props.initial===undefined
let awaitingFilter=false
function stopFollowing(){follow=awaitingFilter=false}
const strip=ref<HTMLElement>()
function center(){
  void nextTick(()=>{
    const row=strip.value,el=row?.querySelector<HTMLElement>('[aria-current=true]')
    if(row&&el)row.scrollLeft=el.offsetLeft-(row.clientWidth-el.clientWidth)/2
  })
}
function selectFilter(f:typeof filters[number]){
  filter.value=f
  follow=false
  awaitingFilter=!visible.value.length
  if(!visible.value.includes(cursor.value)&&visible.value.length)jump(visible.value[0]!,true)
  center()
}
async function evaluateHand(i:number,signal:AbortSignal){
  const a=data.value[i-1],b=data.value[i]
  if(!a||!b||judgment.value[i]||a.kind==='missing'||b.kind==='missing')return
  const pos=acceptance(frames[i-1]!,frames[i]!,a,b)
  let branch
  if(pos){
    try{branch={pos,score:await analysePosition(pos,signal)}}
    catch(e){if(!signal.aborted)console.warn('跳过未验证的弃子变化',e)}
  }
  if(signal.aborted)return
  judgment.value[i]=lesson(frames,i,a,b,branch,data.value[i-2])
  triggerRef(judgment)
  if((follow||awaitingFilter)&&!trial.value&&!demo.value&&visible.value.length){
    cursor.value=visible.value[0]!
    follow=awaitingFilter=false
    center()
  }
}

// AI 模拟使用固定变化，沙盘仍允许自由试走。暂停或退出时清除待播放的下一手。
const demo=shallowRef<Variation>()
const tick=ref(0)
const running=ref(false)
let timer:number|undefined
let playback=0
function stopDemo(){
  playback++
  clearTimeout(timer)
  running.value=false
}
function playDemo(){
  if(!demo.value)return
  if(tick.value>=demo.value.names.length){quiet();tick.value=0}
  running.value=true
  const token=++playback
  const line=demo.value
  // 不截断较长的战术语音。暂停、换线、退出后，旧回调不能推进新变化。
  timer=window.setTimeout(async()=>{
    await voiceFor(line.boards[tick.value]!)
    if(token!==playback||line!==demo.value)return
    tick.value++
    forward(line.boards,tick.value,frames[cursor.value-2])
    if(tick.value<line.names.length)playDemo()
    else stopDemo()
  },1050)
}
function showDemo(line:Variation){
  follow=false
  stopDemo()
  quiet()
  demo.value=line
  tick.value=0
  playDemo()
}
function exitDemo(){
  stopDemo()
  quiet()
  demo.value=undefined
}
function seek(n:number){
  stopDemo()
  if(!demo.value||tick.value===n)return
  quiet()
  if(n>tick.value)forward(demo.value.boards,n,frames[cursor.value-2])
  else if(props.prefs.sound)playPiece('undo')
  tick.value=n
}
const demoCaption=computed(()=>{
  const line=demo.value,n=tick.value
  if(!line||!n)return '走前局面'
  const start=line.boards[n-1]!,now=line.boards[n]!
  const taken=start.pieces.find(p=>p.id===now.capturedId)
  return labels[start.turn]+' '+line.names[n-1]+(taken?' · 吃'+taken.name:'')+
    (now.end?' · '+endings[now.end]:now.checked?' · 将军':'')
})
function jump(at:number,silent=false){
  follow=awaitingFilter=false
  if(at<0||at>count||trial.value)return
  quiet()
  if(!silent&&at>cursor.value)forward(frames,at)
  else if(!silent&&props.prefs.sound&&at===cursor.value-1)playPiece('undo')
  cursor.value=at
  center()
  view.value='actual'
}
function compare(mode:typeof view.value){
  if(mode===view.value)return
  quiet()
  view.value=mode
  if(mode==='actual')forward(frames,cursor.value)
  if(mode==='best'&&proposal.value)forward([prior.value,proposal.value],1,frames[cursor.value-2])
}
// 只在筛选结果中翻页，初始局面与完整逐手导航可由全局或走势进入。
const paging=computed(()=>filter.value!=='全局'&&visible.value.length>0)
const prev=computed(()=>paging.value?visible.value.filter(i=>i<cursor.value).at(-1):cursor.value>0?cursor.value-1:undefined)
const next=computed(()=>paging.value?visible.value.find(i=>i>cursor.value):cursor.value<count?cursor.value+1:undefined)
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
  follow=awaitingFilter=false
  if(base.value.end)return
  pause()
  quiet()
  notice.value=''
  trial.value=sandbox(base.value,frames[cursor.value-(view.value==='prior'?2:1)])
}
function leaveTrial(){
  quiet()
  trial.value=undefined
  void run()
}
function choosePoint(at:number){
  const s=trial.value
  if(!s)return
  const state=choose(s,at)
  notice.value=state==='long-check'?'长将请变招':state==='illegal'?'此处不能走':''
  if(state==='moved')announceMove(s.history,s.history.length-1,props.prefs,s.prior,true)
  else if(props.prefs.sound&&(state==='selected'||state==='cancelled'))playPiece(state==='selected'?'lift':'place')
}
function takeBack(){
  if(!trial.value||!undo(trial.value))return
  quiet();notice.value=''
  if(props.prefs.sound)playPiece('undo')
}
function back(e:Event){
  if(e instanceof KeyboardEvent&&e.key!=='Escape')return
  e.preventDefault();e.stopImmediatePropagation()
  if(radar.value)radar.value=false
  else if(trial.value)leaveTrial()
  else if(demo.value)exitDemo()
  else emit('close')
}
onMounted(()=>{
  window.addEventListener('keydown',back,true)
  window.addEventListener('chess-back',back,true)
  document.addEventListener('visibilitychange',visibility)
  center()
  void run()
})
onBeforeUnmount(()=>{
  destroyed=true;pause();quiet();releaseEngine()
  window.removeEventListener('keydown',back,true)
  window.removeEventListener('chess-back',back,true)
  document.removeEventListener('visibilitychange',visibility)
})
</script>

<template>
<div class="analysis" :class="{simulation:trial}">
  <div class="study-board">
    <ChessBoard :view="trial||played===board?'trial':'preview'" :game="board" :playing="!trial" :flipped="flipped"
      :selected="trial?.selected??null" :targets="targets" :show-lights="!!trial&&prefs.lights"
      :show-recent="demo?tick>0:view!=='prior'||!!trial" @choose="choosePoint">
      <span v-if="trial" class="trial-seal">沙盘</span>
    </ChessBoard>
    <div v-if="call" :key="call.id" class="call" role="status"><span>{{call.text}}</span></div>
  </div>
  <section class="paper" @pointerdown="stopFollowing" @keydown="stopFollowing">
    <div class="row title">
      <h2>{{trial?'复盘沙盘':demo?'AI 模拟':'对局复盘'}}</h2>
      <button v-if="trial" @click="leaveTrial">返回复盘</button>
      <button v-else-if="demo" @click="exitDemo">返回复盘</button>
      <template v-else>
        <button class="radar-entry" aria-label="本局六维图" aria-haspopup="dialog" @click="radar=true">
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 1 18 5.5V14.5L10 19 2 14.5V5.5Z" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M10 4 14 8 16 13 10 14 5 13 7 8Z"/></svg>
          六维图
        </button>
        <button @click="emit('close')">退出复盘</button>
      </template>
    </div>
    <template v-if="trial">
      <p>从第 {{cursor}} 手{{view==='prior'?'走前':view==='best'?'推荐着法后':'实战局面'}}模拟 · 已走 {{trial.history.length-1}} 手</p>
      <strong class="turn" :class="board.turn">{{board.end?endings[board.end]:labels[board.turn]+'行棋'}}</strong>
      <p role="status">{{notice||'模拟走法不会改变原局和评分'}}</p>
      <div class="row nav"><button :disabled="trial.history.length<2" @click="takeBack">悔棋</button><button @click="simulate">重置沙盘</button></div>
    </template>
    <template v-else-if="demo">
      <div class="row summary"><span>第 {{cursor}} 手 · {{verdict?.grade}}</span><b>模拟 {{tick}} / {{demo.names.length}}</b></div>
      <div class="row filters">
        <button v-for="v in verdict?.lines" :key="v.title" :aria-pressed="v===demo" @click="showDemo(v)">{{v.title}}</button>
      </div>
      <strong class="turn">{{demoCaption}}</strong>
      <div class="moves">
        <button v-for="(n,i) in demo.names" :key="i" :class="demo.boards[i]!.turn" :aria-current="tick===i+1" @click="seek(i+1)">{{i+1}}. {{n}}</button>
      </div>
      <p class="explain">{{verdict?.reason}}</p>
      <div class="row nav">
        <button :disabled="!tick" @click="seek(tick-1)">上一步</button>
        <button class="primary" @click="running?stopDemo():playDemo()">{{running?'暂停':tick===demo.names.length?'重播':'继续'}}</button>
        <button :disabled="tick===demo.names.length" @click="seek(tick+1)">下一步</button>
      </div>
      <p class="foot">仅展示一种可能的变化，点击着法可逐手查看</p>
    </template>
    <template v-else>
      <div class="row summary"><span>{{result}} · {{count}} 手</span><span role="status">皮卡鱼 · {{done===frames.length&&!working?'分析完成':(error||paused?'已暂停':'分析中')+' '+done+'/'+frames.length}}</span></div>
      <div class="row filters" aria-label="筛选着法">
        <button v-for="f in filters" :key="f" :aria-pressed="filter===f" @click="selectFilter(f)">{{f}}</button>
      </div>
      <div ref="strip" class="strip">
        <button v-for="i in visible" :key="i" :aria-current="i===cursor" :data-grade="judgment[i]?.grade" @click="jump(i)">
          {{i}} <b>{{judgment[i]?.grade??(data[i]&&data[i-1]&&!working?'—':'…')}}</b>
        </button>
        <span v-if="!visible.length">{{!count?'本局未走子':working?'正在寻找关键手…':'暂无此类着法，可切换全局'}}</span>
      </div>
      <div class="plot">
        <div class="axis"><b class="red">红优</b><b>黑优</b></div>
        <svg viewBox="0 0 300 72" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 36H300" stroke="#a99e86" stroke-dasharray="3 3"/>
          <path :d="curve" fill="none" stroke="#22655a" stroke-linejoin="round" stroke-width="2" vector-effect="non-scaling-stroke"/>
          <path :d="'M'+x(cursor)+' 0V72'" stroke="#996222" stroke-width="1.3"/>
          <circle v-for="i in keyMoves" :key="i" :cx="x(i)" :cy="y(data[i]!)" r="2.6" :fill="good(judgment[i]!.grade)?'#15725a':'#c14b2f'"/>
          <circle v-if="after&&available(after)" :cx="x(cursor)" :cy="y(after)" r="3.6" fill="#164e47" stroke="#fff7df" stroke-width="1.4"/>
        </svg>
        <input type="range" aria-label="复盘手数" min="0" :max="count" :value="cursor" @input="filter='全局';jump(+($event.target as HTMLInputElement).value)">
      </div>
      <div class="row position">
        <strong :class="cursor?prior.turn:''">{{cursor?'第 '+cursor+' 手 · '+labels[prior.turn]:'初始局面'}}</strong>
        <b>{{cursor?scoreText(before)+' → ':''}}{{scoreText(after)}}</b>
      </div>
      <div v-if="cursor" class="row compare">
        <button :aria-pressed="view==='prior'" @click="compare('prior')">走前</button>
        <button :aria-pressed="view==='actual'" @click="compare('actual')"><small>实战</small>{{notation(prior,actual.last!)}}</button>
        <button :disabled="!proposal" :aria-pressed="view==='best'" @click="compare('best')"><small>皮卡鱼推荐</small>{{before?.line?.[0]??(gap?'—':'…')}}</button>
      </div>
      <div class="insight">
        <div v-if="error" class="row"><span role="alert">{{error}}</span><button @click="run">重试</button></div>
        <span v-else-if="gap">本手缺少有效评分，可继续查看其他手</span>
        <template v-else-if="cursor">
          <div v-if="verdict" class="explain"><span class="grade" :data-grade="verdict.grade">{{verdict.grade}}</span> {{verdict.reason}}</div>
          <span v-else>分析中…</span>
        </template>
        <span v-else>{{after?.line?'首选　'+after.line.join('　'):'正在分析开局…'}}</span>
      </div>
      <div class="row nav">
        <button :disabled="prev===undefined" @click="prev!==undefined&&jump(prev)">上一步</button>
        <button :disabled="next===undefined" @click="next!==undefined&&jump(next)">下一步</button>
        <button :disabled="!verdict" @click="verdict&&showDemo(verdict.lines[0]!)">AI 模拟</button>
        <button class="primary" :disabled="!!base.end" @click="simulate">沙盘</button>
      </div>
      <p class="foot">{{base.end?'此局面已结束，点「走前」可进入沙盘':'差 · 劣 · 中 · 优 · AI　｜　AI 表示关键手命中首选'}}</p>
    </template>
  </section>
  <ReviewRadar v-if="radar" :frames="frames" :judgments="radarJudgments" :working="working" :error="error"
    @close="radar=false" @locate="locate"/>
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
.filters button,.strip button,.moves button{padding:6px 4px;font-size:14px;border-radius:7px;min-width:0}
.filters button{flex:1;background:transparent;border-color:transparent;color:#46645d;font-weight:bold}
.filters{background:#ede9da;border-radius:8px;padding:3px;gap:2px}
.filters button[aria-pressed=true],.moves button[aria-current=true]{background:var(--ink);color:#fffaf0}
.strip{display:flex;gap:6px;overflow-x:auto;position:relative;align-items:center;min-height:35px;font-size:13px;color:#506860;scrollbar-width:thin;padding-bottom:2px}
.strip button{flex:none;min-width:54px;background:#fffaf0;color:#54655f}
.strip button[aria-current=true]{box-shadow:inset 0 0 0 1px currentColor;border-color:currentColor}
.strip button[data-grade="优"],.strip button[data-grade="AI"],.grade[data-grade="优"],.grade[data-grade="AI"]{color:#075b46;background:#dbecdd}
.strip button[data-grade="差"],.strip button[data-grade="劣"],.grade[data-grade="差"],.grade[data-grade="劣"]{color:#a0301f;background:#fae1d5}
.strip button[data-grade="AI"],.grade[data-grade="AI"]{background:#f8e5ae;color:#73450c}
.grade{font-weight:bold;border-radius:5px;background:#e9e6d9;padding:2px 8px}
.explain{font-size:14px;line-height:1.55;color:#324e49;text-align:left}
.moves{display:grid;grid-template-columns:repeat(3,1fr);gap:5px}
.moves button{font-size:13px}
.paper{gap:10px;padding:clamp(13px,1.7vw,23px)}
.plot svg{height:66px}
@media(max-width:760px) and (orientation:portrait),(max-width:620px){
 .analysis{width:min(100%,max(308px,calc((var(--room) - 415px)*.9)),550px);gap:9px}
 .plot svg{height:40px}.axis{padding:1px 0 1px 4px;font-size:12px}.paper{gap:6px;padding:11px}
 .filters button,.strip button{padding:5px 3px;font-size:13px}.position strong{font-size:17px}
 .compare button{height:46px}.explain{font-size:13px}.foot{font-size:11px}
}
.title .radar-entry{margin-left:auto;background:var(--ink);color:#fff8df;gap:4px}
.title .radar-entry svg{color:#ffdb8b}
@media(max-width:380px),(orientation:landscape) and (max-width:700px){
 .title h2{letter-spacing:0;font-size:21px}.title button{font-size:13px;padding:7px;white-space:nowrap}
}
</style>
