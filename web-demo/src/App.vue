<!-- 本地对局入口。管理实战、沙盘、回放与支招的切换，普通棋规由 game.ts 执行，变体交给 VariantMatch。 -->
<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import { cancelPendingPlaces, playPiece } from './pieceSound'
import GameReview from './components/GameReview.vue'
import VariantMatch from './components/VariantMatch.vue'
import type {Deal} from './veil'
import {variantReplay,type Launch,type Play} from './variant'
import FriendLobby from './components/FriendLobby.vue'
import type {RoomOptions} from './roomProtocol'
import { fromFen, levels, type Options } from './positionCode'
import { think, releaseEngine } from './engine'
import { move } from './game'
import { drawWarning } from './rules/adjudication'
import { waitForMove } from './pace'
import AccountEntry from './components/AccountEntry.vue'
import PlatformHub from './components/PlatformHub.vue'
import {syncProgress,onProgressChange} from './challengeStore'
import {account,localKey,changeItem,rememberResult} from './platform'
import EndgameChallenge from './components/EndgameChallenge.vue'
import HomeScreen from './components/HomeScreen.vue'
import { opposite } from './rules/movement'
import { clocks, completeTurn, formatTime, mustReturn, newClock, pause, presets, returnSeconds, readSettings,
  restore, resume, saveKey, settingsKey, snapshot, takeBack, type Settings } from './localMatch'
import { isMate } from './tactics'
import { useMoveNotice } from './useMoveNotice'
import { setMusic, stopVoice } from './matchAudio'
import ChessBoard from './components/ChessBoard.vue'
import BoardActions from './components/BoardActions.vue'
import { replay, stepsOf } from './record'
import { labels, legalMoves, endings, type Game, type Side } from './game'
import { canUndo, choose, createSession, current, sandbox, undo, type Session } from './session'
import { notation } from './notation'
import { canSuggest, moveHints } from './boardView'
import type { Step } from './rules/movement'

// 实战不随界面模式切换而丢失。沙盘从第零步开始，只能退回自己的起点。
const live = ref(createSession())
const trial = ref<Session>()
const session = computed(() => trial.value ?? live.value)
const game = computed(() => current(session.value))
const steps = computed(() => session.value.history.length - 1)
const overlay = ref<HTMLDialogElement>()
const playing = ref(false)
const flipped = ref(false)
// 翻转同时接管下方阵营，棋盘数据、轮次和双方时钟不变。
const mine = computed<Side>(() => flipped.value ? 'black' : 'red')
const toast = ref('')
let toastTimer: number
const frames = shallowRef<Game[]>([])
// 回放期间允许临时进入沙盘。保留原帧和游标，只有当前显示回放时才锁定棋盘。
const inReplay = computed(() => frames.value.length > 0)
const reviewing = computed(() => inReplay.value && !trial.value)
const cursor = ref(0)
const frame = computed(() => frames.value[cursor.value])
const shown = computed(() => reviewing.value ? frame.value! : game.value)
// 只允许正式终局回放，关闭结算弹窗不会重新开放翻转。
const canReview = computed(() => !!current(live.value).end &&
  !trial.value && !playing.value && !reviewing.value)
const selected = computed(() => reviewing.value ? null : session.value.selected)
const targets = computed(() => selected.value === null ? undefined : moveHints(game.value, selected.value))

// 一个活动对局对应一个时钟。只有正式着法入档，沙盘与回放不改变计时基准。
const friends = ref(false)
const hub=ref(false)
const challenge=ref(false)
const menuHome=ref<InstanceType<typeof HomeScreen>>()
function openLocal(){
  show()
  menuHome.value?.openLocal()
}
const entry=ref(!account)
try{if(sessionStorage.getItem('guest'))entry.value=false}catch{/* 未授权存储 */}
function enterGuest(){
  entry.value=false
  try{sessionStorage.setItem('guest','yes')}catch{/* 仍可离线玩 */}
  if(!hub.value&&summary.value)show('load')
}
const rememberResultOnce=rememberResult()
const roomOptions=ref<RoomOptions>()
const variant=ref<Launch>()
const savedVariant=ref<{timing?:number;list:Play[];deal?:Deal;clock:ReturnType<typeof newClock>}>()
const canResume=ref(false)
const variantKey=localKey('xiangqi.variant.v9')
function refreshVariant(){
  variant.value=undefined;savedVariant.value=undefined;roomOptions.value=undefined
  try{canResume.value=!!localStorage.getItem(variantKey)}catch{canResume.value=false}
}
function launchVariant(config:Launch){
  if(canResume.value&&!window.confirm('开新局将替换保存的特殊对局，继续吗？'))return
  variant.value=config
}
function restoreVariant(){
  try{
    const data=JSON.parse(localStorage.getItem(variantKey)??'null')
    if(['first','three','ten','rooks'].includes(data.launch.setup.goal)||data.list.some((a:Play)=>['borrow','freeze','mute'].includes(a.op))){
      warning.value='此旧对局使用已移除的胜负条件或独立技能回合，请用旧版继续。'
      return
    }
    const c=data.clock
    if(!Number.isInteger(c.preset)||!presets[c.preset]||
      (data.launch.level!==undefined&&(!Number.isInteger(data.launch.level)||!levels[data.launch.level]))||c.preset!==data.launch.preset||!Array.isArray(c.spent)||c.spent.length!==data.list.length||
      c.spent.some((n:number)=>!Number.isFinite(n)||n<0)||!Number.isFinite(c.elapsed)||typeof c.startBlack!=='boolean'||
      (c.since!==null&&!Number.isFinite(c.since))||variantReplay(data.launch.setup,data.launch.fen,data.list,data.deal??undefined,!data.timing).at(-1)?.end)throw Error()
    savedVariant.value=data;variant.value=data.launch
  }catch{warning.value='特殊对局记录无法恢复，可另开新局'}
}
function invite(options?:RoomOptions){ roomOptions.value=options;friends.value=true }
const active = ref(false)
const now = ref(Date.now())
const clock = ref(newClock(0,false,now.value))
const real = computed(()=>current(live.value))
const analysing=ref(false)
const canAnalyse=computed(()=>computer.value&&!clock.value.fen&&!!real.value.end&&!trial.value&&!playing.value)
function openAnalysis(){
  if(!canAnalyse.value)return
  returnToBoard()
  silence()
  cancel()
  analysing.value=true
}
const computer=computed(()=>clock.value.difficulty!==undefined)
const botTurn=computed(()=>computer.value && !real.value.end && real.value.turn!==mine.value)
const canTakeBack=computed(()=>canUndo(session.value) && (trial.value || !computer.value ||
  live.value.history.some((g,i)=>i<live.value.history.length-1 && g.turn===mine.value)))
const botName=ref('皮卡鱼')
const foreground=ref(!document.hidden)
const time = computed(()=>clocks(clock.value,real.value.turn,now.value))
const allowTrial = computed(()=>inReplay.value || presets[clock.value.preset]!.sandbox)
const waiting = computed(()=>clock.value.since === null && !real.value.end)
const prefs = ref(readSettings(null))
const options = { legal:'合法落点', lights:'受威胁光效', recent:'上一步标记', sound:'棋子音效', voice:'战术语音', music:'背景音乐', timedVariants:'非普通模式计时' }
// 每次成功落子只分析一次。回放传入当前游标，沙盘保留入口前一手以判断再将。
const {notice,hideNotice,announceMove}=useMoveNotice()
function silence() {
  hideNotice()
  stopVoice()
}
function announce(history:Game[], at:number, simulated=false) {
  silence()
  announceMove(history,at,prefs.value,simulated ? trial.value?.prior : undefined,simulated)
}
function musicState() {
  setMusic(prefs.value.music && active.value && !waiting.value && !real.value.end && !document.hidden)
}
watch([active,waiting,()=>real.value.end,()=>prefs.value.music],musicState)
watch(()=>prefs.value.jade,on=>document.documentElement.classList.toggle('jade',on))
const warning = ref('')
const message = ref('')
let messageTimer: number
function tell(text:string) {
  message.value = text
  clearTimeout(messageTimer)
  messageTimer = window.setTimeout(()=>message.value='',3000)
}
function store(key:string, value:string|null) {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key,value)
    return true
  } catch {
    warning.value = '本地存储不可用，进度或设置可能无法保存'
    return false
  }
}
function save() {
  if (!active.value) return
  if (real.value.end) {
    store(localKey(saveKey),null)
    try{
      rememberResultOnce(real.value,{steps:stepsOf(live.value.history),fen:clock.value.fen,end:real.value.end,winner:real.value.winner},
        clock.value.difficulty===undefined?'本机双人':'人机对战')
    }catch{warning.value='本局未能归档，请检查设备空间'}
  }
  else store(localKey(saveKey),snapshot(live.value,clock.value,flipped.value))
}
let previous: ReturnType<typeof restore> | undefined
const summary = ref('')
function remember(data:ReturnType<typeof restore>) {
  previous = data
  summary.value = (data.clock.difficulty!==undefined?'人机 · ':'') + (data.clock.legacy || data.clock.previousOpening ? '旧时限 · ' : '') + (data.clock.untimed?'不限时':presets[data.clock.preset]!.name) + ' · ' + data.clock.spent.length + ' 手 · ' +
    labels[current(data.session).turn] + '行棋'
}
const dialogs = {
  menu:'对局菜单', preferences:'系统设置', pause:'已暂停', resign:'确认认输', draw:'求和',
  swap:'换边开局', restart:'重新开局', load:'继续上一局？', discard:'放弃上一局？', leave:'返回首页'
}
type Panel = keyof typeof dialogs
const panel = ref<Panel>()
const sheet = ref<HTMLDialogElement>()
function show(kind?:Panel) {
  panel.value = kind
  if (!kind) { sheet.value?.close(); return }
  cancel()
  // 打开普通菜单时电脑仍在思考，保留本手语音。正式暂停和退出仍会停播。
  if (botTurn.value && !waiting.value && !trial.value) hideNotice()
  else silence()
  nextTick(()=>{ if (panel.value && !sheet.value?.open) sheet.value?.showModal() })
}
function changeOption(key:keyof Settings) {
  prefs.value[key] = !prefs.value[key]
  if (!prefs.value.sound) cancelPendingPlaces()
  if(store(localKey(settingsKey),JSON.stringify(prefs.value))){
    try{changeItem('prefs',prefs.value)}catch{warning.value='同步队列写入失败'}
  }
}
function clearBoardUI() {
  analysing.value=false
  silence()
  show()
  cancel()
  cancelPendingPlaces()
  overlay.value?.close()
  playing.value = false
  message.value = ''
  trial.value = undefined
  frames.value = []
  cursor.value = 0
}
function enter(data: ReturnType<typeof restore>) {
  clearBoardUI()
  previous = undefined
  summary.value = ''
  botName.value='皮卡鱼'
  live.value = data.session
  clock.value = data.clock
  flipped.value = data.flipped
  now.value = Date.now()
  resume(clock.value, now.value)
  active.value = true
  if (tick()) save()
}
let pending: [number,boolean,Options] = [0,false,{}]
function start(preset:number, black:boolean,mode:Options={}) {
  pending = [preset,black,mode]
  if (previous) show('discard')
  else fresh(...pending)
}
function fresh(preset:number, black:boolean,mode:Options={untimed:clock.value.untimed,fen:clock.value.fen,difficulty:clock.value.difficulty}) {
  warning.value = ''
  const data=createSession()
  if(mode.fen) data.history=[fromFen(mode.fen)]
  enter({session:data,clock:{...newClock(preset,black,Date.now()),...mode},flipped:black})
}
function continueLast() { if (previous) enter(previous) }
function home() {
  if (!real.value.end) {
    if (!waiting.value && !tick()) return
    pause(clock.value,now.value)
    save()
    remember({session:{...live.value,selected:null,needsSelection:false},clock:clock.value,flipped:flipped.value})
  }
  clearBoardUI()
  active.value = false
  releaseEngine()
}
// 暂停、求和和认输都指向正式对局。确认框保持走表，只有明确暂停才停表。
function pauseMatch() {
  if (!tick() || trial.value || inReplay.value) return
  pause(clock.value,now.value)
  save()
  show('pause')
}
function unpause() {
  resume(clock.value,Date.now())
  show()
  tick()
  save()
}
function decide(reason:'agreement'|'resign'|'step-time'|'game-time') {
  const g = real.value
  if (g.end) return
  clearBoardUI()
  live.value.selected = null
  pause(clock.value,now.value)
  live.value.history[live.value.history.length-1] = {
    ...g, end:reason, winner:reason==='agreement' ? undefined : opposite(reason==='resign' && computer.value ? mine.value : g.turn)
  }
  save()
  nextTick(finish)
}
function confirm() {
  const action = panel.value
  if (action === 'discard') return fresh(...pending)
  if (action === 'leave') return home()
  if (!tick()) return
  if (action==='resign') decide('resign')
  if (action==='draw') decide('agreement')
  if (action==='restart' || action==='swap')
    fresh(clock.value.preset,action==='swap' ? mine.value==='red' : mine.value==='black')
}
function requestReset() {
  if (trial.value) {
    if (!beforeAction() || !trial.value) return
    cancel()
    cancelPendingPlaces()
    silence()
    trial.value = sandbox(trial.value.history[0]!,trial.value.prior)
  } else if (real.value.end) fresh(clock.value.preset,mine.value==='black')
  else show('restart')
}

// 定时器只负责重画。后台恢复、每个会改局面的动作，都用实际时间再次检查。
function tick() {
  if (!active.value || real.value.end) return false
  now.value = Date.now()
  if (time.value.expired) { decide(time.value.expired); return false }
  if (trial.value && mustReturn(real.value.turn,mine.value,time.value.remaining)) {
    cancel()
    cancelPendingPlaces()
    silence()
    trial.value = undefined
    show()
    tell('实战剩余 ≤ ' + returnSeconds + ' 秒，已自动退出沙盘')
    return false
  }
  return !waiting.value
}
function beforeAction() {
  return active.value && !panel.value && (inReplay.value || tick())
}
function back() {
  if (analysing.value || hub.value || friends.value || variant.value) return false
  if (panel.value === 'pause') { unpause(); return }
  if (panel.value) { show(); return }
  if (!active.value) return false
  if (overlay.value?.open) returnToBoard()
  else if (playing.value) finish()
  else if (trial.value) toggleTrial()
  else if (reviewing.value) exitReplay()
  else if (real.value.end) home()
  else show('leave')
}
function keydown(event:KeyboardEvent) {
  if (event.key === 'Escape' && !event.defaultPrevented && !playing.value && !sheet.value?.open && !overlay.value?.open) {
    if(back()!==false)event.preventDefault()
  }
}
function nativeBack(event:Event) {
  if (back()!==false) event.preventDefault()
}
function reconcile() {
  foreground.value=!document.hidden
  if (active.value) { tick(); save() }
  if (document.hidden) stopVoice()
  musicState()
}
let interval: number
onMounted(()=>{
  void syncProgress()
  window.addEventListener('online',syncProgress)
  window.addEventListener('storage',onProgressChange)
  try{hub.value=sessionStorage.getItem('open-club')==='yes';sessionStorage.removeItem('open-club')}catch{/* 本机存储不可用时仍可选局 */}
  refreshVariant()
  try {
    prefs.value = readSettings(localStorage.getItem(localKey(settingsKey)))
    const raw = localStorage.getItem(localKey(saveKey))
    if (raw) {
      try { remember(restore(raw)); if(!entry.value&&!hub.value)show('load') }
      catch { warning.value='旧对局记录无法恢复，请另开新局。' }
    }
  } catch { warning.value='本地存储不可用，无法读取进度。' }
  interval = window.setInterval(()=>{ if (active.value && !waiting.value && !real.value.end) tick() },150)
  document.addEventListener('visibilitychange',reconcile)
  window.addEventListener('pageshow',reconcile)
  window.addEventListener('pagehide',reconcile)
  window.addEventListener('keydown',keydown)
  window.addEventListener('chess-back',nativeBack)
})
onUnmounted(()=>{
  window.removeEventListener('online',syncProgress)
  window.removeEventListener('storage',onProgressChange)
  silence()
  setMusic(false)
  document.documentElement.classList.remove('jade')
  clearInterval(interval)
  clearTimeout(messageTimer)
  document.removeEventListener('visibilitychange',reconcile)
  window.removeEventListener('pageshow',reconcile)
  window.removeEventListener('pagehide',reconcile)
  window.removeEventListener('keydown',keydown)
  window.removeEventListener('chess-back',nativeBack)
})

// 支招只传一份副本。用户改变局面或离开模式时销毁旧任务，杜绝过期建议。
const advice = shallowRef<Step>()
const thinking = ref(false)
const failed = ref(false)
let worker: Worker | undefined
let timeout: number | undefined
function cancel() {
  suggestion?.abort()
  suggestion=undefined
  window.clearTimeout(timeout)
  worker?.terminate()
  worker = undefined
  advice.value = undefined
  thinking.value = failed.value = false
  clearTimeout(toastTimer)
  toast.value = ''
}
// 棋局对象、暂停、菜单、前后台变化都会取消上一次请求。沙盘不暂停实战。
let suggestion:AbortController|undefined
onUnmounted(()=>{cancel();releaseEngine()})
// 普通菜单保持走表，电脑也应继续思考。正式暂停或切到后台才取消请求。
watch(()=>active.value && botTurn.value && !waiting.value && foreground.value
  ? real.value : undefined,async (position,_,cleanup)=>{
  if(!position) return
  const controller=new AbortController()
  cleanup(()=>controller.abort())
  const signal=controller.signal
  try{
    const began=performance.now()
    const answer=await think(position,clock.value.difficulty!,signal)
    await waitForMove(position,began,signal,time.value.remaining)
    if(signal.aborted || !foreground.value || !active.value || real.value!==position || !botTurn.value || !tick()) return
    const next=move(position,answer.step.from,answer.step.to)
    if(!next) return
    botName.value=answer.source
    live.value.history.push(next)
    completeTurn(clock.value,now.value)
    if(next.end)pause(clock.value,now.value)
    save()
    if(next.end){trial.value=undefined;show()}
    if(!trial.value){
      announce(live.value.history,live.value.history.length-1)
      if(isMate(next)) playing.value=true
      else if(next.end) nextTick(finish)
    }
    tick()
  }catch(e){if(!signal.aborted) tell('引擎未返回着法，请暂停后重试')}
})
function requestAdvice() {
  if (!beforeAction() || reviewing.value || playing.value || !canSuggest(game.value,mine.value)) return
  const stop = advice.value || thinking.value
  cancel()
  if (stop) return
  const position = game.value
  const fail = () => { cancel(); failed.value = true }
  if(computer.value && !trial.value){
    const task=suggestion=new AbortController()
    thinking.value=true
    void think(position,4,task.signal).then(({step})=>{
      if(suggestion!==task||game.value!==position) return
      cancel()
      advice.value=step
    }).catch(()=>{if(suggestion===task) fail()})
    return
  }
  try {
    const task = new Worker(new URL('./advice.worker.ts',import.meta.url),{type:'module'})
    worker = task
    thinking.value = true
    task.onmessage = ({data}: MessageEvent<Step | undefined>) => {
      if (worker !== task || game.value !== position) return
      cancel()
      if (!data || !legalMoves(position,data.from).some(m => m.to === data.to)) return fail()
      advice.value = data
    }
    task.onerror = () => { if (task === worker) fail() }
    timeout = window.setTimeout(fail,8000)
    task.postMessage(JSON.parse(JSON.stringify(position)))
  } catch { fail() }
}
function toggleTrial() {
  if (!beforeAction() || playing.value || (!trial.value && (!allowTrial.value || shown.value.end))) return
  if (!inReplay.value && !trial.value && mustReturn(real.value.turn,mine.value,time.value.remaining)) {
    tell('实战剩余 ≤ ' + returnSeconds + ' 秒，请先走棋')
    return
  }
  cancel()
  cancelPendingPlaces()
  silence()
  // 沙盘沿用入口视角，整个推演过程都不能切换执棋方。
  const prior=inReplay.value ? frames.value[cursor.value-1] : live.value.history.at(-2)
  trial.value = trial.value ? undefined : sandbox(shown.value,prior)
}
function flip() {
  if (!beforeAction() || playing.value || trial.value || reviewing.value || game.value.end) return
  cancel()
  live.value.selected=null
  live.value.needsSelection=false
  flipped.value = !flipped.value
  clock.value.startBlack=flipped.value
  tell('已换边，我执'+(flipped.value?'黑':'红'))
  save()
}
function review() {
  if (!canReview.value) return
  cancelPendingPlaces()
  cancel()
  silence()
  cursor.value = 0
  const list = replay(stepsOf(live.value.history),clock.value.fen?fromFen(clock.value.fen):undefined)
  // 超时、认输或协议和棋不会增加着法，最后一帧仍须锁定。
  if (!list.at(-1)!.end) list[list.length-1] = real.value
  frames.value = list
}

// 仅用户实际切换了一手时发声，进出回放和沙盘均不算走棋。
function stepReplay(delta: -1 | 1) {
  const next = cursor.value + delta
  if (!reviewing.value || !frames.value[next]) return
  cursor.value = next
  if (delta === 1) {
    announce(frames.value,next)
  } else {
    silence()
    if (prefs.value.sound) playPiece('undo')
  }
}
function exitReplay() {
  silence()
  cancelPendingPlaces()
  frames.value = []
}

// 记谱和颜色都取走子前的行棋方。走子后的 turn 只用于提示谁需要应将。
const played = computed(() => {
  const before = frames.value[cursor.value - 1]
  const step = frame.value?.last
  if (!before || !step) return
  return { side:before.turn, text:labels[before.turn] + notation(before,step) }
})
const side = computed(() => shown.value.winner ?? shown.value.turn)
const state = computed(() => {
  const g = shown.value
  if (g.winner) return labels[g.winner] + '获胜'
  return g.end ? '和棋' : labels[g.turn] + '行棋'
})
const hint = computed(() => {
  const g = shown.value
  if (reviewing.value) {
    if (g.end) return endings[g.end] + ' · ' + state.value
    if (g.checked) return '将军 · ' + labels[g.turn] + '应将'
    return '目前只支持查看本次对局'
  }
  if (g.end) return endings[g.end] + ' · ' + (trial.value ? '模拟结束，可悔棋' : '本局已结束')
  if (!trial.value && botTurn.value) return botName.value+' · '+levels[clock.value.difficulty!]+' · 思考中…'
  if (g.mustVary === g.turn && !advice.value) return g.checked ? '长将请变招 · 请应将且不要反将' : '长将请变招'
  if (advice.value) return '建议走 ' + notation(g,advice.value) + ' · 点棋子继续'
  if (thinking.value) return '正在计算推荐走法…'
  if (failed.value) return '未能取得建议，请重试。'
  if (g.checked) return '将军！' + labels[g.turn] + '必须先应将。'
  if (session.value.needsSelection) return '请先选择' + labels[g.turn] + '棋子。'
  const piece = g.pieces.find(p => p.at === selected.value)
  if (piece) return '已选「' + piece.name + '」 · ' + (targets.value?.size ? targets.value.size + ' 个合法落点' : '无合法落点')
  if (!trial.value && computer.value) return botName.value+' · '+levels[clock.value.difficulty!]+' · 轮到你'
  return (trial.value ? '' : '我执' + (flipped.value ? '黑' : '红') + ' · ') + '请点选' + labels[g.turn] + '棋子'
})

function handlePoint(at: number) {
  if (!trial.value && botTurn.value) return
  if (!beforeAction() || playing.value || reviewing.value) return
  cancel()
  message.value = ''
  hideNotice()
  const result = choose(session.value, at)
  if (result === 'illegal' || result === 'long-check') {
    toast.value = result === 'long-check' ? '长将请变招' :
      game.value.checked ? '这一步不合法，请先解将' : '这一步不合法，请另选落点'
    toastTimer = window.setTimeout(() => { toast.value = '' }, 1600)
    return
  }
  if (result === 'ignored') return
  if (result !== 'moved') {
    if (prefs.value.sound) playPiece(result === 'selected' ? 'lift' : 'place')
    return
  }
  announce(session.value.history,steps.value,!!trial.value)
  if (trial.value) return
  completeTurn(clock.value,now.value)
  if(game.value.end)pause(clock.value,now.value)
  save()
  if (isMate(game.value)) playing.value = true
  else if (game.value.end) nextTick(finish)
}
function handleUndo() {
  if (!beforeAction() || playing.value || reviewing.value) return
  cancel()
  if (!canTakeBack.value || !undo(session.value)) return
  silence()
  if (!trial.value) {
    takeBack(clock.value,now.value)
    if(computer.value && real.value.turn!==mine.value && undo(live.value))
      takeBack(clock.value,now.value)
    save()
  }
  if (prefs.value.sound) playPiece('undo')
}
function finish() {
  hideNotice()
  playing.value = false
  if (game.value.end && !trial.value) overlay.value?.showModal()
}
function returnToBoard() {
  overlay.value?.close()
}
</script>

<template>
  <AccountEntry v-if="entry" :from-hub="hub" @guest="enterGuest"/>
  <VariantMatch v-else-if="variant" :launch="variant" :prefs="prefs" :saved="savedVariant" @back="refreshVariant"/>
  <FriendLobby v-else-if="friends" :initial="roomOptions" :prefs="prefs" @back="friends=false;refreshVariant()" />
  <PlatformHub :prefs="prefs" v-else-if="hub" @login="entry=true" @back="hub=false" @enter="hub=false;invite()" @prefs="prefs=readSettings($event)"/>
  <EndgameChallenge v-else-if="challenge" :prefs="prefs" @close="challenge=false"/>
  <HomeScreen ref="menuHome" @challenge="challenge=true" @platform="hub=true" v-else-if="!active"  :timed-variants="prefs.timedVariants" @special="launchVariant" @restore="restoreVariant" :resume-special="canResume" @friends="invite" :summary-text="summary" :warning="warning"
    @start="start" @resume="continueLast" @settings="show('preferences')" />
  <main v-else v-show="!analysing" :class="{ simulation: trial }">
    <header>
      <div class="heading">
        <button v-if="!trial && !reviewing" class="menu-link" aria-label="对局菜单" :disabled="playing" @click="show('menu')">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5h18M3 12h18M3 19h18"/></svg>
        </button>
        <span v-else class="stamp">{{trial?'演':'弈'}}</span>
        <h1>{{ trial ? '沙盘推演' : reviewing ? '本局回放' : computer ? '人机对战' : '中国象棋' }}</h1>
        <button v-if="!trial && !real.end" class="pause" @click="pauseMatch">暂停</button>
        <button v-else-if="!trial && !reviewing" class="pause" @click="home">首页</button>
        <small v-else>{{ inReplay ? '本局' : '实战' }}</small>
      </div>
      <div v-if="!inReplay&&!clock.untimed" class="clocks" :class="{ urgent:!real.end && time.remaining<=returnSeconds*1000 }">
        <div class="red" :class="{running:real.turn==='red' && !real.end}"><span>红方</span><b>{{formatTime(time.red)}}</b></div>
        <div class="step"><span>{{trial ? '实战' : !steps && !clock.legacy ? '首手' : '步时'}}</span><b>{{formatTime(time.step)}}</b></div>
        <div class="black" :class="{running:real.turn==='black' && !real.end}"><span>黑方</span><b>{{formatTime(time.black)}}</b></div>
      </div>
    </header>
    <div v-if="reviewing" class="status replay-status" aria-live="polite">
      <strong v-if="played" :class="played.side">第 {{ cursor }} 手 · {{ played.text }}</strong>
      <strong v-else :class="shown.turn">开局 · {{labels[shown.turn]}}先行</strong>
      <span>共 {{ steps }} 手</span>
      <button v-if="canAnalyse" class="primary" @click="openAnalysis">复盘</button>
    </div>
    <div v-else class="status" aria-live="polite">
      <strong :class="shown.end && !shown.winner ? null : side">{{ state }}</strong>
      <span>{{ trial ? '模拟' : '已行' }} <b>{{ steps }}</b> 步</span>
      <button v-if="trial" @click="toggleTrial">{{ inReplay ? '返回回放' : '返回实战' }}</button>
      <button v-else :disabled="!canReview" @click="review">本局回放</button>
      <button v-if="canAnalyse" class="primary" @click="openAnalysis">复盘</button>
    </div>
    <div class="playfield">
      <div class="stage">
        <ChessBoard :view="trial ? 'trial' : reviewing ? 'review' : 'live'" @mate-done="finish"
          :game="shown" :selected="advice ? null : selected" :targets="advice || !prefs.legal ? undefined : targets"
          :show-lights="prefs.lights" :show-recent="prefs.recent"
          :flipped="flipped" :perspective="mine" :advice="advice" :playing="playing || reviewing || (!trial && botTurn)" @choose="handlePoint">
          <span v-if="trial" class="trial-seal" aria-hidden="true">沙盘</span>
        </ChessBoard>
        <span v-if="toast" class="toast" role="status">{{ toast }}</span>
        <div v-if="notice && !toast" class="call" :key="notice.id" role="status">
          <span>{{ notice.text }}</span>
        </div>
      </div>
    </div>
    <div class="info">
      <p role="status" :class="{ warning: !!message || (!reviewing && (shown.checked || shown.mustVary === shown.turn) && !shown.end) }">{{ message || hint }}</p>
      <p v-if="warning" role="alert">{{ warning }}</p>
      <p v-else-if="reviewing">{{ shown.end && steps ? '可退回上一步进入沙盘' : shown.end ? '本局尚未走子' : '可从当前局面进入沙盘推演' }}</p>
      <p v-else-if="!shown.end && drawWarning(shown.trail)" class="warning">{{drawWarning(shown.trail)}}</p>
      <p v-else-if="prefs.legal && selected !== null" class="legend"><span class="safe">可走</span><span>可能丢子或换亏</span></p>
      <p v-else-if="trial && inReplay">从{{ cursor ? '第 ' + cursor + ' 手后' : '开局' }}推演，不改变原局</p>
      <p v-else-if="trial&&!clock.untimed">实战{{ labels[real.turn] }}计时中，己方剩 {{returnSeconds}} 秒自动返回</p>
      <p v-else-if="game.end">棋盘已锁定，可回放或重来。</p>
      <p v-else class="legend"><span v-if="prefs.lights">己方受威胁</span><span v-if="prefs.lights">对方受威胁</span></p>
    </div>
    <div v-if="reviewing" class="actions review">
      <button :disabled="cursor === 0" @click="stepReplay(-1)">上一步</button>
      <button :disabled="cursor === steps" @click="stepReplay(1)">下一步</button>
      <button class="primary" :disabled="!allowTrial || !!shown.end" @click="toggleTrial">沙盘</button>
      <button @click="exitReplay">退出回放</button>
    </div>
    <BoardActions v-else :allow-trial="allowTrial" :trial="!!trial" :locked="playing" :ended="!!game.end"
      :undoable="!!canTakeBack" :can-advise="canSuggest(game,mine)"
      :suggesting="thinking || !!advice" :flipped="flipped"
      @trial="toggleTrial" @undo="handleUndo" @suggest="requestAdvice" @flip="flip" @reset="requestReset" />
  </main>
  <GameReview v-if="analysing" :frames="live.history" :initial="reviewing?cursor:undefined" :prefs="prefs" :flipped="flipped"
    :result="real.winner?labels[real.winner]+'获胜':'和棋'" @close="analysing=false"/>
  <dialog ref="overlay" aria-label="对局结果" @cancel.prevent="returnToBoard">
    <section v-if="game.end" :class="game.winner">
      <span class="stamp">{{ game.winner ? '胜' : '和' }}</span>
      <h2>{{ state }}</h2>
      <p>{{ endings[game.end] }} · 共 {{ steps }} 步</p>
      <div class="results" :class="{withReview:canAnalyse}">
        <button @click="returnToBoard">返回棋盘</button>
        <button v-if="canAnalyse" class="primary" @click="openAnalysis">复盘</button>
        <button :class="{primary:!canAnalyse}" @click="requestReset()">再来一局</button>
      </div>
      <button class="result-home" @click="home">返回首页</button>
    </section>
  </dialog>
  <!-- 一个原生模态窗口承载操作和确认，避免同时点到棋盘。 -->
  <dialog class="sheet" ref="sheet" aria-labelledby="sheet-title" @cancel.prevent="back">
    <template v-if="panel">
      <h2 id="sheet-title">{{ dialogs[panel] }}</h2>
      <p class="menu-time" v-if="active && !clock.untimed && !real.end && !waiting">
        {{ labels[real.turn] }}计时中 · 剩余 {{formatTime(time.remaining)}}
      </p>
      <template v-if="panel==='menu'">
        <div class="menu-items">
          <template v-if="!real.end">
            <button @click="pauseMatch">暂停</button>
            <button @click="show('swap')">换边开局</button>
            <button @click="show('draw')">求和</button>
            <button @click="show('resign')">认输</button>
          </template>

          <button @click="real.end ? home() : show('leave')">返回首页</button>
        </div>
        <button class="primary wide" @click="show()">返回棋盘</button>
      </template>
      <template v-else-if="panel==='preferences'">
        <div class="themes" role="group" aria-label="棋盘套装">
          <button v-for="(name,i) in ['山水木纹','青瓷竹影']" :key="name" :aria-pressed="prefs.jade===!!i"
            @click="prefs.jade!==!!i && changeOption('jade')"><i></i>{{name}}</button>
        </div>
        <button v-for="(label,k) in options" :key="k" class="setting" role="switch"
          :aria-checked="prefs[k]" @click="changeOption(k)">{{ label }}<i></i></button>
        <p class="audio-note">计时设置对新开的揭棋、创造及自定义棋局生效。联机以房主设置为准。关闭战术语音后仍播报将军和吃子。</p>
        <button v-if="!active" class="wide" aria-label="本机双人" @click="openLocal">本机双人 · 同屏调试</button>
        <button class="primary wide" @click="show()">完成</button>
      </template>
      <template v-else-if="panel==='load'">
        <p>{{ summary }}</p>
        <p v-if="previous?.clock.untimed">本局不限时。</p>
        <p v-else>{{ previous?.clock.since === null ? '已保存，继续后开始计时。' : '离开期间继续计时，恢复时核对剩余时间。' }}</p>
        <div class="results">
          <button @click="show()">先回首页</button>
          <button class="primary" @click="continueLast">继续对局</button>
        </div>
      </template>
      <template v-else-if="panel==='pause'">
        <p>双方已停表，轮到{{ labels[real.turn] }}。</p>
        <div class="results">
          <button @click="home">保存并退出</button>
          <button class="primary" @click="unpause">继续对局</button>
        </div>
      </template>
      <template v-else>
        <p v-if="panel==='resign'">{{labels[computer ? mine : real.turn]}}认输，{{labels[opposite(computer ? mine : real.turn)]}}获胜。确认结束本局？</p>
        <p v-if="panel==='draw' && computer">确认以和棋结束本局？</p>
        <p v-else-if="panel==='draw'">{{labels[real.turn]}}提议和棋，请{{labels[opposite(real.turn)]}}确认。</p>
        <p v-if="panel==='leave'">保存当前局面，下次可继续对局。</p>
        <p v-if="panel==='swap'">下一局下方执{{mine==='black'?'红':'黑'}}，由{{labels[live.history[0]!.turn]}}先行。当前对局将被替换。</p>
        <p v-if="panel==='restart'">保留视角和计时设置，清空本局记录。</p>
        <p v-if="panel==='discard'">新局会替换已保存的上一局，原对局记录将无法恢复。</p>
        <div class="results">
          <button @click="show()">{{ panel==='draw' ? '拒绝' : '取消' }}</button>
          <button class="primary" @click="confirm">{{panel==='draw'?'同意和棋':panel==='leave'?'保存并退出':panel==='discard'?'放弃并开局':'确认'}}</button>
        </div>
      </template>
      <p v-if="warning" role="alert">{{warning}}</p>
    </template>
  </dialog>
</template>
