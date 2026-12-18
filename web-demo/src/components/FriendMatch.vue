<!-- 好友对局。实战只发指令，沙盘与回放在本机独立运行，计时以服务端为准。 -->
<script setup lang="ts">
import { drawWarning } from '../rules/adjudication'
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import { fromFen } from '../positionCode'
import ChessBoard from './ChessBoard.vue'
import MateScene from './MateScene.vue'
import { labels, endings, type Game } from '../game'
import { clocks, formatTime, mustReturn, presets, type Settings } from '../localMatch'
import { phrases, requests, type RoomView, type Action } from '../roomProtocol'
import { choose, current, sandbox, undo, type Session } from '../session'
import { moveHints } from '../boardView'
import { replay } from '../record'
import { notation } from '../notation'
import { playPiece,playLanding } from '../pieceSound'
import { words, type Feedback } from '../tactics'
import { announceStep, stopVoice, setMusic } from '../matchAudio'

const props=defineProps<{code:string; room:RoomView; prefs:Settings; connected:boolean; busy:boolean; skew:number; error:string;
  act:(action:Action)=>Promise<boolean|undefined>}>()
const emit=defineEmits<{back:[];reconnect:[]}>()
const now=ref(Date.now())
const tick=window.setInterval(()=>now.value=Date.now(),250)
const time=computed(()=>clocks(props.room.clock,props.room.game.turn,now.value+props.skew))
const started=computed(()=>props.room.phase==='playing')
const ended=computed(()=>props.room.phase==='ended')
const locked=computed(()=>props.busy||!props.connected)
const ownTurn=computed(()=>props.room.side===props.room.game.turn)
const panel=ref<'chat'|'resign'|'leave'|'menu'>()
const input=ref('')
const toast=ref('')
const selected=ref<number|null>(null)
const trial=ref<Session>()
const cursor=ref<number>()
const feedback=shallowRef<Feedback>()
const frames=shallowRef<Game[]>([])
const frame=computed(()=>cursor.value===undefined?frames.value.at(-1)!:frames.value[cursor.value]!)
const game=computed(()=>trial.value?current(trial.value):frame.value)
const point=computed(()=>trial.value?trial.value.selected:selected.value)
const targets=computed(()=>point.value===null || !props.prefs.legal?undefined:moveHints(game.value,point.value))
const allowed=computed(()=>cursor.value!==undefined || (started.value && presets[props.room.clock.preset]!.sandbox &&
  !mustReturn(props.room.game.turn,props.room.side,time.value.remaining)))
const last=computed(()=>props.room.messages.at(-1))
const result=computed(()=>{
  const g=props.room.game
  return g.end ? (g.winner?labels[g.winner]+'胜':'和棋')+' · '+endings[g.end]:''
})
const record=computed(()=>{
  const i=cursor.value??props.room.steps.length
  const prev=frames.value[i-1], step=props.room.steps[i-1]
  return prev && step ? '第 '+i+' 手 · '+labels[prev.turn]+notation(prev,step):'初始局面'
})
let timer:number
let chatAudio:HTMLAudioElement|undefined
function hint(text:string){
  toast.value=text
  clearTimeout(timer)
  timer=window.setTimeout(()=>toast.value='',2000)
}
// 沙盘的入口和前一手要固定，对手实战走子不会改变模拟中的再将判断。
let prior:Game|undefined
function clearCall(){
  feedback.value=undefined
  stopVoice()
  clearTimeout(timer)
  toast.value=''
}
function showStep(history:Game[],i:number){
  clearCall()
  const found=announceStep(history,i,props.prefs.voice,trial.value?prior:undefined)
  if (history[i]?.end==='checkmate') feedback.value=found
  else if (found?.main) hint(words[found.main])
}
function undoTrial(){
  if (!trial.value || !undo(trial.value)) return
  clearCall()
  if (props.prefs.sound) playPiece('undo')
}
function exitTrial(reason=''){
  if (trial.value) clearCall()
  prior=undefined
  trial.value=undefined
  if (reason) hint(reason)
}
function openTrial(){
  if (!allowed.value || game.value.end) return
  clearCall()
  prior=frames.value[(cursor.value??frames.value.length-1)-1]
  trial.value=sandbox(frame.value)
  selected.value=null
}
function leaveReplay(){
  clearCall()
  cursor.value=undefined
  exitTrial()
}
function review(at:number){
  if (cursor.value!==undefined && props.prefs.sound) {if(at>cursor.value)playLanding(frames.value[at]?.last);else playPiece('undo')}
  if (cursor.value!==undefined && at>cursor.value) showStep(frames.value,at)
  else clearCall()
  cursor.value=at
}
function pointAt(at:number){
  if (trial.value) {
    const state=choose(trial.value,at)
    if (state==='illegal'||state==='long-check') hint(state==='illegal'?'此处不能走':'长将请变招')
    if (state==='moved') showStep(trial.value.history,trial.value.history.length-1)
    if (props.prefs.sound && state==='moved')playLanding(trial.value.history.at(-1)?.last)
    else if(props.prefs.sound && (state==='selected'||state==='cancelled'))playPiece(state==='selected'?'lift':'place')
    return
  }
  if (!started.value || locked.value || cursor.value!==undefined || !ownTurn.value) return
  const candidate=sandbox(frame.value)
  candidate.selected=selected.value
  const state=choose(candidate,at)
  if (state==='moved') {
    void props.act({type:'move',from:selected.value!,to:at})
  } else if (state==='selected'||state==='cancelled') {
    selected.value=candidate.selected
    if (props.prefs.sound) playPiece(state==='selected'?'lift':'place')
  } else hint(state==='long-check'?'长将请变招':state==='illegal'?'此处不能走':'请先选择己方棋子')
}
async function submit(action:Action){
  if (await props.act(action)) {
    panel.value=undefined
    input.value=''
  }
}
// 仅棋谱变化时重建本机回放。在线状态与聊天更新不会打断选子，也不会重复播报。
watch(()=>props.room,(r,old)=>{
  const reset=r.round!==old?.round
  if (reset) { leaveReplay();panel.value=undefined;feedback.value=undefined }
  if (reset || old.rev!==r.rev) {
    const opening=r.fen?fromFen(r.fen):replay(r.opening).at(-1)!
    const history=replay(r.steps,opening)
    if (r.game.end) Object.assign(history.at(-1)!,{end:r.game.end,winner:r.game.winner})
    frames.value=history
    if (reset || old.steps.length!==r.steps.length || r.phase!=='playing') selected.value=null
    if (r.game.end && trial.value) exitTrial('实战结束，已退出沙盘')
    if (!reset && r.steps.length===old.steps.length+1 && !trial.value) {
      if (props.prefs.sound) playLanding(history.at(-1)?.last)
      showStep(history,r.steps.length)
    }
    if (!reset && old.steps.length>r.steps.length && props.prefs.sound) playPiece('undo')
    if (r.game.end || (r.pending && r.pending.side!==r.side)) panel.value=undefined
    setMusic(props.prefs.music && started.value && !document.hidden)
  }
  const msg=r.messages.at(-1)
  if (old && msg && msg.id!==old.messages.at(-1)?.id) {
    const i=phrases.findIndex(p=>p===msg.text)
    if (i>=0 && props.prefs.voice && !document.hidden) {
      chatAudio??=new Audio()
      chatAudio.src='/voice/chat'+i+'.wav'
      void chatAudio.play().catch(()=>{})
    }
  }
},{immediate:true})
watch([allowed,started],()=>{
  if (trial.value && cursor.value===undefined && !allowed.value)
    exitTrial(started.value?'己方时间不足，已退出沙盘':ended.value?'实战结束，已退出沙盘':'对局暂停，已退出沙盘')
})
function back(e:Event){
  e.preventDefault()
  if (panel.value) panel.value=undefined
  else if (trial.value) exitTrial()
  else if (cursor.value!==undefined) leaveReplay()
  else panel.value='menu'
}
function escape(e:KeyboardEvent){ if (e.key==='Escape') back(e) }
function visibility(){
  if (document.hidden) { stopVoice();chatAudio?.pause() }
  else { now.value=Date.now();emit('reconnect') }
  setMusic(props.prefs.music && started.value && !document.hidden)
}
onMounted(()=>{
  window.addEventListener('keydown',escape)
  window.addEventListener('chess-back',back)
  document.addEventListener('visibilitychange',visibility)
})
onUnmounted(()=>{
  window.removeEventListener('keydown',escape)
  window.removeEventListener('chess-back',back)
  document.removeEventListener('visibilitychange',visibility)
  clearInterval(tick);clearTimeout(timer)
  stopVoice();chatAudio?.pause();setMusic(false)
})
</script>

<template>
  <div class="duel">
    <div class="surface" :class="{sim:trial}">
      <ChessBoard :game="game" :selected="point" :targets="targets" :flipped="room.side==='black'"
        :show-lights="prefs.lights" :show-recent="prefs.recent" @choose="pointAt"
        :playing="!trial && (locked || !started || !ownTurn || cursor!==undefined)"/>
      <span v-if="trial" class="trial-seal">沙盘</span>
      <span v-if="toast" class="bubble" role="status">{{toast}}</span>
      <MateScene v-if="feedback" :last="game.last" :matches="feedback.mates" @done="feedback=undefined"/>
    </div>
    <div class="sheet">
      <div class="line">
        <h2>{{trial?'沙盘推演':cursor!==undefined?'本局回放':'好友对局'}}</h2>
        <button class="subtle" @click="panel=panel?undefined:'menu'">{{panel?'收起':'菜单'}}</button>
      </div>
      <div class="line infoRow"><span>{{code}} · 第 {{room.round}} 局 · 我执{{room.side==='red'?'红':'黑'}}</span>
        <button v-if="!connected" @click="emit('reconnect')">断线 · 重连</button>
        <span v-else>{{room.opponent==='online'?'好友在线':'好友断线'}} · {{presets[room.clock.preset]?.name}}</span>
      </div>
      <div class="clocks">
        <span class="red">红方<b>{{formatTime(time.red)}}</b></span>
        <span :class="{red:time.remaining<=10000}">步时<b>{{formatTime(time.step)}}</b></span>
        <span class="black">黑方<b>{{formatTime(time.black)}}</b></span>
      </div>
      <div class="line state">
        <b v-if="trial">{{game.end?endings[game.end]:'模拟 · '+labels[game.turn]+'行棋'}}</b>
        <b v-else-if="cursor!==undefined" :class="frames[cursor-1]?.turn">{{record}}</b>
        <b v-else-if="ended" :class="room.game.winner">{{result}}</b>
        <b v-else-if="!started">双方暂停</b>
        <b v-else :class="room.game.turn">{{ownTurn?'轮到你':'等待好友'}}{{room.game.checked?'应将':'行棋'}}</b>
        <span v-if="!game.end && drawWarning(game.trail)" class="warning">{{drawWarning(game.trail)}}</span>
        <span v-else-if="cursor===undefined">共 {{room.steps.length}} 手</span>
      </div>
      <p v-if="!trial && cursor===undefined && !panel" class="record">{{record}}</p>
      <p v-if="error" role="alert">{{error}}</p>
      <div v-if="room.pending" class="line ask">
        {{room.pending.side===room.side?'已请求':'对方请求'}}{{requests[room.pending.kind]}}
        <template v-if="room.pending.side!==room.side">
          <button :disabled="locked" @click="act({type:'answer',agree:false})">拒绝</button>
          <button class="primary" :disabled="locked" @click="act({type:'answer',agree:true})">同意</button>
        </template>
      </div>
      <p v-else-if="room.note && !ended" class="tip">{{room.note}}</p>
      <div v-if="panel==='menu'" class="actionsRow">
        <button v-if="!ended" @click="panel='resign'">认输</button>
        <button v-else @click="panel='leave'">{{room.host?'解散房间':'离开房间'}}</button>
        <button @click="emit('back')">暂回首页</button>
        <p v-if="!ended">离开页面后仍计时，可从好友联机重连。</p>
      </div>
      <div v-else-if="panel==='resign'||panel==='leave'" class="actionsRow">
        <button @click="panel=undefined">取消</button>
        <button :disabled="locked" @click="submit({type:panel})">{{panel==='resign'?'确认认输':room.host?'确认解散':'确认离开'}}</button>
      </div>
      <form v-else-if="panel==='chat'" @submit.prevent="submit({type:'chat',text:input})">
        <div class="log"><p v-for="m in room.messages.slice(-4)" :key="m.id">{{labels[m.side]}} · {{m.text}}</p></div>
        <div class="actionsRow"><button v-for="p in phrases" :key="p" type="button" :disabled="locked" @click="submit({type:'chat',text:p})">{{p}}</button></div>
        <div class="line"><input v-model.trim="input" placeholder="给好友留言" maxlength="80"><button class="primary" :disabled="!input||locked">发送</button></div>
      </form>
      <div v-else-if="trial" class="actionsRow">
        <button :disabled="trial.history.length<2" @click="undoTrial">沙盘悔棋</button>
        <button class="primary" @click="exitTrial()">退出沙盘</button>
      </div>
      <div v-else-if="cursor!==undefined" class="actionsRow">
        <button :disabled="!cursor" @click="review(cursor-1)">上一步</button>
        <button :disabled="cursor===room.steps.length" @click="review(cursor+1)">下一步</button>
        <button :disabled="!!game.end" @click="openTrial">沙盘</button>
        <button @click="leaveReplay">退出回放</button>
      </div>
      <div v-else-if="ended" class="actionsRow">
        <button :disabled="!room.steps.length" @click="review(0)">本局回放</button>
        <button :disabled="locked" class="primary" @click="act({type:'rematch'})">{{room.ready.includes(room.side)?'取消再战':'换边再战'}}</button>
        <button @click="panel='leave'">{{room.host?'解散房间':'离开房间'}}</button>
      </div>
      <div v-else-if="!started" class="actionsRow"><button class="primary" :disabled="locked" @click="act({type:'resume'})">继续对局</button></div>
      <div v-else class="actionsRow">
        <button :disabled="!allowed" @click="openTrial">沙盘</button>
        <button :disabled="locked||!!room.pending||room.steps.length<(ownTurn?2:1)" @click="act({type:'ask',kind:'undo'})">悔棋</button>
        <button @click="panel='chat'">对话</button>
        <button :disabled="locked||!!room.pending" @click="act({type:'ask',kind:'draw'})">求和</button>
        <button :disabled="locked||!!room.pending" @click="act({type:'ask',kind:'pause'})">暂停</button>
      </div>
      <p v-if="ended && room.ready.length" class="tip">{{room.ready.includes(room.side)?'等待好友确认换边':'好友想再来一局'}}</p>
      <p v-if="last && panel!=='chat'" class="chat">{{labels[last.side]}} · {{last.text}}</p>
    </div>
  </div>
</template>

<style scoped>
.duel {width:min(95vw,1130px);display:grid;align-items:center;grid-template-columns:minmax(0,1.5fr) minmax(332px,1fr);gap:clamp(18px,4vw,70px)}
.surface {position:relative;container-type:inline-size;width:min(100%,81svh);justify-self:center;--trial:#174f8b}
.sim {outline:5px solid #3a77be;border-radius:3%}
.sheet {padding:clamp(16px,2.35vw,32px);border-radius:15px;background:#fffbefef;border:1px solid #c7ad81;box-shadow:0 12px 36px #0b30273b;min-width:0}
h2 {font:bold 30px var(--brush);letter-spacing:.08em}
.line,.clocks,.actionsRow {display:flex;justify-content:space-between;align-items:center;gap:6px}
.infoRow,.tip,.record {font-size:14px;color:#4a655d;margin-top:6px}
.clocks {background:#93763710;border-block:1px solid #bca27077;padding:10px;margin:14px 0}
.clocks span {text-align:center;font-size:14px}
.clocks b {font-size:clamp(20px,2vw,26px);display:block;font-variant-numeric:tabular-nums}
.red,[role=alert] {color:var(--verm)}
.black {color:#131e21}
.state b {font-size:19px}
button {padding:10px 6px}
.actionsRow {margin:12px 0 6px;flex-wrap:wrap}
.actionsRow button {flex:1;white-space:nowrap;font-size:14px}
.actionsRow p,.chat,.log {font-size:14px;overflow-wrap:anywhere}
.actionsRow p {width:100%}
.chat,.ask,.log {margin-top:12px;padding:8px;background:#e4e8dd;border-radius:6px}
.log {max-height:7em;overflow:auto}
input {font:inherit;padding:9px;min-width:0;flex:1;border:1px solid #a2b6a8;border-radius:7px}
.bubble {position:absolute;top:30%;left:50%;transform:translateX(-50%);padding:6px 16px;border-radius:8px;color:white;background:#164e47e8;pointer-events:none;white-space:nowrap}
@media(max-width:760px),(orientation:portrait){
 .duel {grid-template-columns:1fr;width:min(94vw,54svh);gap:16px}
 .surface {width:100%}
 .sheet {padding:10px 16px}
 h2 {font-size:24px}
 .clocks {margin:6px 0;padding:4px 10px}
 .clocks b {line-height:1.1}
 .actionsRow {gap:4px;margin-top:8px}
 .infoRow {margin:0;font-size:13px;flex-wrap:wrap}
 button {padding:8px 4px}
}
@media(orientation:landscape) and (max-height:510px){
 .duel {width:95vw;grid-template-columns:minmax(0,1fr) minmax(312px,1fr);gap:18px}
 .sheet {padding:8px 14px}
 .clocks {margin:4px 0;padding:3px}
}
</style>
