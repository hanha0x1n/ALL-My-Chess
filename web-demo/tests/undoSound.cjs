// 在真实的 Web Audio 播放节点上观察音效，不替换实际声音。检查悔棋、终局和回放的播放时机。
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
          window.lastStart = {context:this.context,when}
        }
        proto.stop = function () {
          stop.call(this)
          window.events.push('stop')
        }
      })
      await page.addInitScript(()=>sessionStorage.setItem('guest','yes'))
      await page.goto('http://127.0.0.1:'+server.httpServer.address().port)
      await page.getByRole('button',{name:'设置',exact:true}).click();await page.getByRole('button',{name:'本机双人'}).click();await page.getByRole('button',{name:'开始对局'}).click()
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
      // 25 到 88 的落子声要等 340 毫秒。以音频时钟为准，避免在尚未起音时撤销。
      await page.waitForFunction(()=>window.lastStart.context.currentTime>=window.lastStart.when)
      await events()
      await hit(undo); await hit(undo)
      assert.deepEqual(await events(),[140,140])
      for (const n of [64,67,27,36,67,31,35,44,70,52,29,38,52,49]) await at(n)
      await hit(page.locator('.finale'))
      await hit(page.getByRole('button',{name:'返回棋盘'}))
      await events()
      await disabled()
      // 进入回放、首尾越界和进出沙盘均不产生音效。
      const button = name => page.getByRole('button',{name,exact:true})
      await page.waitForTimeout(260)
      await hit(button('本局回放'))
      await button('上一步').evaluate(el=>el.click())
      assert.deepEqual(await events(),[])
      await hit(button('下一步'))
      await page.waitForTimeout(240)
      assert.deepEqual(await events(),[180])
      assert(await page.evaluate(()=>lastSound.getChannelData(0).some(x=>Math.abs(x)>.05)))
      await hit(button('沙盘'))
      await hit(button('返回回放'))
      assert.deepEqual(await events(),[])
      await hit(button('上一步'))
      assert.deepEqual(await events(),[140])
      // 在落子动画结束前立刻返回，过时的声音应当取消。
      async function quickChange(label) {
        await page.evaluate(async name=>{
          const click = text=>Array.from(document.querySelectorAll('.review button'))
            .find(b=>b.textContent===text).click()
          click('下一步')
          await Promise.resolve()
          click(name)
        },label)
      }
      await quickChange('上一步')
      assert.deepEqual(await events(),[180,'stop',140])
      await quickChange('沙盘')
      assert.deepEqual(await events(),[180,'stop'])
      await hit(button('返回回放'))
      await quickChange('退出回放')
      assert.deepEqual(await events(),[180,'stop'])
      // 关闭动画后连走到将死，最后一手也只响一次。
      await page.emulateMedia({reducedMotion:'reduce'})
      await hit(button('本局回放'))
      for(let i=0;i<7;i++) await hit(button('下一步'))
      assert(await button('下一步').isDisabled())
      await button('下一步').evaluate(el=>el.click())
      await hit(button('退出回放'))
      assert.deepEqual(await events(),Array(7).fill(180))
      console.log(touch?'touch':'mouse','undo OK, 140 ms, peak',peak.toFixed(3),'replay forward/back, bounds, fast changes and reduced motion OK')
      await page.close()
    }
  } finally {
    await browser?.close()
    await server.close()
  }
}
run().catch(error=>{console.error(error);process.exitCode=1})
