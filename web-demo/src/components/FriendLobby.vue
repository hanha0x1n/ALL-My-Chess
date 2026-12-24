<!-- 好友联机入口。房主和来客共用这一页，入座后可以核对开局、时限和双方准备状态。 -->
<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import {account,rememberResult,serverUrl} from '../platform'
import { native, useFriendRoom } from '../friendRoom'
import { presets, type Settings } from '../localMatch'
import { labels } from '../game'
import { opposite } from '../rules/movement'
import VariantMatch from './VariantMatch.vue'
import {blank,creationDefaults,special,summary,validateSetup,type Setup} from '../variant'
import {roomMode,phrases,type RoomOptions} from '../roomProtocol'
import HomeScreen from './HomeScreen.vue'
import RoomModes from './RoomModes.vue'
import FriendMatch from './FriendMatch.vue'
import ChessBoard from './ChessBoard.vue'
const props=defineProps<{prefs:Settings;initial?:RoomOptions}>()
const emit=defineEmits<{back:[]}>()
const viaHub=!!account&&!!sessionStorage.getItem('hub-enter')
const {view,saved,address,error,busy,connected,service,skew,probe,enter,act,reconnect,forget}=useFriendRoom(viaHub)
const archive=rememberResult()
let savedGame=''
watch(view,r=>{
  if(!r||r.managed||r.phase!=='ended'||!r.game.end)return
  const id=saved.value?.code+'-'+r.round
  if(savedGame===id)return
  try{
    archive(r.game,{steps:r.steps,plays:r.plays,setup:r.setup,fen:r.fen,opening:r.opening,end:r.game.end,winner:r.game.winner},'好友联机')
    savedGame=id
  }catch{error.value='本局未能存入历史对局'}
})
watch(saved,(ticket,old)=>{if(viaHub&&old&&!ticket)emit('back')})
const joining=ref(false)
const expanded=ref(false)
const code=ref('')
const password=ref('')
// 候场时由房主选定本局时限。入座后两端都采用服务器保存的值。
function withTiming(options:RoomOptions):RoomOptions{
  const untimed=!props.prefs.timedVariants&&!!(options.setup||options.fen)
  return {...options,untimed,preset:untimed?0:options.preset}
}
const draft=ref<RoomOptions>(withTiming({...props.initial,preset:props.initial?.preset??0}))
const editor=ref<{mode:'create'|'custom';setup:Setup;fen?:string}>()
function editMode(mode:'create'|'custom'){
  const s=draft.value.setup
  editor.value={mode,setup:s?.veil==='none'?validateSetup(s):mode==='create'?creationDefaults():blank(),fen:draft.value.fen}
}
function applyEditor(setup:Setup,fen?:string){
  draft.value=withTiming({preset:draft.value.preset,setup:special(setup)?setup:undefined,fen})
  moves.value='';editor.value=undefined;error.value=''
}
function select(options:RoomOptions){
  if(options.setup||options.fen||options.preset===draft.value.preset)moves.value=''
  draft.value=withTiming(options)
  error.value=''
}
const moves=ref('')
const confirming=ref(false)
const ready=computed(()=>view.value?.ready.includes(view.value.side))
const rule=computed(()=>presets[view.value?.clock.preset??0]!)
const initial=computed(()=>view.value?.opening.map(m=>m.from+'-'+m.to).join(' ')??'')
// 聊天和在线状态也会刷新 view，只有服务端配置变化才覆盖房主的编辑。
const applied=computed<RoomOptions>(()=>({untimed:!!view.value?.clock.untimed,preset:view.value?.clock.preset??0,setup:view.value?.setup,fen:view.value?.fen}))
const signature=(q:RoomOptions)=>JSON.stringify([q.preset,q.setup,q.fen,!!q.untimed])
const dirty=computed(()=>view.value?.host && (moves.value.trim()!==initial.value || signature(draft.value)!==signature(applied.value)))
function restore(){
  draft.value=applied.value
  moves.value=initial.value
  error.value=''
}
watch(()=>view.value&&JSON.stringify([view.value.round,view.value.phase,signature(applied.value),initial.value]),()=>{
  if(view.value)restore()
  if(view.value?.phase!=='waiting')expanded.value=false
  editor.value=undefined;confirming.value=false;password.value=''
})
async function seat(){
  const q=draft.value
  await enter(joining.value?'join':'create',code.value,password.value,!joining.value&&(q.setup||q.fen||q.preset)?q:undefined)
}
async function configure(){
  const lines=moves.value.trim()?moves.value.trim().split(/\s+/):[]
  if (!lines.every(x=>/^\d{1,2}-\d{1,2}$/.test(x))) { error.value='每手用起点-终点，手与手之间用空格'; return }
  const opening=lines.map(line=>{
    const [from,to]=line.split('-').map(Number)
    return {from:from!,to:to!}
  })
  if(await act({type:'configure',...draft.value,opening}))restore()
}
// 同一入口收听双方的新快捷语音。重连时不补播聊天历史。
let chatAudio:HTMLAudioElement|undefined
watch(view,(r,old)=>{
  const msg=r?.messages.at(-1)
  if(!old||!msg||msg.id===old.messages.at(-1)?.id||!props.prefs.voice||document.hidden)return
  const i=phrases.findIndex(p=>p===msg.text)
  if(i<0)return
  chatAudio??=new Audio()
  chatAudio.src='/voice/chat'+i+'.wav'
  void chatAudio.play().catch(()=>{})
})
function visibility(){if(document.hidden)chatAudio?.pause()}
function back(e:Event){
  if (editor.value||e.defaultPrevented||(e instanceof KeyboardEvent && e.key!=='Escape') || (view.value && view.value.phase!=='waiting')) return
  e.preventDefault()
  if (!busy.value) emit('back')
}
onMounted(()=>{
  document.addEventListener('visibilitychange',visibility)
  if (!native || address.value) void probe()
  if(viaHub&&saved.value){
    sessionStorage.removeItem('hub-enter');reconnect()
  }
  window.addEventListener('chess-back',back)
  window.addEventListener('keydown',back)
})
onUnmounted(()=>{
  document.removeEventListener('visibilitychange',visibility);chatAudio?.pause()
  window.removeEventListener('chess-back',back)
  window.removeEventListener('keydown',back)
})
</script>

<template>
  <HomeScreen v-if="editor" :room-editor="editor" :timed-variants="prefs.timedVariants" @close-editor="editor=undefined" @apply-editor="applyEditor"/>
  <VariantMatch v-else-if="view?.setup && view.phase!=='waiting'" :key="view.round" :launch="{setup:view.setup,fen:view.fen,preset:view.clock.preset,black:view.side==='black'}"
    :room="view" :code="saved?.code" :prefs="prefs" :connected="connected" :busy="busy" :skew="skew" :error="error" :act="act" @reconnect="reconnect" @back="emit('back')"/>
  <FriendMatch v-else-if="view && view.phase!=='waiting'" :room="view" :code="saved?.code??''" :prefs="prefs" :connected="connected"
    :busy="busy" :skew="skew" :error="error" :act="act" @reconnect="reconnect" @back="emit('back')"/>
  <div v-else class="lobby" :class="{seated:view}">
    <div v-if="view" class="preview">
      <ChessBoard view="preview" :game="view.game" :selected="null" :playing="true" :show-lights="false" :flipped="view.side==='black'"/>
    </div>
    <div class="paper">
      <div class="top"><h2><span class="stamp">弈</span>好友联机</h2>
        <button class="link" @click="emit('back')" :disabled="busy">返回首页</button>
      </div>
      <template v-if="!view">
        <p class="muted">游客可直接开房 · 凭房间号和密码入座</p>
        <label v-if="native && !serverUrl && !viaHub">房间服务地址
          <input v-model="address" :disabled="!!saved || busy" placeholder="https://…" type="url" @change="probe">
        </label>
        <div class="statusline">
          <span :class="{ok:service==='服务在线'}">{{service||'等待连接房间服务'}}</span>
          <button class="link" @click="probe">检测连接</button>
        </div>
        <template v-if="saved">
          <h3>房间 {{saved.code}}</h3>
          <button class="primary wide" @click="reconnect">重连上局</button>
          <button class="link wide" @click="confirming=true">忘记本机席位</button>
          <div v-if="confirming" class="row">
            <p>清除后无法找回这个席位，进行中的对局不会暂停。</p>
            <button @click="confirming=false">取消</button><button @click="forget(); confirming=false">确认清除</button>
          </div>
        </template>
        <form v-else @submit.prevent="seat">
          <div class="row">
            <button type="button" :aria-pressed="!joining" @click="joining=false">创建房间</button>
            <button type="button" :aria-pressed="joining" @click="joining=true">加入房间</button>
          </div>
          <label v-if="joining">房间号<input v-model.trim="code" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" required placeholder="四位数字"></label>
          <RoomModes v-if="!joining" :options="draft" :disabled="busy" @change="select" @edit="editMode"/>
          <label>房间密码<input v-model="password" type="password" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="off" required placeholder="四位数字，可用零开头"></label>
          <button :disabled="busy" class="primary wide">{{joining?'入座':'开一桌'}}</button>
        </form>
        <p class="tip">临时房间仅在服务运行期间保留。限时对局断线照常计时，请用原窗口重连。</p>
      </template>
      <template v-else>
        <div class="statusline">房间号 <strong>{{saved?.code}}</strong>
          <span v-if="connected" class="ok">已连接</span><button v-else @click="reconnect">重新连接</button>
        </div>
        <div class="seats">
          <span v-for="s in ([view.side,opposite(view.side)])" :key="s">
            <b :class="s">{{labels[s]}}</b> · {{s===view.side?'我':view.opponent==='empty'?'待入座':view.opponent==='offline'?'已断线':'好友'}}
            <small>{{view.ready.includes(s)?'已准备':'未准备'}}</small>
          </span>
        </div>
        <p class="muted">{{roomMode(view)}} · <template v-if="view.clock.untimed">不限时</template><template v-else>{{rule.name}} · 局 {{rule.minutes}} 分 · 首手 {{rule.opening}} 秒 · 步 {{rule.seconds}} 秒</template></p>
        <p class="muted">{{view.fen?'自定义棋局 · '+labels[view.game.turn]+'先行':initial?'指定开局 · '+initial:view.setup?'红方先行':'标准开局 · 红方先行'}}</p>
        <p v-if="view.setup?.veil==='none'" class="tip">{{summary(view.setup)}}</p>
        <p v-else-if="view.setup" class="tip">{{view.setup.veil==='mixed'?'双方暗子混排':'双方各自混排'}}，按原位行棋，走后揭开。</p>
        <details v-if="view.host" :open="expanded" @toggle="expanded=($event.target as HTMLDetailsElement).open">
          <summary>房主设置</summary>
          <p v-if="ready" class="tip">请先取消准备再编辑玩法。</p>
          <RoomModes :options="draft" :disabled="busy||!connected||!!ready" @change="select" @edit="editMode"/>
          <template v-if="!draft.setup&&!draft.fen">
            <label>起始棋谱 · 留空恢复标准开局<input v-model="moves" :disabled="busy||!connected||!!ready" placeholder="64-67 1-20"></label>
            <p class="tip">从左上到右下编号 0～89，按完整回合填写，最多 80 手。</p>
          </template>
          <div class="row">
            <button :disabled="busy||!connected||!dirty||!!ready" @click="configure">应用设置</button>
            <button v-if="dirty" :disabled="busy" @click="restore">放弃修改</button>
          </div>
        </details>
        <p class="tip">{{dirty?'请应用设置后再准备':view.note||'把房间号告诉好友，双方准备后开局。'}}</p>
        <button class="primary wide" :disabled="busy||!connected||!!dirty" @click="act({type:'ready'})">{{ready?'取消准备':'准备'}}</button>
        <button v-if="!confirming" class="link wide" @click="confirming=true">{{view.host?'解散房间':'离开房间'}}</button>
        <div v-else class="row"><button @click="confirming=false">取消</button>
          <button :disabled="busy||!connected" @click="act({type:'leave'})">{{view.host?'确认解散':'确认离开'}}</button>
        </div>
      </template>
      <p v-if="error" role="alert">{{error}}</p>
    </div>
  </div>
</template>
<style scoped>
.lobby {display:grid;align-items:center;width:min(94vw,472px);gap:26px}
.seated {width:min(95vw,1060px);grid-template-columns:minmax(0,1.25fr) minmax(358px,1fr)}
.preview {width:min(100%,72svh);justify-self:center}
.paper {background:linear-gradient(120deg,#fffdf3fa,#fff7e6f2),url('/mountains.jpg') top/cover;border-radius:16px;border:1px solid #bea77e;outline:1px solid #bc935477;outline-offset:-8px;padding:clamp(22px,3vw,36px);box-shadow:0 16px 42px #0c302b32;min-width:0}
.top,.statusline,.row,.seats,h2 {display:flex;align-items:center;justify-content:space-between;gap:8px}
h2 {font: bold clamp(24px,3vw,32px) var(--brush)}
.stamp {font-size:20px}
.statusline {margin:15px 0;border-block:1px solid #ad875259;padding:9px 0;font-size:14px}
strong {letter-spacing:.12em;font: bold 24px monospace}
.row {margin-top:12px;flex-wrap:wrap}
.row button,.seats span {flex:1}
.seats {text-align:center;margin-bottom:14px}
.seats span {background:#8150260b;border-radius:8px;padding:9px 0}
small {display:block;color:#45675e}
.muted,.tip {color:#52685d;font-size:14px;margin-top:8px;overflow-wrap:anywhere}
.tip {font-size:13px;margin-top:12px}
.link {border:0;background:none;padding:8px 0}
.wide {margin-top:14px;width:100%}
[aria-pressed=true] {background:#dbebdf;border-color:#246055}
label,summary {display:block;margin-top:16px;font-weight:bold;font-size:15px}
summary {display:list-item;cursor:pointer}
input {width:100%;border:1px solid #ae936180;background:#fffdf7;border-radius:7px;display:block;padding:11px;margin-top:6px;font-weight:400;font-family:inherit;font-size:16px;color:inherit}
.red,[role=alert] {color:var(--verm)}
.black {color:#162128}
.ok {color:#167054}
[role=alert] {margin-top:12px}
@media(max-width:760px),(orientation:portrait){.seated {width:min(94vw,472px);grid-template-columns:1fr;gap:14px}.preview {width:min(100%,33svh)}}
</style>
