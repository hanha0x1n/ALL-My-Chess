// 每次请求接收当前局面的独立副本。换边、落子、退出或取消时页面直接结束此线程。
import { suggest } from './advice'
import type { Game } from './game'

self.onmessage = (event: MessageEvent<Game>) => {
  self.postMessage(suggest(event.data))
}
