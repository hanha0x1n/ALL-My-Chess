// 沿用 v0.9 实验，在独立线程中运行浏览器版皮卡鱼，转发指令和日志。
// 初始化时加载 WebAssembly 模块和评估所需的 NNUE 权重。
// 在后台加载同源的引擎、权重。在 Worker 内传输 UCI 行，页面不接触 Wasm 内存。
const report = error => postMessage({ error: String(error) })
const line = text => postMessage({ line: String(text) })
async function init() {
  importScripts('/engine/pikafish.js')
  const [engine, response] = await Promise.all([
    Pikafish({
      mainScriptUrlOrBlob: new URL('pikafish.js', self.location.href).href,
      locateFile: name => new URL(name, self.location.href).href,
      print: line, printErr: line, onAbort: report,
    }),
    fetch('/engine/pikafish.nnue')
  ])
  if (!response.ok) throw Error('权重读取失败 ' + response.status)
  const weights = await response.arrayBuffer()
  if (weights.byteLength !== 50706378) throw Error('权重文件长度异常')
  engine.FS.writeFile('/pikafish.nnue', new Uint8Array(weights))
  const command = engine.cwrap('pikafish_command', null, ['string'])
  engine.cwrap('pikafish_initialize', null, [])()
  self.onmessage = event => {
    try { command(event.data) } catch (error) { report(error) }
  }
  postMessage({ initialized: true })
}
init().catch(report)
