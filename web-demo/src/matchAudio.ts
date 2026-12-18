// 对局播报与背景乐使用独立的离线音轨。播放失败时保留文字反馈，不让媒体影响棋局。
import type { Game } from './game.ts'
import type { Settings } from './localMatch.ts'
import { playLanding } from './pieceSound.ts'
import { analyse, voiceCue, words, type Cue } from './tactics.ts'

let speech: HTMLAudioElement | undefined
let music: HTMLAudioElement | undefined
// 每步至多使用一个文件。两种马将军的停顿已包含在对应的音频里。
export function stopVoice() {
  speech?.pause()
}
function speak(cue?:Cue) {
  stopVoice()
  if (!cue) return
  try {
    const audio=speech ??= new Audio()
    audio.src='/voice/'+cue+'.wav'
    audio.title=words[cue]
    void audio.play().catch(()=>{})
  } catch { /* 媒体不可用时保留文字 */ }
}

// 所有模式只在确认落子、回放前进或沙盘落子时调用。棋子音效和战术语音的开关相互独立。
// prior 是进入沙盘或预设棋谱起点前的一帧，固定在入口，避免实战继续时影响“再将”。
export function announceStep(history:readonly Game[], at:number, prefs:Pick<Settings,'sound'|'voice'>, prior?:Game) {
  const before=history[at-1], after=history[at]
  if (!before || !after?.last) return
  if (prefs.sound) playLanding(after.last)
  const ply=history[0]?.last ? 0 : at
  // 认输、协议和棋和超时会锁住最后一帧，但都发生在走棋之后。只在分析副本中还原落子时刻。
  const position=after.end && ['resign','agreement','step-time','game-time'].includes(after.end)
    ? {...after,end:undefined,winner:undefined} : after
  const result=analyse(before,position,ply,history[at-2]??prior)
  speak(voiceCue(result,prefs.voice))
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
