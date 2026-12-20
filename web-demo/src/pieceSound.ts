// 用浏览器音频接口合成并缓存拿子、落子和悔棋音效。落子声由全模式共用的播报入口调度。
// 当前使用合成音，真实录音与手机延迟优化仍待处理。
// 拿起时听到短促的轻响，放下时多一层棋盘共鸣。只在首次点子时创建音频上下文。
import {travelMs} from './moveTiming.ts'
import type {Step} from './rules/movement.ts'
export function playLanding(step?:Step){
  playPiece('place', Math.max(0,travelMs(step)-25)/1000)
}
type Action = 'lift' | 'place' | 'undo'
let context: AudioContext | undefined
const sounds = new Map<Action, AudioBuffer>()
// 落子声随动画延后。快速悔棋时，撤掉还没开始的落子声。
const pendingPlaces = new Map<AudioBufferSourceNode, number>()

// 混合短促的敲击声和逐渐衰减的共鸣，得到一段可重复播放的声音数据。
function wood(context: AudioContext, action: 'lift' | 'place') {
  const lift = action === 'lift'
  const buffer = context.createBuffer(1, Math.round(context.sampleRate * (lift ? .088 : .18)), context.sampleRate)
  const data = buffer.getChannelData(0)
  const modes = lift
    ? [[1070, .17, .012], [1840, .11, .009], [2640, .075, .006]] as const
    : [[345, .21, .029], [690, .28, .022], [1255, .22, .015], [1970, .14, .011]] as const
  for (let i = 0; i < data.length; i++) {
    const t = i / context.sampleRate
    let sample = (Math.random() - .5) * .38 * Math.exp(-t / .003)
    for (const [hz, gain, decay] of modes) {
      sample += gain * Math.sin(2 * Math.PI * hz * t) * Math.exp(-t / decay)
    }
    data[i] = sample * Math.min(1, t / .0006)
  }
  return buffer
}

// 悔棋用一声由低到高的短促回弹，起音和尾部做淡入淡出，区别于木质落子声。
function undoCue(context: AudioContext) {
  const rate = context.sampleRate
  const buffer = context.createBuffer(1, Math.round(rate * .14), rate)
  const samples = buffer.getChannelData(0)
  let phase = 0
  for (let i = 0; i < samples.length; i++) {
    const t = i / rate
    const hz = 390 + 275 * (1 - Math.exp(-t / .032))
    phase += 2 * Math.PI * hz / rate
    const envelope = Math.min(1, t / .003, (samples.length - 1 - i) / (.012 * rate))
    samples[i] = envelope * (.28 * Math.exp(-t / .043) * Math.sin(phase)
      + .14 * Math.exp(-t / .013) * Math.sin(phase * 2.65))
  }
  return buffer
}

// 切换局面或撤回时只取消尚未起音的落子声，已播放的声音自然结束。
export function cancelPendingPlaces() {
  if (!context) return
  for (const [node, start] of pendingPlaces) {
    if (start > context.currentTime) node.stop()
  }
  pendingPlaces.clear()
}

// 复用音频数据，每次新建播放节点。delay 的单位是秒。
export function playPiece(action: Action, delay = 0) {
  try {
    context ??= new AudioContext({ latencyHint: 'interactive' })
    if (context.state !== 'running') void context.resume().catch(() => {})
    if (action === 'undo') cancelPendingPlaces()
    let buffer = sounds.get(action)
    if (!buffer) {
      buffer = action === 'undo' ? undoCue(context) : wood(context, action)
      sounds.set(action, buffer)
    }
    const source = context.createBufferSource()
    source.buffer = buffer
    source.connect(context.destination)
    const start = context.currentTime + delay
    source.start(start)
    if (action === 'place' && delay > 0) {
      pendingPlaces.set(source, start)
      source.onended = () => pendingPlaces.delete(source)
    }
  } catch {
    // 某些 WebView 会限制音频。静音时仍允许正常走棋。
  }
}
