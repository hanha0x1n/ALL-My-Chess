// 普通对局与闯关共用棋盘中央的短提示。语音和文字使用同一次判定，绝杀留给终局动画。
import { onScopeDispose, shallowRef } from 'vue'
import { announceStep } from './matchAudio'
import { isMate, words } from './tactics'

export function useMoveNotice(){
  const notice=shallowRef<{id:number;text:string}>()
  let serial=0
  let timer:number|undefined
  function hideNotice(){
    window.clearTimeout(timer)
    notice.value=undefined
  }
  function announceMove(...args:Parameters<typeof announceStep>){
    hideNotice()
    const result=announceStep(...args)
    const [history,at]=args
    if(!result?.main||isMate(history[at]))return
    notice.value={id:++serial,text:words[result.main]}
    timer=window.setTimeout(hideNotice,1350)
  }
  onScopeDispose(hideNotice)
  return {notice,hideNotice,announceMove}
}
