// 用浏览器音频接口合成并缓存拿子和落子两种声音。App.vue 负责决定播放时机。
// 当前使用合成音，真实录音与手机延迟优化仍待处理。
// 拿起时听到短促的轻响，放下时多一层棋盘共鸣。只在首次点子时创建音频上下文。
type Action = 'lift' | 'place'
let context: AudioContext | undefined
const sounds = new Map<Action, AudioBuffer>()

// 混合短促的敲击声和逐渐衰减的共鸣，得到一段可重复播放的声音数据。
function wood(context: AudioContext, action: Action) {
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

// 复用音频数据，每次新建播放节点。delay 的单位是秒。
export function playPiece(action: Action, delay = 0) {
  try {
    context ??= new AudioContext({ latencyHint: 'interactive' })
    if (context.state !== 'running') void context.resume().catch(() => {})
    let buffer = sounds.get(action)
    if (!buffer) {
      buffer = wood(context, action)
      sounds.set(action, buffer)
    }
    const source = context.createBufferSource()
    source.buffer = buffer
    source.connect(context.destination)
    source.start(context.currentTime + delay)
  } catch {
    // 某些 WebView 会限制音频。静音时仍允许正常走棋。
  }
}
