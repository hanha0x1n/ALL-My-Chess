// 每次请求只计算一个公开局面，暂停、换边或离局由页面终止此线程。
import { chooseVariant } from './variantAI'
self.onmessage=({data})=>self.postMessage(chooseVariant(data.game,data.level))
