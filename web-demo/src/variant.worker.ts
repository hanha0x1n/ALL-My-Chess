// 每次请求只计算一个公开局面，暂停、换边或离局由页面终止此线程。
import { analyseVariant } from './variantAI'
self.onmessage=({data})=>{
  const result=analyseVariant(data.game,data.level,{plan:data.plan,report:action=>self.postMessage({action})})
  self.postMessage({...result,done:true})
}
