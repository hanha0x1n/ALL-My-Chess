// 快速应手也给玩家留出看清落子的时间。把已用的搜索时间算在内，临近超时不强等。
export function waitForMove(started:number, signal:AbortSignal, remaining:number){
  const ms=Math.min(1100-(performance.now()-started),remaining-600)
  if (signal.aborted || ms<=0) return Promise.resolve()
  return new Promise<void>(resolve=>{
    const timer=setTimeout(done,ms)
    function done(){ clearTimeout(timer);signal.removeEventListener('abort',done);resolve() }
    signal.addEventListener('abort',done,{once:true})
  })
}
