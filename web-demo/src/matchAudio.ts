// 对局播报与背景乐使用独立的离线音轨。播放失败时保留文字反馈，不让媒体影响棋局。
import type { Game } from './game.ts'
import type { Settings } from './localMatch.ts'
import { playLanding } from './pieceSound.ts'
import { analyse, isMate, voiceCue, words, type Cue, type Finish } from './tactics.ts'

let speech: HTMLAudioElement | undefined
let music: HTMLAudioElement | undefined
// 每手选一条播报，特殊杀法分两段。把播放状态绑定到落子后的局面，沙盘或回放的声音不能拖住实战 AI。
let currentVoice: { position:Game; finished:Promise<void>; stop:()=>void } | undefined

export function voiceFor(position:Game) {
  return currentVoice?.position===position ? currentVoice.finished : undefined
}

// 特殊杀法先报名称，在动画切换时补「绝杀」。跳过、退回或新落子均取消后半句。
let pending:{position:Game;name:Finish}|undefined
export function stopVoice() {
  pending=undefined
  currentVoice?.stop()
}
export function playMateSuffix(name:Finish){
  if(pending?.name===name)speak(pending.position,'mate')
}
export function cancelMateSuffix(){
  pending=undefined
}

function speak(position:Game, cue?:Cue) {
  stopVoice()
  if (!cue) return
  try {
    const audio=speech ??= new Audio()
    let release!:()=>void
    const finished=new Promise<void>(resolve=>{release=resolve})
    // 旧 play() 可能在切换音轨后才拒绝，不能提前结束新语音。
    function finish(){
      if(currentVoice?.stop!==finish)return
      currentVoice=undefined
      clearInterval(watchdog)
      audio.onended=audio.onerror=null
      audio.pause()
      release()
    }
    // 正常播放只等 ended。媒体加载或解码卡死时才放行，慢速但仍在前进的语音不截断。
    let lastTime=0
    const watchdog=setInterval(()=>{
      if(audio.currentTime>lastTime)lastTime=audio.currentTime
      else finish()
    },4000)
    currentVoice={position,finished,stop:finish}
    audio.onended=audio.onerror=finish
    audio.src='/voice/'+cue+'.wav'
    audio.title=words[cue]
    void audio.play().catch(finish)
  } catch { stopVoice() }
}

// 所有模式只在确认落子、回放前进或沙盘落子时调用。棋子音效和战术语音的开关相互独立。
// prior 是进入沙盘或预设棋谱起点前的一帧，固定在入口，避免实战继续时影响“再将”。
export function announceStep(history:readonly Game[], at:number, prefs:Pick<Settings,'sound'|'voice'>, prior?:Game, simulated=false) {
  const before=history[at-1], after=history[at]
  if (!before || !after?.last) return
  if (prefs.sound) playLanding(after.last)
  const ply=history[0]?.last ? 0 : at
  // 认输、协议和棋和超时会锁住最后一帧，但都发生在走棋之后。只在分析副本中还原落子时刻。
  const position=after.end && ['resign','agreement','step-time','game-time'].includes(after.end)
    ? {...after,end:undefined,winner:undefined} : after
  const result=analyse(before,position,ply,history[at-2]??prior)
  // 沙盘绝杀只报通用词，其余着法和正式对局仍遵循原有开关及优先级。
  const cue=simulated&&isMate(position)
    ? (prefs.voice?'mate':undefined)
    : voiceCue(result,prefs.voice)
  const name=result.mates[0]
  if(!simulated&&name&&cue===name){
    speak(after,name)
    pending={position:after,name}
  }else speak(after,cue)
  return result
}

// 音乐默认关闭。处于后台、暂停或者结束时不继续消耗电量。
export function setMusic(on:boolean) {
  if (!on) { music?.pause(); return }
  try {
    const loop=music ??= new Audio('/river.mp3')
    loop.loop=true
    loop.volume=.22
    if (loop.paused) void loop.play().catch(()=>{})
  } catch { /* WebView 不允许播放时仍可走棋。 */ }
}
