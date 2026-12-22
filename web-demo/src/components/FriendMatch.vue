<!-- 好友对局。实战只发指令，沙盘与回放在本机独立运行，计时以服务端为准。 -->
<script setup lang="ts">
import { drawWarning } from '../rules/adjudication'
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import { fromFen } from '../positionCode'
import GameReview from './GameReview.vue'
import ChessBoard from './ChessBoard.vue'
import { labels, endings, type Game } from '../game'
import { clocks, formatTime, mustReturn, presets, type Settings } from '../localMatch'
import RoomChat from './RoomChat.vue'
import { requests, type RoomView, type Action } from '../roomProtocol'
import { choose, current, sandbox, undo, type Session } from '../session'
import { moveHints } from '../boardView'
import { replay } from '../record'
import { notation } from '../notation'
import { playPiece } from '../pieceSound'
import { words } from '../tactics'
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
const toast=ref('')
const selected=ref<number|null>(null)
const trial=ref<Session>()
const analysing=ref(false)
const cursor=ref<number>()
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
function hint(text:string){
  toast.value=text
  clearTimeout(timer)
  timer=window.setTimeout(()=>toast.value='',2000)
}
// 沙盘的入口和前一手要固定，对手实战走子不会改变模拟中的再将判断。
let openingPrior:Game|undefined
function clearCall(){
  stopVoice()
  clearTimeout(timer)
  toast.value=''
}
function showStep(history:Game[],i:number){
  clearCall()
  const found=announceStep(history,i,props.prefs,trial.value?trial.value.prior:openingPrior,!!trial.value)
  if (history[i]?.end!=='checkmate' && found?.main) hint(words[found.main])
}
function undoTrial(){
  if (!trial.value || !undo(trial.value)) return
  clearCall()
  if (props.prefs.sound) playPiece('undo')
}
function exitTrial(reason=''){
  if (trial.value) clearCall()
  trial.value=undefined
  if (reason) hint(reason)
}
function openTrial(){
  if (!allowed.value || game.value.end) return
  clearCall()
  const prior=frames.value[(cursor.value??frames.value.length-1)-1]??openingPrior
  trial.value=sandbox(frame.value,prior)
  selected.value=null
}
function leaveReplay(){
  clearCall()
  cursor.value=undefined
  exitTrial()
}
function review(at:number){
  if (cursor.value!==undefined && at<cursor.value && props.prefs.sound) playPiece('undo')
  if (cursor.value!==undefined && at>cursor.value) showStep(frames.value,at)
  else clearCall()
  cursor.value=at
}
function pointAt(at:number){
  if (trial.value) {
    const state=choose(trial.value,at)
    if (state==='illegal'||state==='long-check') hint(state==='illegal'?'此处不能走':'长将请变招')
    if (state==='moved') showStep(trial.value.history,trial.value.history.length-1)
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
  }
}
// 仅棋谱变化时重建本机回放。在线状态与聊天更新不会打断选子，也不会重复播报。
watch(()=>props.room,(r,old)=>{
  const reset=r.round!==old?.round
  if (reset) { analysing.value=false;leaveReplay();panel.value=undefined }
  if (reset || old.rev!==r.rev) {
    const opening=r.fen?[fromFen(r.fen)]:replay(r.opening)
    openingPrior=opening.at(-2)
    const history=replay(r.steps,opening.at(-1)!)
    if (r.game.end) Object.assign(history.at(-1)!,{end:r.game.end,winner:r.game.winner})
    frames.value=history
    if (reset || old.steps.length!==r.steps.length || r.phase!=='playing') selected.value=null
    if (r.game.end && trial.value) exitTrial('实战结束，已退出沙盘')
    if (!reset && r.steps.length===old.steps.length+1 && !trial.value) {
      showStep(history,r.steps.length)
    }
    if (!reset && old.steps.length>r.steps.length && props.prefs.sound) playPiece('undo')
    if (r.game.end || (r.pending && r.pending.side!==r.side)) panel.value=undefined
    setMusic(props.prefs.music && started.value && !document.hidden)
  }
},{immediate:true})
watch([allowed,started],()=>{
  if (trial.value && cursor.value===undefined && !allowed.value)
    exitTrial(started.value?'己方时间不足，已退出沙盘':ended.value?'实战结束，已退出沙盘':'对局暂停，已退出沙盘')
})
function back(e:Event){
  if(analysing.value||e.defaultPrevented)return
  e.preventDefault()
  if (panel.value) panel.value=undefined
  else if (trial.value) exitTrial()
  else if (cursor.value!==undefined) leaveReplay()
  else panel.value='menu'
}
function escape(e:KeyboardEvent){ if (e.key==='Escape') back(e) }
function visibility(){
  if (document.hidden) { stopVoice() }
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
  stopVoice();setMusic(false)
})
</script>

<template>
  <GameReview v-if="analysing&&ended" :frames="frames" :prefs="prefs" :flipped="room.side==='black'" :result="result" @close="analysing=false"/>
  <div v-show="!analysing" class="duel">
    <div class="surface" :class="{sim:trial}">
      <ChessBoard :view="trial ? 'trial' : cursor!==undefined ? 'review' : 'live'"
        :game="game" :selected="point" :targets="targets" :flipped="room.side==='black'"
        :show-lights="prefs.lights" :show-recent="prefs.recent" @choose="pointAt"
        :playing="!trial && (locked || !started || !ownTurn || cursor!==undefined)"/>
      <span v-if="trial" class="trial-seal">沙盘</span>
      <span v-if="toast" class="bubble" role="status">{{toast}}</span>
    </div>
    <div class="sheet">
      <div class="line">
        <h2>{{trial?'沙盘推演':cursor!==undefined?'本局回放' :room.ranked?'普通排位':'好友对局'}}</h2>
        <button v-if="panel!=='chat'" class="subtle" @click="panel=panel?undefined:'menu'">{{panel?'收起':'菜单'}}</button>
      </div>
      <div class="line infoRow"><span>{{code}} · 第 {{room.round}} 局 · 我执{{room.side==='red'?'红':'黑'}}</span>
        <button v-if="!connected" @click="emit('reconnect')">断线 · 重连</button>
        <span v-else>{{room.opponent==='online'?'对方在线':'对方断线'}} · {{room.clock.untimed?'不限时':presets[room.clock.preset]?.name}}</span>
      </div>
      <div v-if="!room.clock.untimed" class="clocks">
        <span class="red">红方<b>{{formatTime(time.red)}}</b></span>
        <span :class="{red:time.remaining<=10000}">步时<b>{{formatTime(time.step)}}</b></span>
        <span class="black">黑方<b>{{formatTime(time.black)}}</b></span>
      </div>
      <div class="line state">
        <b v-if="trial">{{game.end?endings[game.end]:'模拟 · '+labels[game.turn]+'行棋'}}</b>
        <b v-else-if="cursor!==undefined" :class="frames[cursor-1]?.turn">{{record}}</b>
        <b v-else-if="ended" :class="room.game.winner">{{result}}</b>
        <b v-else-if="!started">双方暂停</b>
        <b v-else :class="room.game.turn">{{ownTurn?'轮到你':'等待对方'}}{{room.game.checked?'应将':'行棋'}}</b>
        <span v-if="!game.end && drawWarning(game.trail)" class="warning">{{drawWarning(game.trail)}}</span>
        <span v-else-if="cursor===undefined">共 {{room.steps.length}} 手</span>
      </div>
      <p v-if="!trial && cursor===undefined && !panel" class="record">{{record}}</p>
      <div v-if="ended && !panel && !trial && cursor===undefined && room.settlement" class="settlement">
        <b>{{room.settlement.before}} → {{room.settlement.after}}</b>
        <p>{{room.settlement.details.join(' · ')}}</p>
      </div>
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
        <p v-if="!ended">离开页面不会暂停对局，可从{{room.managed?'棋友大厅':'好友联机'}}重连。</p>
      </div>
      <div v-else-if="panel==='resign'||panel==='leave'" class="actionsRow">
        <button @click="panel=undefined">取消</button>
        <button :disabled="locked" @click="submit({type:panel})">{{panel==='resign'?'确认认输':room.host?'确认解散':'确认离开'}}</button>
      </div>
      <RoomChat v-else-if="panel==='chat'" :messages="room.messages" :act="act" :locked="locked" @close="panel=undefined"/>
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
        <button v-if="!room.fen&&!room.setup" @click="clearCall();analysing=true">复盘</button>
        <button v-if="!room.managed" :disabled="locked" class="primary" @click="act({type:'rematch'})">{{room.ready.includes(room.side)?'取消再战':'换边再战'}}</button>
        <button @click="panel='leave'">{{room.host?'解散房间':'离开房间'}}</button>
      </div>
      <div v-else-if="!started" class="actionsRow"><button class="primary" :disabled="locked" @click="act({type:'resume'})">继续对局</button></div>
      <div v-else class="actionsRow">
        <button :disabled="!allowed" @click="openTrial">沙盘</button>
        <button v-if="!room.ranked" :disabled="locked||!!room.pending||room.steps.length<(ownTurn?2:1)" @click="act({type:'ask',kind:'undo'})">悔棋</button>
        <button @click="panel='chat'">对话</button>
        <button :disabled="locked||!!room.pending" @click="act({type:'ask',kind:'draw'})">求和</button>
        <button v-if="!room.ranked" :disabled="locked||!!room.pending" @click="act({type:'ask',kind:'pause'})">暂停</button>
      </div>
      <p v-if="ended && room.ready.length" class="tip">{{room.ready.includes(room.side)?'等待好友确认换边':'好友想再来一局'}}</p>
      <p v-if="last && panel!=='chat'" class="chat">{{labels[last.side]}} · {{last.text}}</p>
    </div>
  </div>
</template>

<style scoped>
.settlement{padding:9px 12px;border-left:3px solid #a77932;background:#fff6dbcf;font-size:15px}
.settlement p{font-size:14px;margin:4px 0 0}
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
.actionsRow p,.chat {font-size:14px;overflow-wrap:anywhere}
.actionsRow p {width:100%}
.chat,.ask {margin-top:12px;padding:8px;background:#e4e8dd;border-radius:6px}
.log {max-height:7em;overflow:auto}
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
