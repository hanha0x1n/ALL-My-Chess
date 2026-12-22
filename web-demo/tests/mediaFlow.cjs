// 分别阻断首选图、全部外部图和音频。真实点击走到将死，检查结算和回放。
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const path = require('node:path')
const fs = require('node:fs')

async function run() {
  const { preview } = await import('vite')
  const dir = path.resolve(process.argv[2] || 'dist')
  const out = process.argv[3]
  const server = await preview({build:{outDir:dir},preview:{host:'127.0.0.1',port:0,open:false}})
  let browser
  try {
    browser = await chromium.launch({channel:'msedge',headless:true})
    for (const density of [1,2,0]) {
      const page = await browser.newPage({deviceScaleFactor:density || 1,viewport:{width:390,height:844}})
      const errors = []
      page.on('pageerror', e => errors.push(e.message))
      const block = density === 1 ? 'pieces-small.png' : 'pieces.png'
      const blocked = new Set()
      await page.route('**/*', route => {
        const file = path.basename(new URL(route.request().url()).pathname)
        if (density ? file === block : /[.](png|jpg|svg)$/.test(file)) {
          blocked.add(file)
          return route.abort()
        }
        return route.continue()
      })
      await page.addInitScript(() => { window.AudioContext = undefined })
      await page.addInitScript(()=>sessionStorage.setItem('guest','yes'))
      await page.goto('http://127.0.0.1:' + server.httpServer.address().port)
      const click = name => page.getByRole('button',{name,exact:true}).click()
      await click('设置');await click('本机双人');await click('开始对局')
      await page.locator('.token').first().waitFor()
      if (density) {
        const alternate = density === 1 ? 'pieces.png' : 'pieces-small.png'
        await page.waitForFunction(file=>[...document.querySelectorAll('.disc')].every(
          el=>getComputedStyle(el).backgroundImage.includes(file)),alternate)
        assert(blocked.has(block))
        assert.equal(await page.locator('.disc').count(),32)
      } else {
        await page.waitForLoadState('networkidle')
        for (const name of ['pieces.png','pieces-small.png','mountains.jpg']) assert(blocked.has(name))
        assert.equal(await page.locator('.lettering:visible').count(),32)
        assert.equal(await page.locator('.red .lettering').allTextContents().then(a=>a.join('')),'俥傌相仕帅仕相傌俥炮炮兵兵兵兵兵')
        if (out) {
          fs.mkdirSync(out,{recursive:true})
          await page.screenshot({path:path.join(out,'no-media.png')})
        }
        for (const at of [64,67,27,36,67,31,35,44,70,52,29,38,52,49])
          await page.locator('[data-at="'+at+'"]').click()
        await page.locator('dialog[open] h2').waitFor()
        assert.equal(await page.locator('dialog[open] h2').innerText(),'红方获胜')
        await click('返回棋盘')
        await click('本局回放')
        await click('下一步')
        assert.match(await page.locator('.replay-status').innerText(),/第 1 手/)
      }
      assert.deepEqual(errors,[])
      console.log('OK',density || 'mate and replay', [...blocked].join(', '))
      await page.close()
    }
  } finally {
    await browser?.close()
    server.httpServer.close()
  }
}
run().catch(error=>{ console.error(error); process.exitCode=1 })
