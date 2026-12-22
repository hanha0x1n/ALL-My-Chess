<!-- 创造与揭棋共用的对局页。服务器持有房间实战，沙盘与回放视图始终留在本机。 -->
<script setup lang="ts">
import {inHomeHalf,blockedCannonShot} from '../variantMoves'
import {loanName} from '../pieces'
import {computed,ref,shallowRef,watch,onMounted,onUnmounted} from 'vue'
import ChessBoard from './ChessBoard.vue'
import {words,type Feedback} from '../tactics'
import {variantHints} from '../boardView'
import {goals,goalOutcome,progress} from '../variantGoals'
import {localKey,rememberResult} from '../platform'
import {chooseCast} from '../variantAI'
import {beforeChoices,beforeSkill,openWindow,isLoan,type SkillWindow,type SkillPhase,canCast,casts,afterSkill,combos,blastWarning,repeatCheck,skillWindow,type Cast,type Skill,begin,previewAction,advance,plays,variantReplay,summary,names,groups, type Variant,type Launch,type Op,type Play} from '../variant'
import {dealOf,trialStart,type Deal} from '../veil'
import {labels,endings,type Side} from '../game'
import {opposite,type Step} from '../rules/movement'
import {clocks,newClock,completeTurn,formatTime,presets,pause,resume,takeBack,mustReturn,type Settings,type Clock} from '../localMatch'
import RoomChat from './RoomChat.vue'
import {requests,type Action,type RoomView} from '../roomProtocol'
import {playPiece} from '../pieceSound'
import {announceStep,stopVoice,setMusic} from '../matchAudio'
import {levels} from '../positionCode'
import {searchVariant} from '../variantTask'
import {waitForMove} from '../pace'

const props=defineProps<{launch:Launch;prefs:Settings;room?:RoomView;busy?:boolean;connected?:boolean;skew?:number;error?:string;code?:string
  act?:(action:Action)=>Promise<boolean|undefined>;saved?:{timing?:number;list:Play[];clock:Clock;deal?:Deal;skillPhase?:SkillPhase;skillUntil?:number;prepared?:Cast}}>()
const emit=defineEmits<{back:[];reconnect:[]}>()
const storeKey=localKey('xiangqi.variant.v9')
const archive=rememberResult()
const l=props.launch
const standardClock=()=>({...newClock(l.preset,l.black,Date.now(),l.untimed),fen:l.fen})
const clock=ref(props.saved?.clock??standardClock())

const mine=ref<Side>(props.room?.side??(clock.value.startBlack?'black':'red'))
const history=shallowRef<Variant[]>(variantReplay(l.setup,l.fen,props.saved?.list??[],props.room?null:(props.saved?.deal??undefined),!!props.saved&&!props.saved.timing))
const real=computed(()=>history.value.at(-1)!)
const trial=shallowRef<Variant[]>()
const cursor=ref<number>()
const op=ref<Op>('walk'),selected=ref<number|null>(null)
const notice=ref(''), menu=ref(false), chatting=ref(false), now=ref(Date.now())
const title=l.setup.veil==='none'?'创造模式':l.setup.veil==='mixed'?'纯揭棋':'阵营揭棋'
const bot=computed(()=>!props.room&&l.level!==undefined&&mine.value!==real.value.turn)
const locked=computed(()=>!!props.room&&(!props.connected||!!props.busy))
// 走前选择只绑定到即将走的这一手。实战、沙盘各自保存选择和阶段，联机只采用房间裁判的结果。
const localWindow=shallowRef<SkillWindow>(),trialWindow=shallowRef<SkillWindow>()
const localPre=shallowRef<Cast>(),trialPre=shallowRef<Cast>()
const untimed=computed(()=>!!(props.room?.clock??clock.value).untimed)
const currentWindow=computed(()=>trial.value?trialWindow.value:props.room?
  props.room.skillPhase?{phase:props.room.skillPhase,until:props.room.skillUntil}:undefined:localWindow.value)
const beforePhase=computed(()=>currentWindow.value?.phase==='before')
const until=computed(()=>currentWindow.value?.until)
const liveBoard=computed(()=>{
  const choice=props.room?props.room.prepared:localPre.value
  return choice?beforeSkill(real.value,choice)??real.value:real.value
})
const shown=computed(()=>{
  const g=trial.value?.at(-1)
  if(g)return trialPre.value?beforeSkill(g,trialPre.value)??g:g
  return cursor.value===undefined?liveBoard.value:history.value[cursor.value]!
})
const choosing=computed(()=>!!currentWindow.value&&!shown.value.end&&(cursor.value===undefined||!!trial.value))
const caster=computed(()=>beforePhase.value?shown.value.turn:opposite(shown.value.turn))
const canChoose=computed(()=>choosing.value&&(!!trial.value||!props.room||!locked.value&&mine.value===caster.value))

// 进入一方的回合。电脑自动选择，玩家在独立阶段选择。手动模式没有截止时间。
function startTurn(sim:boolean,at:number){
  const board=sim?trial.value!.at(-1)!:real.value
  const pre=sim?trialPre:localPre
  pre.value=undefined
  const stage=sim?trialWindow:localWindow
  stage.value=undefined
  if(board.end)return
  // 电脑的走前技能由 Worker 和具体着法一起选择，等待期间不改变棋盘。
  if(sim||!bot.value)stage.value=openWindow(board,'before',at,untimed.value)
  if(!sim){
    if(stage.value)pause(clock.value,at)
    else resume(clock.value,at)
  }
}
if(!props.room){
  if(!props.saved)startTurn(false,now.value)
  else{
    const {prepared,skillUntil,skillPhase}=props.saved
    if(prepared&&beforeSkill(real.value,prepared))localPre.value=prepared
    const phase=skillPhase??(skillUntil!==undefined?'after':undefined)
    if(!localPre.value&&(phase==='before'||phase==='after')){
      const stage=openWindow(real.value,phase,now.value,untimed.value)
      if(stage&&untimed.value)localWindow.value=stage
      else if(stage&&skillUntil!==undefined&&Number.isFinite(skillUntil))
        localWindow.value={phase,until:Math.min(skillUntil,now.value+skillWindow)}
    }
    if(!localWindow.value)resume(clock.value,now.value)
  }
}
// 更新界面的时钟每 200 毫秒跳一次。第一帧不能因采样偏差多显示一秒。
const remainingMs=computed(()=>Math.max(0,Math.min(skillWindow,
  (until.value??0)-now.value-(trial.value?0:props.skew??0))))
const remaining=computed(()=>Math.ceil(remainingMs.value/1000))
const picked=ref<Skill>()
const choices=computed(()=>choosing.value&&canChoose.value?[...(beforePhase.value?beforeChoices(shown.value):casts(shown.value))]:[])
const skillTargets=computed(()=>choices.value.filter(a=>a.op===picked.value))
const prompt=computed(()=>{
  if(!canChoose.value)return '等待'+labels[caster.value]+'选择技能'
  if(!picked.value)return beforePhase.value?'可先借步，使用后走完不能再施法':untimed.value?'任选一个技能，或点跳过':'可用一个技能，超时自动跳过'
  if(isLoan(picked.value))return '选择己方子，两回合内可走空点一次，可将军'
  if(picked.value==='cupid')return selected.value===null?'先选 A，获得三条命并失去吃子能力':'再选 B，B 阵亡时 A 殉情'
  if(picked.value==='revive')return '点选阵亡棋子，自动选择安全位置'
  if(picked.value==='freeze'||picked.value==='mute')return '点选一枚敌方非将帅棋子'
  return '点选己方棋子施放'+names[picked.value]
})
function chooseSkill(k:Skill){
  selected.value=null
  picked.value=picked.value===k?undefined:k
}
function finishSkill(choice?:Cast){
  const sim=!!trial.value
  if(!canChoose.value)return
  const current=Date.now(),deadline=until.value
  if(deadline!==undefined&&current+(sim?0:props.skew??0)>=deadline)choice=undefined
  if(!sim&&props.room){
    void props.act?.({type:'skill',choice})
    return
  }
  const at=Math.min(current,deadline??current)
  const game=shown.value
  const stage=sim?trialWindow:localWindow
  if(beforePhase.value){
    if(choice&&!beforeSkill(game,choice))return say('该目标不可用，请换一个棋子')
    const pending=sim?trialPre:localPre
    pending.value=choice
    stage.value=undefined
    if(!sim)resume(clock.value,at)
  }else{
    const next=choice?afterSkill(game,choice):game
    if(!next)return say('此技能会使己方受将或造成重复将军，请换目标')
    const line=[...(sim?trial.value!:history.value).slice(0,-1),next]
    if(sim)trial.value=line
    else history.value=line
    startTurn(sim,at)
    if(choice&&next.checked&&!game.checked||next.end==='checkmate')sound(line,line.length-1,sim)
  }
  resetUI()
  if(!sim)save()
}
function pickSquare(at:number){
  if(!picked.value)return say('先选择技能，或点跳过')
  if(picked.value==='cupid'&&selected.value===null){
    if(!skillTargets.value.some(a=>a.from===at))return say('请选择己方非将帅棋子')
    selected.value=at;return
  }
  if(selected.value===at){selected.value=null;return}
  const target=skillTargets.value.find(a=>a.to===at&&(selected.value===null||a.from===selected.value))
  if(!target||target.op==='revive')return say('请点选有效目标')
  finishSkill(target)
}
const frozen=computed(()=>props.room?props.room.phase==='paused':clock.value.since===null&&!real.value.end&&!localWindow.value)
const time=computed(()=>clocks(props.room?.clock??clock.value,real.value.turn,now.value+(props.skew??0)))
const allowed=computed(()=>choosing.value?canChoose.value:!!trial.value||(!real.value.end&&!frozen.value&&cursor.value===undefined&&!bot.value&&
  (!props.room||props.connected&&!props.busy&&props.room.phase==='playing'&&real.value.turn===mine.value)))
const skillList=groups[1].items.filter(([k])=>l.setup.flags.includes(k))
const availableList=computed(()=>beforePhase.value?skillList.filter(([k])=>isLoan(k)):skillList)
const canMerge=l.setup.flags.some(k=>Object.hasOwn(combos,k))
const targets=computed(()=>choosing.value?undefined:props.prefs.legal&&selected.value!==null?
  variantHints(shown.value,op.value,selected.value):undefined)
let adviceRequest:AbortController|undefined
function clearAdvice(){adviceRequest?.abort();adviceRequest=undefined;advice.value=undefined}
const stepCount=computed(()=>trial.value?trial.value.length-1:cursor.value??history.value.length-1)
const advice=ref<Step>()
const marked=computed(()=>new Set(skillTargets.value.filter(a=>selected.value===null||a.from===selected.value).map(a=>selected.value===null?a.from:a.to)))
const stats=computed(()=>shown.value.stats[shown.value.turn])
const danger=computed(()=>blastWarning(shown.value))
const help=computed(()=>{
  if(shown.value.end)return (shown.value.end==='goal'?goalOutcome(shown.value)?.reason??'达成目标':endings[shown.value.end!])+' · '+(shown.value.winner?labels[shown.value.winner!]+'胜':'和棋')
  if(cursor.value!==undefined&&!trial.value)return shown.value.note??'初始局面'
  if(shown.value.mustVary===shown.value.turn)return '长将请变招，本手不能继续将军'
  if(op.value==='merge')return selected.value===null?'选第一枚棋子，再选保留位置的第二枚':'选择保留位置的另一枚棋子'
  if(!trial.value&&bot.value)return '变体人机 · '+levels[l.level!]+' · 思考中…'
  const loan=shown.value.pieces.find(q=>q.at===selected.value)?.loan
  if(loan)return '借'+loanName(loan.kind)+' · 仅走空点，可将军 · 剩 '+loan.turns+' 回合'
  if(shown.value.prepared)return '已施放'+names[shown.value.prepared.op]+'，请选择棋子行棋'
  if(shown.value.checked)return '将军，请先应将'
  return shown.value.note??(shown.value.pool.length?'点暗子按原位走，落子后揭开':'点选己方棋子开始')
})
let noteTimer:number
function say(s:string){clearTimeout(noteTimer);notice.value=s;noteTimer=window.setTimeout(()=>notice.value='',2600)}
function resetUI(){
  picked.value=undefined;selected.value=null;op.value='walk';clearAdvice();notice.value=''
}
function save(){
  if(props.room)return
  try{
    if(real.value.end){
      localStorage.removeItem(storeKey)
      archive(real.value,{timing:real.value.rules.legacyTiming?undefined:2,fen:l.fen,setup:l.setup,plays:plays(history.value),end:real.value.end,winner:real.value.winner},
        l.level===undefined?'本机双人':'变体人机')
    }
    else localStorage.setItem(storeKey,JSON.stringify({timing:real.value.rules.legacyTiming?undefined:2,launch:l,clock:clock.value,skillPhase:localWindow.value?.phase,skillUntil:localWindow.value?.until,prepared:localPre.value,list:plays(history.value),deal:dealOf(real.value)}))
  }catch{say('无法保存本局，请检查本机存储')}
}
function back(force=false){
  if(!props.room){
    if(force){try{localStorage.removeItem(storeKey)}catch{/* 仍可退出 */}}
    else{pause(clock.value,Date.now());save()}
  }
  emit('back')
}
function clearTrial(){
  trialWindow.value=undefined;trialPre.value=undefined;trial.value=undefined
}
function conclude(end:'step-time'|'game-time'|'resign'|'agreement'){
  const g=real.value
  if(g.end||props.room)return
  pause(clock.value,Date.now());silence()
  const loser=end==='resign'&&l.level!==undefined?mine.value:g.turn
  history.value=[...history.value.slice(0,-1),{...g,end,winner:end==='agreement'?undefined:opposite(loser)}]
  clearTrial();menu.value=false;resetUI();save()
}
function tick(){
  now.value=Date.now()
  // 页面挂起时可能连续错过走后、走前两个窗口，各按原截止时刻结算。
  for(let i=0;i<2&&(!props.room||trial.value)&&until.value!==undefined&&now.value>=until.value;i++)finishSkill()
  if(real.value.end||localWindow.value)return
  if(frozen.value)return
  const t=time.value
  if(!props.room&&t.expired)return conclude(t.expired)
  if(trial.value&&mustReturn(real.value.turn,mine.value,t.remaining)){
    clearTrial();resetUI();say('实战剩余不足 10 秒，已退出沙盘')
  }
}
// 保留沙盘入口之前的一手。再将比较同一方上次落子，不能随实战的远端更新而改变。
let prior:Variant|undefined
const feedback=shallowRef<Feedback>()
let cueTimer:number
function silence(){
  clearTimeout(cueTimer)
  feedback.value=undefined
  stopVoice()
}
function sound(line:Variant[],at:number,simulated=false){
  silence()
  const result=announceStep(line,at,props.prefs,simulated?prior:undefined,simulated)
  if(!result?.main||line[at]?.end==='checkmate')return
  feedback.value=result
  cueTimer=window.setTimeout(()=>feedback.value=undefined,1350)
}
watch(()=>props.room,(r,old)=>{
  if(!r||old?.rev===r.rev)return
  if(r.pending||r.phase!=='playing'){menu.value=false;chatting.value=false}
  // 申请、拒绝和继续会改变房间版本，但不会改变棋谱。
  if(old&&old.phase===r.phase&&old.skillPhase===r.skillPhase&&old.skillUntil===r.skillUntil&&JSON.stringify(old.plays)===JSON.stringify(r.plays))return
  const frames=variantReplay(l.setup,l.fen,r.plays??[],null)
  if(r.game.end)Object.assign(frames.at(-1)!,{end:r.game.end,winner:r.game.winner})
  if(r.phase==='ended'||r.phase==='paused'){clearTrial()}
  if(r.skillPhase==='before'&&r.game.turn===mine.value&&trial.value){clearTrial();say('轮到己方选择技能，已返回实战')}
  if(r.skillPhase&&!trial.value){menu.value=false;chatting.value=false}
  if(old?.skillPhase==='after'&&frames.length===history.value.length&&!trial.value&&
    (r.game.end==='checkmate'||r.game.checked&&!old.game.checked))sound(frames,frames.length-1)
  else if(old&&frames.length===history.value.length+1&&!trial.value)sound(frames,frames.length-1)
  else if(!trial.value&&frames.length<history.value.length){
    silence()
    if(props.prefs.sound)playPiece('undo')
  }
  history.value=frames
  if(!trial.value)resetUI()
},{immediate:true})
// 沙盘历史和正式历史分开。联机不把本地生成的随机结果发给房间。
function perform(a:Play,automatic=false){
  const simulated=!automatic&&!!trial.value
  const before=simulated?shown.value:liveBoard.value
  tick()
  if(simulated&&!trial.value||!simulated&&(liveBoard.value!==before||real.value.end||frozen.value||localWindow.value))return
  if(a.op==='walk'&&blockedCannonShot(before,a.from,a.to))return say(before.rules.legacyTiming?'旧局前 5 手不能炮打马':'开局前 5 回合不能炮打马，第 11 手起解除')
  const source=before.pieces.find(p=>p.at===a.from)
  if(a.op==='merge'&&before.pieces.some(p=>(p.at===a.from||p.at===a.to)&&!inHomeHalf(p)))return say('过河棋子不能参与合成')
  if(a.op==='walk'&&source?.muted&&before.pieces.some(p=>p.at===a.to))return say('禁吃中，还剩 '+source.muted+' 回合')
  if(before.pieces.some(p=>p.bomb===1)&&!previewAction(before,a)&&
    previewAction({...before,pieces:before.pieces.map(p=>p.bomb===1?{...p,bomb:2}:p)},a))return say('这一步自爆后会露将，请先解围')
  if(repeatCheck(before,a))return say('长将请变招，本次将军局面已经出现过')
  if(!simulated&&props.room){
    if(allowed.value){resetUI();void props.act?.({type:'variant',play:a})}
    return
  }
  let next=advance(before,a)
  if(!next){say('此操作不可用，请检查限制、落点与将帅安全');return}
  const stage=simulated?trialWindow:localWindow
  const pre=simulated?trialPre:localPre
  pre.value=undefined
  if(automatic&&canCast(next)){
    const choice=chooseCast(next,l.level)
    if(choice)next=afterSkill(next,choice)??next
  }
  if(simulated)trial.value=[...trial.value!,next]
  else{
    history.value=[...history.value,next]
    completeTurn(clock.value,now.value)
  }
  stage.value=automatic?undefined:openWindow(next,'after',now.value,untimed.value)
  if(stage.value){
    if(!simulated)pause(clock.value,now.value)
  }else startTurn(simulated,now.value)
  if(!simulated){
    if(next.end){pause(clock.value,now.value);clearTrial();menu.value=false}
    if(stage.value)menu.value=false
    if(automatic&&trial.value&&localWindow.value){clearTrial();menu.value=false}
    save()
  }
  if(!automatic||!trial.value){
    resetUI()
    const line=simulated?trial.value!:history.value
    sound(line,line.length-1,simulated)
  }
}
function setOp(k:Op){
  const value=op.value===k?'walk':k
  resetUI();op.value=value
}
function select(at:number){
  if(!allowed.value||shown.value.end)return
  clearAdvice();notice.value=''
  const p=shown.value.pieces.find(x=>x.at===at)
  if(choosing.value)return pickSquare(at)
  // 放回原位只是取消选择。对方的暗子只可作为合法吃子目标。
  if(selected.value===at){
    selected.value=null
    if(props.prefs.sound)playPiece('place')
    return
  }
  if(op.value==='walk'&&p?.covered&&selected.value!==null){
    const step={op:'walk' as const,from:selected.value,to:at}
    if(p.side!==shown.value.turn||previewAction(shown.value,step))return perform(step)
  }
  if(p?.side===shown.value.turn&&(!p.covered||op.value==='walk')&&(selected.value===null||op.value!=='merge')){
    if(op.value==='merge'&&!inHomeHalf(p))return say('过河棋子不能参与合成')
    if(p.frozen)return say('此子被定身')
    if(props.prefs.sound)playPiece('lift')
    selected.value=at;return
  }
  if(selected.value===null)return say('请先选择己方棋子')
  if(p&&op.value==='walk'&&shown.value.pieces.find(q=>q.at===selected.value)?.loan)
    return say('借步期间只能走空点，可将军')
  perform({op:op.value,from:selected.value,to:at})
}
function simulate(){
  silence();resetUI()
  if(trial.value){clearTrial();return}
  if(shown.value.end||cursor.value===undefined&&(!presets[l.preset]!.sandbox||mustReturn(real.value.turn,mine.value,time.value.remaining)))return say('当前无法推演')
  prior=history.value[(cursor.value??history.value.length-1)-1]
  trial.value=[trialStart(shown.value)]
  startTurn(true,Date.now())
}
const undoable=computed(()=>trial.value?trial.value.length>1:!real.value.end&&history.value.length>1&&
  (props.room?history.value.length>(real.value.turn===mine.value?2:1):
    l.level===undefined||history.value.slice(0,-1).some(g=>g.turn===mine.value)))
function undo(){
  if(!undoable.value)return
  silence();resetUI()
  if(trial.value){trial.value=trial.value.slice(0,-1);startTurn(true,Date.now())}
  else if(props.room){void props.act?.({type:'ask',kind:'undo'});return}
  else{
    do{
      history.value=history.value.slice(0,-1);takeBack(clock.value,Date.now())
    }while(l.level!==undefined&&real.value.turn!==mine.value&&history.value.length>1)
    startTurn(false,Date.now());save()
  }
  if(props.prefs.sound)playPiece('undo')
}
function swap(){
  if(props.room||trial.value||real.value.end)return
  resetUI();mine.value=opposite(mine.value);clock.value.startBlack=mine.value==='black';save()
}
function restart(){
  silence();resetUI();menu.value=false
  if(trial.value){trial.value=[trial.value[0]!];startTurn(true,Date.now());return}
  if(props.room)return
  cursor.value=undefined
  history.value=[begin(l.setup,l.fen)]
  clock.value={...standardClock(),startBlack:mine.value==='black'};startTurn(false,Date.now());save()
}
function pauseLocal(){
  if(frozen.value)resume(clock.value,Date.now())
  else {pause(clock.value,Date.now());silence()}
  save();resetUI();menu.value=false
}
async function suggest(){
  const stop=advice.value||adviceRequest
  resetUI()
  const g=shown.value
  if(stop||props.room||!allowed.value||g.turn!==mine.value)return
  const task=new AbortController()
  adviceRequest=task
  say('正在计算建议…')
  const step=await searchVariant(g,4,task.signal)
  if(task.signal.aborted||shown.value!==g)return
  adviceRequest=undefined
  if(!step||step.op==='open')return say('没有可用行动')
  advice.value=step
  const label=step.op==='walk'?'建议走法':'合成'
  say(label+(step.from===step.to?'':' · '+step.from+' → '+step.to))
}
function replayStep(delta:number){
  if(cursor.value===undefined)return
  cursor.value+=delta
  if(delta>0)sound(history.value,cursor.value)
  else {silence();if(props.prefs.sound)playPiece('undo')}
}
function leave(){
  if(props.room)void props.act?.({type:'leave'}).then(ok=>{if(ok)emit('back')})
  else back()
}
const visible=ref(!document.hidden)
function visibility(){
  visible.value=!document.hidden;tick();save()
  if(visible.value&&props.room)emit('reconnect')
}
watch(()=>!localWindow.value&&!props.room&&bot.value&&!frozen.value&&visible.value&&!real.value.end?real.value:null,(g,_,clean)=>{
  if(!g)return
  const ctrl=new AbortController(),started=performance.now()
  clean(()=>ctrl.abort())
  void searchVariant(liveBoard.value,l.level!,ctrl.signal,true).then(async next=>{
    if(!next||ctrl.signal.aborted)return
    await waitForMove(g,started,ctrl.signal,time.value.remaining)
    if(!ctrl.signal.aborted&&visible.value&&!frozen.value&&real.value===g&&bot.value){
      const {before,...move}=next
      if(before)localPre.value=before
      perform(move,true)
    }
  })
},{immediate:true})
function deviceBack(e:Event){
  if(e instanceof KeyboardEvent&&e.key!=='Escape')return
  e.preventDefault()
  if(choosing.value){if(canChoose.value)finishSkill();return}
  if(chatting.value)chatting.value=false
  else if(trial.value)simulate()
  else if(cursor.value!==undefined)cursor.value=undefined
  else menu.value=!menu.value
}
const timer=setInterval(tick,200)
watch(()=>props.prefs.music&&!real.value.end&&!frozen.value&&visible.value,v=>setMusic(v),{immediate:true})
onMounted(()=>{tick();save();window.addEventListener('chess-back',deviceBack);window.addEventListener('keydown',deviceBack);document.addEventListener('visibilitychange',visibility)})
onUnmounted(()=>{clearAdvice();clearInterval(timer);clearTimeout(noteTimer);silence();setMusic(false);window.removeEventListener('chess-back',deviceBack);window.removeEventListener('keydown',deviceBack);document.removeEventListener('visibilitychange',visibility)})
</script>
<template>
  <div class="variant" :class="{simulation:trial,withSkills:skillList.length}">
    <div class="boardbox">
      <ChessBoard :view="trial ? 'trial' : cursor!==undefined ? 'review' : 'live'"
        :game="shown" :move-index="stepCount" :marked="marked" :selected="selected" :targets="targets" :flipped="mine==='black'" :playing="!allowed"
        :show-lights="prefs.lights" :perspective="mine" :show-recent="prefs.recent" :advice="advice" @choose="select">
        <span v-if="trial" class="trial-seal">沙盘</span>
      </ChessBoard>
      <div v-if="feedback?.main&&!notice" class="call" role="status">{{words[feedback.main]}}</div>
      <span v-if="notice" class="toast">{{notice}}</span>
    </div>
    <section class="desk">
      <div class="line"><h2>{{trial?'沙盘推演':cursor!==undefined?'本局回放':title}}</h2>
        <button :disabled="choosing" @click="menu=!menu;chatting=false">{{menu?'收起':'菜单'}}</button>
      </div>
      <p class="label"><template v-if="untimed">不限时 · </template>我执{{mine==='black'?'黑':'红'}} · {{room?'房间 '+code+' · 第 '+room.round+' 局':launch.level!==undefined?'变体人机 · '+levels[launch.level]:'本机双人'}} · 第 {{stepCount}} 手</p>
      <div v-if="cursor===undefined&&!untimed" class="line time">
        <strong class="red">红 {{formatTime(time.red)}}</strong><span>{{(room?.skillPhase||localWindow)?'停表':frozen?'暂停':formatTime(time.step)}}</span><strong>黑 {{formatTime(time.black)}}</strong>
      </div>
      <template v-if="menu">
        <p>{{summary(launch.setup)}}</p>
        <div class="buttons">
          <template v-if="!room">
            <button v-if="!real.end&&!trial" @click="pauseLocal">{{frozen?'继续':'暂停'}}</button>
            <button v-if="!real.end&&!trial" @click="conclude('resign')">认输</button>
            <button v-if="!real.end&&!trial" @click="conclude('agreement')">和棋</button>
            <button @click="restart">{{trial?'重置':'重来'}}</button>
            <button @click="back()">{{real.end?'返回首页':'保存并退出'}}</button>
            <button class="red" @click="back(true)">强制退出</button>
          </template>
          <template v-else>
            <button v-if="!real.end&&!frozen" :disabled="locked||!!room.pending" @click="act?.({type:'ask',kind:'pause'})">请求暂停</button>
            <button v-if="!real.end" :disabled="locked" @click="act?.({type:'resign'})">认输</button>
            <button @click="back()">返回首页</button>
          </template>
        </div>
        <p v-if="room&&!real.end">返回首页会保留席位，计时规则不变。</p>
        <p v-else-if="!real.end">强制退出会放弃本局。打开菜单不会暂停对局。</p>
      </template>
      <template v-else>
        <div v-if="choosing" class="skills">
          <div class="line">
            <strong :class="caster">{{labels[caster]}}{{beforePhase?'走前':'走后'}}技能<template v-if="until!==undefined"> · {{remaining}} 秒</template></strong>
            <button v-if="canChoose" class="primary" @click="finishSkill()">跳过</button>
          </div>
          <div v-if="until!==undefined" class="countdown" aria-hidden="true"><i :style="{transform:'scaleX('+remainingMs/skillWindow+')'}"></i></div>
          <p>{{prompt}}</p>
          <div v-if="canChoose" class="options" :style="{'--columns':availableList.length===9?3:Math.min(availableList.length,4)}">
            <button v-for="[k,n] of availableList" :key="k" :class="{long:k==='cupid'}" :disabled="!choices.some(a=>a.op===k)" :aria-pressed="picked===k" @click="chooseSkill(k)">{{n}}</button>
          </div>
          <div v-if="picked==='revive'&&canChoose" class="buttons">
            <button v-for="a of skillTargets" :key="a.id" @click="finishSkill(a)">{{shown.grave.find(q=>q.id===a.id)?.name}} → {{a.to}}</button>
          </div>
        </div>
        <div v-else class="readout" aria-live="polite">
          <b v-if="!shown.end" :class="shown.turn">{{labels[shown.turn]}}行棋</b>
          <span>{{help}}</span>
        </div>
        <p v-if="danger" class="red" role="alert">{{danger}}</p>
        <p v-if="shown.quiet>=140&&!shown.end" class="red">连续 {{Math.floor(shown.quiet/2)}} 回合未吃子，满 90 回合判和</p>
        <p v-if="shown.rules.goal!=='normal'">{{goals[shown.rules.goal]}}　红 {{progress(shown,'red')}}　黑 {{progress(shown,'black')}}</p>
        <template v-if="!choosing">
        <div v-if="canMerge&&(trial||(!real.end&&!frozen))" class="buttons">
          <button v-if="canMerge" :disabled="!allowed||stats.merges>=3||!!shown.end" :aria-pressed="op==='merge'" @click="setOp('merge')">合成 {{stats.merges}}/3</button>
        </div>
        <div class="buttons" v-if="trial">
          <button @click="simulate">{{cursor===undefined?'返回实战':'返回回放'}}</button><button :disabled="!undoable" @click="undo">悔棋</button><button @click="restart">重置</button>
        </div>
        <div v-else-if="cursor!==undefined" class="buttons">
          <button :disabled="!cursor" @click="replayStep(-1)">上一步</button><button :disabled="cursor===history.length-1" @click="replayStep(1)">下一步</button>
          <button :disabled="!!shown.end" @click="simulate">沙盘</button><button @click="silence();cursor=undefined">退出回放</button>
        </div>
        <div v-else-if="real.end" class="buttons">
          <button @click="silence();cursor=0">本局回放</button>
          <button v-if="room" v-show="!room.managed" :disabled="locked" @click="act?.({type:'rematch'})">{{room.ready.includes(room.side)?'取消准备':'换边再来'}}</button>
          <button v-else @click="restart">再来一局</button><button :disabled="locked" @click="leave">{{room?'离开房间':'返回首页'}}</button>
        </div>
        <button class="primary" v-else-if="frozen" :disabled="locked" @click="room?act?.({type:'resume'}):pauseLocal()">继续对局</button>
        <div v-else class="buttons">
          <button :disabled="!presets[launch.preset]!.sandbox" @click="simulate">沙盘</button>
          <button :disabled="locked||!undoable||!!room?.pending" @click="undo">{{room?'请求悔棋':'悔棋'}}</button>
          <template v-if="!room">
            <button :disabled="shown.turn!==mine" @click="suggest">支招</button><button @click="swap">翻转</button><button @click="restart">重来</button>
          </template>
          <template v-else>
            <button @click="chatting=!chatting">对话</button><button :disabled="locked||!!room.pending" @click="act?.({type:'ask',kind:'draw'})">求和</button>
          </template>
        </div>
        <RoomChat v-if="room&&chatting&&act" :messages="room.messages" :act="act" :locked="locked" @close="chatting=false"/>
        <p v-else-if="room?.messages.length" class="message">{{labels[room.messages.at(-1)!.side]}} · {{room.messages.at(-1)!.text}}</p>
        </template>
      </template>
      <div v-if="room?.pending" class="buttons">
        <span>{{labels[room.pending.side]}}请求{{requests[room.pending.kind]}}</span>
        <template v-if="room.pending.side!==mine">
          <button :disabled="locked" @click="act?.({type:'answer',agree:false})">拒绝</button><button :disabled="locked" @click="act?.({type:'answer',agree:true})">同意</button>
        </template>
      </div>
      <p v-if="room">{{connected?(room.opponent==='offline'?'好友离线':'好友在线'):'连接中断'}} · {{presets[launch.preset]!.name}}{{room.note?' · '+room.note:''}}</p>
      <button v-if="room&&!connected" :disabled="busy" @click="emit('reconnect')">重新连接</button>
      <p v-if="error" class="red">{{error}}</p>
    </section>
  </div>
</template>
<style scoped>
.skills{margin:10px 0;padding:10px;background:#e9eee4;border:1px solid #90a99c;border-radius:10px}
.skills strong{font-size:18px}
.skills p{font-size:14px;margin:6px 0 9px}
.options{display:grid;grid-template-columns:repeat(var(--columns),minmax(0,1fr));gap:5px}
.skills button{font-size:14px;min-height:36px;padding:6px 3px}
.skills .primary{padding-inline:16px}
.options .long{font-size:clamp(11px,3.2vw,14px);padding-inline:1px}
.countdown{height:3px;margin-top:7px;background:#bad1c4;border-radius:3px;overflow:hidden}
.countdown i{display:block;height:100%;background:var(--ink);transform-origin:left;transition:transform .2s linear}
.skills .buttons{max-height:88px;overflow:auto}

.message{overflow-wrap:anywhere}
.variant{display:grid;width:min(96vw,1130px);grid-template-columns:minmax(0,1.35fr) minmax(330px,1fr);gap:5%;align-items:center}
.boardbox{position:relative;width:min(100%,calc(var(--room)*.85));justify-self:center}
.simulation .boardbox{outline:4px solid #328abf;border-radius:14px}
.desk{min-width:0;padding:clamp(20px,2.5vw,34px);border:1px solid #af955b99;background:#fffaf0ed;box-shadow:0 15px 40px #164e4729;border-radius:18px}
.line,.buttons{display:flex;gap:8px;align-items:center;justify-content:space-between}
h2{font:bold 30px var(--brush);letter-spacing:.1em}
p,.label{font-size:14px;color:#54675d;margin:9px 0;overflow-wrap:anywhere}
.time{background:#90652710;padding:10px;border-radius:8px;font-variant-numeric:tabular-nums}
.red{color:var(--verm)}
.readout{padding:16px 0;border-bottom:1px solid #d9c8a7;margin-bottom:14px;display:grid;gap:5px}
.readout b{font-size:21px}
.buttons{flex-wrap:wrap;margin-top:10px}
button{padding:11px 8px;font-size:15px;min-height:42px}
.buttons button {flex:1;white-space:nowrap}
[aria-pressed=true]{color:#fff;background:var(--ink)}
@media(max-width:760px),(orientation:portrait){
.variant{grid-template-columns:1fr;width:min(100%,560px);gap:14px}
.desk{padding:14px}.boardbox{width:min(100%,max(290px,calc((var(--room) - 298px)*.88)))}
button{padding:7px 5px;font-size:14px;min-height:37px}
h2{font-size:24px}.readout{padding:9px 0;display:flex;align-items:center;gap:10px;font-size:14px;margin:0}
.readout b{font-size:17px;flex:none}.label{margin:4px 0}.time{padding:6px}.buttons{gap:5px}
}
/* 矮屏横放时操作区紧邻棋盘。窄屏保持整行触点，避免用整体缩放挤压按钮。 */
@media(orientation:landscape) and (min-width:560px) and (max-height:540px){
  .variant{width:100%;max-width:960px;grid-template-columns:minmax(0,1.12fr) minmax(268px,1fr);gap:12px}
  .boardbox{width:min(100%,calc(var(--room)*.88))}
  .desk{padding:12px}
  h2{font-size:23px}
  .readout{display:flex;align-items:center;gap:8px;font-size:14px;padding:9px 0;margin:0}
  .readout b{font-size:16px;flex:none}
  .time{padding:6px}.label{margin:4px 0}.buttons{gap:6px}
  button{min-height:38px;padding:6px 4px;font-size:14px}
}
@media(max-height:365px) and (orientation:landscape),(max-height:645px) and (orientation:portrait){
  .desk{padding:8px 10px;border-radius:12px}
  .label{margin:3px 0;font-size:13px}
  .readout,.time{padding:4px;font-size:13px}
  .readout b{font-size:15px}
  .buttons{gap:4px;margin-top:6px}
  button{min-height:36px;font-size:13px;padding:5px 3px}
  h2{font-size:20px}
}
@media(orientation:portrait) and (max-height:740px){
  .variant{gap:8px}
  .boardbox{width:min(100%,max(270px,calc((var(--room) - 266px)*.88)))}
}
@media(orientation:portrait) and (max-height:645px){
  .boardbox{width:min(100%,max(266px,calc((var(--room) - 228px)*.88)))}
}
/* 施法时不改变棋盘的触点位置，避免落子后正在点选的棋子随面板上移。 */
@media(orientation:portrait){
  .withSkills{min-height:min(var(--room),995px);align-content:start}
  .withSkills .boardbox{width:min(100%,max(264px,calc((var(--room) - 354px)*.88)))}
  .skills{margin:6px 0 0;padding:8px}
  .skills p{margin:5px 0}
}
@media(orientation:portrait) and (max-height:740px){
  .withSkills .boardbox{width:min(100%,max(264px,calc((var(--room) - 315px)*.88)))}
  .withSkills .desk{padding:8px 10px}
  .skills{padding:6px}
  .skills p{font-size:13px}
}
</style>
