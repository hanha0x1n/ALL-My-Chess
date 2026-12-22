// 限步搜索放在后台线程，换关、悔棋或退出时页面可直接结束本次搜索。
import {plan} from './endgameSolver'
self.onmessage=({data:{game,left,chain}})=>self.postMessage(plan(game,left,chain))
