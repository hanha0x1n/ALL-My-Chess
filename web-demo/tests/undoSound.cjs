// 在真实的 Web Audio 播放节点上观察音效，不替换实际声音。检查空悔、快悔和终局。
const assert = require('node:assert/strict')
const path = require('node:path')
const fs = require('node:fs')
const { chromium } = require('playwright')

async function run() {
  const { preview } = await import('vite')
  const server = await preview({build:{outDir:path.resolve(process.argv[2] || 'dist')},
    preview:{host:'127.0.0.1',port:0,open:false}})
  let browser
  try {
    browser = await chromium.launch({channel:'msedge',headless:true})
    for (const touch of [false,true]) {
      const page = await browser.newPage({hasTouch:touch, isMobile:touch,
        viewport:touch ? {width:390,height:844} : {width:1366,height:768}})
      page.setDefaultTimeout(6000)
      await page.addInitScript(() => {
        const proto = AudioBufferSourceNode.prototype
        const { start, stop } = proto
        window.events = []
        proto.start = function (when) {
          start.call(this,when)
          window.events.push(Math.round(this.buffer.duration * 1000))
          window.lastSound = this.buffer
        }
        proto.stop = function () {
          stop.call(this)
          window.events.push('stop')
        }
      })
      await page.goto('http://127.0.0.1:'+server.httpServer.address().port)
      const hit = locator => touch ? locator.tap() : locator.click()
      const at = n => hit(page.locator('[data-at="'+n+'"]'))
      const undo = page.getByRole('button',{name:'悔棋'})
      const events = () => page.evaluate(() => window.events.splice(0))
      const disabled = async () => {
        assert(await undo.isDisabled())
        await undo.evaluate(el=>el.click())
        assert.deepEqual(await events(),[])
      }
      await disabled()
      await at(64)
      // 同一任务中落子并立即撤回，检查 190 ms 后的落子声是否被取消。
      await page.evaluate(async () => {
        document.querySelector('[data-at="67"]').click()
        await Promise.resolve()
        document.querySelector('.actions button:nth-child(2)').click()
      })
      assert.deepEqual(await events(),[88,180,'stop',140])
      assert.equal(await page.locator('.status b').innerText(),'0')
      const sample = await page.evaluate(()=>({rate:lastSound.sampleRate, data:Array.from(lastSound.getChannelData(0))}))
      const peak = Math.max(...sample.data.map(Math.abs))
      assert(peak>.05 && peak<1)
      assert.equal(sample.data.at(-1),0)
      if (process.argv[3] && !touch) fs.writeFileSync(process.argv[3], JSON.stringify(sample))
      await disabled()
      await at(64); await at(67); await at(25); await at(88)
      await page.waitForTimeout(280)
      await events()
      await hit(undo); await hit(undo)
      assert.deepEqual(await events(),[140,140])
      for (const n of [64,67,27,36,67,31,35,44,70,52,29,38,52,49]) await at(n)
      await hit(page.locator('.finale'))
      await hit(page.getByRole('button',{name:'返回棋盘'}))
      await events()
      await disabled()
      console.log(touch?'touch':'mouse','undo OK, 140 ms, peak',peak.toFixed(3))
      await page.close()
    }
  } finally {
    await browser?.close()
    await server.close()
  }
}
run().catch(error=>{console.error(error);process.exitCode=1})
