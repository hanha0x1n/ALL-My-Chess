// 普通与变体 AI 都可边听边算。落子前同时等最短反应时间和本手实际播报结束。
// 临近超时只缩短人为延时，正式棋钟照常走。悔棋、重开等操作由调用方取消旧任务。
import type {Game} from './game.ts'
import {voiceFor} from './matchAudio.ts'

export function waitForMove(position:Game, started:number, signal:AbortSignal, remaining:number){
  const ms=Math.min(1100-(performance.now()-started),remaining-600)
  const voice=voiceFor(position)
  if (signal.aborted || (ms<=0 && !voice)) return Promise.resolve()
  return new Promise<void>(resolve=>{
    let spoken=!voice, paced=ms<=0
    const timer=paced ? undefined : setTimeout(()=>{ paced=true; if(spoken) done() },ms)
    voice?.then(()=>{ spoken=true; if(paced) done() })
    function done(){
      clearTimeout(timer)
      signal.removeEventListener('abort',done)
      resolve()
    }
    signal.addEventListener('abort',done,{once:true})
  })
}
