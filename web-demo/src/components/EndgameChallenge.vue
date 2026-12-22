<!-- 独立闯关，不占用普通对局续局、历史和排位。棋盘、落子、语音与沙盘共用正式实现。 -->
<script setup lang="ts">
import {computed,ref,shallowRef,onMounted,onBeforeUnmount} from 'vue'
import ChessBoard from './ChessBoard.vue'
import {levels,initial,type Level,type Track} from '../endgames'
import {move,endings,labels,type Game} from '../game'
import {sandbox,current,choose,undo,type Session} from '../session'
import {moveHints} from '../boardView'
import {notation} from '../notation'
import type {Step} from '../rules/movement'
import type {Settings} from '../localMatch'
import {localKey} from '../platform'
import {useMoveNotice} from '../useMoveNotice'
import {stopVoice,voiceFor} from '../matchAudio'
import {playPiece} from '../pieceSound'
import {think,releaseEngine} from '../engine'

const props=defineProps<{prefs:Settings}>()
const emit=defineEmits<{close:[]}>()
const tracks={chain:'连将型',open:'开放型'}
const track=ref<Track>('chain')
const list=computed(()=>levels[track.value])
const size=8
const page=ref(0)
const pages=computed(()=>Math.ceil(list.value.length/size))
const start=computed(()=>page.value*size)
const visible=computed(()=>list.value.slice(start.value,start.value+size))
const idx=ref(-1)
const level=computed(()=>list.value[idx.value])
const serial=(n:number)=>String(n+1).padStart(2,'0')
const key=localKey('xiangqi.endgames.v1')
const unlock=computed(()=>level.value?.unlock??5)
const progress=ref<Record<string,{won:boolean;fails:number}>>({})
const storageError=ref(false)
try{
  const saved=JSON.parse(localStorage.getItem(key)??'{}')
  for(const l of Object.values(levels).flat()){
    const item=saved?.[l.id]
    if(item&&Number.isSafeInteger(item.fails)&&item.fails>=0)
      progress.value[l.id]={won:item.won===true,fails:item.fails}
  }
}catch{storageError.value=true}
const cleared=(l:Level)=>!!progress.value[l.id]?.won
const completed=computed(()=>list.value.filter(cleared).length)
const unlocked=(i:number)=>i===0||cleared(list.value[i]!)||cleared(list.value[i-1]!)
const remaining=computed(()=>Math.max(0,unlock.value-(progress.value[level.value?.id??'']?.fails??0)))
function browse(k:Track){
  track.value=k
  const next=list.value.findIndex(l=>!cleared(l))
  page.value=next<0?0:Math.floor(next/size)
}
browse('chain')
function record(won:boolean){
  const id=level.value!.id
  const item=progress.value[id]??{won:false,fails:0}
  if(won)item.won=true
  else item.fails++
  progress.value[id]={...item}
  try{localStorage.setItem(key,JSON.stringify(progress.value));storageError.value=false}
  catch{storageError.value=true}
}

const game=ref<Session>()
const trial=ref<Session>()
const session=computed(()=>(trial.value??game.value)!)
const board=computed(()=>current(session.value))
const selected=computed(()=>session.value.selected)
const targets=computed(()=>selected.value!==null&&props.prefs.legal?moveHints(board.value,selected.value):undefined)
const used=computed(()=>Math.floor(game.value!.history.length/2))
const left=computed(()=>level.value!.limit-used.value)
const chain=computed(()=>track.value==='chain')
const advice=shallowRef<Step>()
const guided=ref(false),busy=ref(false),message=ref(''),result=ref(''),won=ref(false)
const status=computed(()=>{
  if(trial.value)return board.value.end?endings[board.value.end]:labels[board.value.turn]+'行棋'
  if(result.value)return result.value
  if(busy.value)return board.value.turn==='black'?'黑方应招中…':'正在计算…'
  if(advice.value)return (guided.value?'答案 · ':'提示 · ')+notation(board.value,advice.value)
  return board.value.checked?'红方应将':'红方行棋'
})
const {notice,hideNotice,announceMove}=useMoveNotice()
let job:AbortController|undefined
function cancel(){
  job?.abort()
  job=undefined
  busy.value=false
  advice.value=undefined
  message.value=''
  hideNotice()
  stopVoice()
}
function enter(i:number,answer=false){
  if(i<0||i>=list.value.length||!unlocked(i))return
  cancel()
  page.value=Math.floor(i/size)
  idx.value=i
  trial.value=undefined
  game.value=sandbox(initial(level.value!))
  result.value=''
  won.value=false
  guided.value=answer
  if(answer)void hint(true)
}
function leave(){
  cancel()
  guided.value=false
  if(trial.value){trial.value=undefined;return}
  if(level.value){idx.value=-1;game.value=undefined}
  else emit('close')
}
function finish(win:boolean,text:string){
  result.value=text
  won.value=win
  guided.value=false
  record(win)
}

// 关卡限步搜索和普通提示分开。走偏后仍能用皮卡鱼找当前局面的着法。
async function search(g:Game,signal:AbortSignal){
  try{
    return await new Promise<Step|undefined>((resolve,reject)=>{
      const worker=new Worker(new URL('../endgame.worker.ts',import.meta.url),{type:'module'})
      function close(){worker.terminate();signal.removeEventListener('abort',abort)}
      function abort(){close();reject(new Error('取消'))}
      signal.addEventListener('abort',abort)
      worker.onmessage=e=>{close();resolve(e.data)}
      worker.onerror=()=>{close();reject(new Error('关卡计算失败'))}
      worker.postMessage({game:JSON.parse(JSON.stringify(g)),left:left.value,chain:chain.value})
    })
  }catch(e){
    if(signal.aborted)throw e
    const {plan}=await import('../endgameSolver')
    return plan(g,left.value,chain.value)
  }
}
async function hint(answer=false){
  if(busy.value||trial.value||board.value.end||result.value)return
  cancel()
  const task=job=new AbortController()
  const g=board.value
  session.value.selected=null
  busy.value=true
  try{
    let s=await search(g,task.signal)
    if(task.signal.aborted)return
    if(!s&&answer){
      guided.value=false
      message.value='当前走棋错误，请重来'
      return
    }
    if(!s)s=(await think(g,4,task.signal)).step
    if(task.signal.aborted)return
    advice.value=s
    guided.value=answer
  }catch{if(!task.signal.aborted)message.value='提示未完成，请重试'}
  finally{if(job===task)busy.value=false}
}
function answer(){
  if(remaining.value){message.value='本关失败 '+unlock.value+' 次后开放，还差 '+remaining.value+' 次';return}
  if(!chain.value){enter(idx.value,true);return}
  if(result.value){message.value='当前走棋错误，请重来';return}
  void hint(true)
}
function sound(s:Session){
  announceMove(s.history,s.history.length-1,props.prefs,s.prior,s===trial.value)
}
async function respond(missed:boolean){
  const task=job=new AbortController()
  const s=game.value!,g=current(s)
  busy.value=true
  let follow=false
  try{
    const [step]=await Promise.all([search(g,task.signal),voiceFor(g),new Promise(r=>setTimeout(r,650))])
    if(task.signal.aborted)return
    const reply=step&&move(g,step.from,step.to)
    if(!reply)throw Error('无应手')
    s.history.push(reply)
    sound(s)
    if(missed)finish(false,'未能连续将军')
    else if(reply.end)finish(reply.winner==='red',reply.winner==='red'?'闯关成功':'闯关失败 · '+endings[reply.end])
    else follow=guided.value
  }catch{
    if(!task.signal.aborted){undo(s);message.value='黑方未能应招，请再走一次'}
  }finally{if(job===task)busy.value=false}
  if(follow)void hint(true)
}
function play(at:number){
  const s=session.value
  if(busy.value||(!trial.value&&result.value))return
  message.value=''
  const expected=advice.value
  const state=choose(s,at)
  if(state==='selected'||state==='cancelled'){
    if(props.prefs.sound)playPiece(state==='selected'?'lift':'place')
    if(!guided.value)advice.value=undefined
    return
  }
  if(state!=='moved'){
    message.value=state==='long-check'?'长将请变招':state==='illegal'?'此处不能走':'请先选中己方棋子'
    return
  }
  advice.value=undefined
  sound(s)
  if(trial.value)return
  const g=current(s)
  const missed=chain.value&&!g.checked
  // 最后一手先结算胜负。用尽红步仍未过关，立即结束，不再排队让黑方走棋。
  if(g.end&&g.winner==='red'&&(!chain.value||g.end==='checkmate'))finish(true,'闯关成功 · '+endings[g.end])
  else if(left.value===0)finish(false,'所用步数超过限制，请重试')
  else if(g.end)finish(false,missed?'未能连续将军':'闯关失败 · '+endings[g.end])
  else{
    if(guided.value&&expected&&(expected.from!==g.last?.from||expected.to!==g.last?.to))guided.value=false
    void respond(missed)
  }
}
function takeBack(){
  const s=session.value
  if(s.history.length<2)return
  cancel()
  guided.value=false
  undo(s)
  if(!trial.value){
    if(current(s).turn==='black')undo(s)
    result.value=''
    won.value=false
  }
  if(props.prefs.sound)playPiece('undo')
}
function simulate(){
  cancel()
  guided.value=false
  const h=game.value!.history
  trial.value=sandbox(current(game.value!),h.at(-2))
}
function back(e:Event){
  if(e instanceof KeyboardEvent&&e.key!=='Escape')return
  e.preventDefault();e.stopImmediatePropagation();leave()
}
onMounted(()=>{window.addEventListener('chess-back',back,true);window.addEventListener('keydown',back,true)})
onBeforeUnmount(()=>{cancel();releaseEngine();window.removeEventListener('chess-back',back,true);window.removeEventListener('keydown',back,true)})
</script>

<template>
<section v-if="!level" class="paper map">
  <div class="line"><h2><span class="stamp">弈</span> 残局闯关</h2><button @click="leave">返回首页</button></div>
  <div class="tabs">
    <button v-for="(label,k) in tracks" :key="k" :aria-pressed="track===k" @click="browse(k)">{{label}}</button>
  </div>
  <div class="line"><b>红方先行</b><span>已通关 {{completed}} / {{list.length}}</span></div>
  <p>{{chain?'黑方下一着就能将死红帅。步步将军，抢先绝杀。':'不必连续将军。在限定步数内将死或困毙黑方即可。'}}</p>
  <div class="levels">
    <button v-for="(l,i) in visible" :key="l.id" :disabled="!unlocked(start+i)" :class="{ready:unlocked(start+i)&&!cleared(l)}" @click="enter(start+i)">
      <strong>{{serial(start+i)}}</strong>
      <span>{{l.name}}<small>限 {{l.limit}} 步 · {{cleared(l)?'已通过':unlocked(start+i)?'挑战':'未解锁'}}</small></span>
    </button>
  </div>
  <div class="line"><button :disabled="page===0" @click="page--">‹ 上一页</button><span>第 {{page+1}} / {{pages}} 页</span><button :disabled="page+1===pages" @click="page++">下一页 ›</button></div>
  <p class="note">{{storageError?'进度无法保存，请检查本机存储':'两类关卡分别解锁 · 已通过的关卡可重复挑战'}}</p>
</section>
<div v-else class="puzzle" :class="{simulation:trial}">
  <div class="playfield">
    <ChessBoard :view="trial?'trial':'live'" :game="board" :selected="selected" :targets="targets" :playing="busy||(!trial&&!!result)"
      :show-lights="prefs.lights" :show-recent="prefs.recent" perspective="red" :advice="selected===null?advice:undefined" @choose="play">
      <span v-if="trial" class="trial-seal">沙盘</span>
    </ChessBoard>
    <div v-if="notice" :key="notice.id" class="call" role="status"><span>{{notice.text}}</span></div>
  </div>
  <section class="paper panel">
    <div class="line"><b>{{tracks[track]}}　/　第 {{serial(idx)}} 关</b><span>{{trial?'模拟 '+(trial.history.length-1)+' 手':'红方 '+used+' / '+level.limit+' 步'}}</span></div>
    <div class="line"><h2>{{trial?'沙盘推演':level.name}}</h2><small v-if="!trial">{{remaining?'答案还差 '+remaining+' 次失败解锁':'答案已解锁'}}</small></div>
    <div v-if="!trial" class="dots" aria-hidden="true"><i v-for="n in level.limit" :key="n" :class="{filled:n<=used}"></i></div>
    <div class="statusbox" role="status">
      <strong :class="{success:won&&!trial,fail:result&&!won&&!trial}">{{status}}</strong>
      <p>{{message||(trial?'自由试走，不计入闯关步数':won?'已通过本关，可再次挑战':result?'可以悔棋再试，或重来':guided?'跟随提示逐步走棋':chain?'每步都要将军，限步内绝杀':'限步取胜，可将死或困毙黑方')}}</p>
    </div>
    <div v-if="trial" class="tools">
      <button :disabled="session.history.length<2" @click="takeBack">悔棋</button><button @click="simulate">重置</button><button class="primary" @click="leave">返回闯关</button>
    </div>
    <template v-else>
      <div class="tools">
        <button :disabled="busy||!!board.end" @click="simulate">沙盘</button>
        <button :disabled="session.history.length<2" @click="takeBack">悔棋</button>
        <button :disabled="busy||!!result" class="primary" @click="hint()">提示</button>
        <button @click="enter(idx)">重来</button>
        <button :disabled="busy||won" :class="{locked:remaining}" aria-label="答案" @click="answer">答案<svg v-if="remaining" viewBox="0 0 16 18" aria-hidden="true"><path d="M2 8h12v8H2zM5 8V5a3 3 0 0 1 6 0v3"/></svg></button>
        <button @click="leave">退出</button>
      </div>
      <button v-if="won" class="primary next" @click="idx+1<list.length?enter(idx+1):leave()">{{idx+1<list.length?'下一关':'本章完成 · 返回选关'}}</button>
      <p v-else-if="storageError" class="note">进度未保存，请检查本机存储</p>
    </template>
  </section>
</div>
</template>

<style scoped>
.paper{background:#fffaf0f7;box-shadow:0 14px 40px #183b3829;border-radius:16px;border:1px solid #bda57c;padding:clamp(18px,3vw,34px);display:grid;gap:14px;min-width:0}
.map{width:min(100%,580px);outline:1px solid #dac49c;outline-offset:-7px}
h2{font:700 clamp(25px,4vw,35px)/1.24 var(--brush);letter-spacing:.06em}
.line,.dots{display:flex;align-items:center;justify-content:space-between;gap:6px;font-size:14px}
.line small{color:#516b62;font-size:12px}.line button{background:transparent;font-size:14px;padding:7px}
.tabs,.levels,.tools{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.tabs button[aria-pressed=true],.levels .ready{background:var(--ink);color:#fff8e1;border-color:var(--ink)}
.levels button{justify-content:flex-start;padding:15px 10px;gap:11px;text-align:left}
.levels button:disabled{color:#687872;background:#eeefe6}
.levels strong{font:italic 24px Georgia,serif;color:#a47940}
.levels button:disabled strong{color:#8a9488}
.levels .ready strong{color:#f3cf94}
.levels span{font:bold 20px var(--brush)}
.levels small{display:block;font:12px/1.65 sans-serif;color:inherit;letter-spacing:0;margin-top:4px}
p{font-size:14px;color:#47645d}
.note{text-align:center;font-size:13px}
.puzzle{width:min(100%,1110px,calc(var(--room)*.90 + 434px));display:grid;grid-template-columns:minmax(0,1fr) clamp(320px,35vw,390px);gap:clamp(16px,3vw,44px);align-items:center}
.puzzle .playfield{grid-area:auto;max-width:calc(var(--room)*.9);justify-self:center;position:relative}
.dots i{flex:1;height:5px;border-radius:3px;background:#e2dccc}
.dots .filled{background:#ac4331}
.statusbox{padding:13px 12px;background:#f2ecdc;border-left:3px solid #c9974e;min-height:81px}
.statusbox strong{font:700 22px/1.35 var(--brush)}
.statusbox p{margin-top:4px}
.success{color:#07604a}.fail{color:var(--verm)}
.tools{grid-template-columns:repeat(3,1fr);gap:8px}
.tools button{padding:10px 2px;font-size:16px}
.tools svg{fill:none;stroke:currentColor;stroke-width:1.6;margin-left:4px;width:13px}
.locked{color:#736954}
@media(orientation:portrait),(max-width:720px){
 .puzzle{grid-template-columns:minmax(0,1fr);width:min(100%,550px,max(298px,calc((var(--room) - 305px)*.90)));gap:12px}
 .panel{padding:14px;gap:8px}
 .statusbox{min-height:66px;padding:8px 10px}
 .tools button{padding-block:8px}
}
@media(max-width:480px){
 .map{gap:11px;padding:19px 15px}.levels{gap:7px}.levels button{padding:14px 6px;gap:7px}
 .levels span{font-size:17px}.levels strong{font-size:18px}.levels small,.note{font-size:11px}
}
</style>
