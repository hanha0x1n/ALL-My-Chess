// 对局播报与背景乐使用独立的离线音轨。播放失败时保留文字反馈，不让媒体影响棋局。
import { words, type Cue } from './tactics.ts'

let speech: HTMLAudioElement | undefined
let music: HTMLAudioElement | undefined
let serial=0
export function stopVoice() {
  serial++
  if (speech) {
    speech.onended=speech.onerror=null
    speech.pause()
  }
}
export function speak(cues:Cue[]) {
  stopVoice()
  const stamp=serial
  const queue=cues.slice()
  function playNext() {
    if (stamp!==serial) return
    const id=queue.shift()
    if (!id) return
    try {
      const audio=speech ??= new Audio()
      let done=false
      const advance=()=>{
        if (done || stamp!==serial) return
        done=true
        playNext()
      }
      audio.onended=audio.onerror=advance
      audio.src='/voice/'+id+'.wav'
      audio.title=words[id]
      void audio.play().catch(advance)
    } catch { playNext() }
  }
  playNext()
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
