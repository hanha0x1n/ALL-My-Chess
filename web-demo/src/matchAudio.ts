// 对局播报与背景乐使用独立的离线音轨。播放失败时保留文字反馈，不让媒体影响棋局。
import { words, type Cue } from './tactics.ts'

let speech: HTMLAudioElement | undefined
let music: HTMLAudioElement | undefined
// 每步至多使用一个文件。两种马将军的停顿已包含在对应的音频里。
export function stopVoice() {
  speech?.pause()
}
export function speak(cue?:Cue) {
  stopVoice()
  if (!cue) return
  try {
    const audio=speech ??= new Audio()
    audio.src='/voice/'+cue+'.wav'
    audio.title=words[cue]
    void audio.play().catch(()=>{})
  } catch { /* 媒体不可用时保留文字 */ }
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
