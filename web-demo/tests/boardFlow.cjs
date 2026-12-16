// v1.8 至 v1.9 的浏览器回归。读取已构建的 dist 或从 APK 提取的网页目录。
// 依赖本机 Edge 和 Playwright。运行方式见阅读指南和项目测试记录。
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const path = require('node:path')
const fs = require('node:fs')
const dir = path.resolve(process.argv[2] || 'dist')
const out = path.resolve(process.argv[3] || 'test-output')
const sizes = [[1366,768],[1024,600],[820,1180],[390,844],[320,568],[360,640],
  [412,915],[844,390],[640,360],[568,320],[768,768],[1920,1080]]

async function layout(page) {
  // 等待布局和位移动效结束，再量取点击区与棋子中心的实际偏差。
  return page.evaluate(async () => {
    await new Promise(r => requestAnimationFrame(r))
    await Promise.allSettled(document.getAnimations().map(a => a.finished))
    const rect = el => el.getBoundingClientRect()
    const all = s => [...document.querySelectorAll(s)]
    const points = all('.point').map(rect)
    const nodes = all('.token')
    const grid = rect(document.querySelector('.frame'))
    const actions = rect(document.querySelector('.actions'))
    let max = 0
    const pieces = nodes.map(el => {
      const box = rect(el)
      const distances = points.map(r => Math.hypot(box.left + box.width / 2 - r.left - r.width / 2,
        box.top + box.height / 2 - r.top - r.height / 2))
      const delta = Math.min(...distances)
      max = Math.max(max, delta)
      return [+el.dataset.pieceId, distances.indexOf(delta)]
    }).sort((a,b) => a[0] - b[0])
    const root = document.documentElement
    return {
      state: {
        pieces, selected: all('.point[aria-pressed=true]').map(p => +p.dataset.at),
        lifted: all('.token.selected').map(p => +p.dataset.pieceId),
        origin: all('.point.origin').map(p => +p.dataset.at),
        recent: all('.token.recent').map(p => +p.dataset.pieceId),
        turn: document.querySelector('.status strong').innerText,
        steps: Number(document.querySelector('.status b').innerText)
      },
      points: points.length, max,
      overflow: [root.scrollWidth - innerWidth, root.scrollHeight - innerHeight],
      overlap: actions.top < grid.bottom && actions.left < grid.right,
      visible: [grid,actions].every(r => r.left >= -1 && r.top >= -1 && r.bottom <= innerHeight+1 && r.right <= innerWidth+1),
      width: Math.round(grid.width)
    }
  })
}

async function read(page) {
  const info = await layout(page)
  assert.equal(info.points,90)
  assert(info.max < 1, '中心偏差 ' + info.max)
  assert(!info.overlap && info.visible, '棋盘或按钮被遮挡')
  assert(info.overflow.every(v => v <= 1), '窗口溢出 ' + info.overflow)
  const s = info.state
  assert(s.selected.length <= 1)
  assert.deepEqual(s.lifted, s.pieces.filter(([,at]) => s.selected.includes(at)).map(([id]) => id))
  assert.equal(new Set(s.pieces.map(p => p[1])).size, s.pieces.length)
  return s
}

// 同一串编号在桌面鼠标和手机触摸上各跑一遍，每次记录身份、位置和轮次。
async function sequence(browser, url, touch) {
  const viewport = touch ? {width:390,height:844} : {width:1366,height:768}
  const page = await browser.newPage({viewport, hasTouch:touch, isMobile:touch, deviceScaleFactor:touch?2:1})
  const errors = []
  page.on('pageerror',e => errors.push(e.message))
  page.setDefaultTimeout(7000)
  await page.goto(url)
  await page.locator('.token').first().waitFor()
  const hit = loc => touch ? loc.tap() : loc.click()
  const at = n => hit(page.locator('[data-at="'+n+'"]'))
  const button = name => page.getByRole('button',{name,exact:true})
  const trace = []
  async function check(steps, count, selected, turn) {
    const s = await read(page)
    assert.equal(s.steps,steps)
    assert.equal(s.pieces.length,count)
    assert.deepEqual(s.selected,selected === null ? [] : [selected])
    assert.equal(s.turn,turn)
    trace.push(s)
    return s
  }
  const red = '红方行棋', black = '黑方行棋'
  const initial = await check(0,32,null,red)
  // 点空位、对方、己方、再换选。同一枚棋子再点一次取消。
  for (const [n,selected] of [[45,null],[19,null],[81,81],[89,89],[89,null],[64,64]]) {
    await at(n)
    await check(0,32,selected,red)
  }
  const rotated = touch ? {width:844,height:390} : {width:1024,height:600}
  await page.setViewportSize(rotated)
  await check(0,32,64,red)
  await at(67)
  const middle = await check(1,32,null,black)
  assert.deepEqual(middle.origin,[64])
  assert.deepEqual(middle.recent,[25])
  await page.setViewportSize(viewport)
  assert.deepEqual(await read(page),middle)
  // 选中右上角黑车，换选左上角 0 号点，再吃掉刚走的红炮。
  await at(8)
  await check(1,32,8,black)
  await at(0)
  await check(1,32,0,black)
  await at(67)
  const capture = await check(2,31,null,red)
  assert.deepEqual(capture.pieces[0],[0,67])
  assert(!capture.pieces.some(([id]) => id === 25))
  assert.deepEqual(capture.origin,[0])
  assert.deepEqual(capture.recent,[0])
  await page.screenshot({path:path.join(out,touch?'capture-touch.png':'capture-mouse.png')})
  await at(70)
  await hit(button('悔棋'))
  assert.deepEqual(await check(1,32,null,black),middle)
  await hit(button('悔棋'))
  assert.deepEqual(await check(0,32,null,red),initial)
  assert(await button('悔棋').isDisabled())

  // 不等待棋子落地，快速交替移动，再从有选子的局面重开。
  for (let i = 0; i < 3; i++) {
    for (const n of [64,67,19,22,67,64,22,19]) await at(n)
  }
  const repeated = await check(12,32,null,red)
  assert.deepEqual(repeated.pieces,initial.pieces)
  await at(64)
  await hit(button('重新开始'))
  assert.deepEqual(await check(0,32,null,red),initial)
  // 预览不结算。红胜、黑胜都应锁盘，关闭弹窗和重播都不会恢复悔棋。
  await hit(button('预览绝杀'))
  await hit(page.locator('.finale'))
  assert.deepEqual(await read(page),initial)
  for (const [line,side] of [[[64,4],'红方获胜'],[[64,67,19,85],'黑方获胜']]) {
    for (const n of line) await at(n)
    await hit(page.locator('.finale'))
    assert.equal(await page.locator('dialog h2').innerText(),side)
    await hit(button('返回棋盘'))
    await check(line.length/2,31,null,side)
    assert(await button('悔棋').isDisabled())
    assert.equal(await page.locator('.point:disabled').count(),90)
    await hit(button('重播绝杀'))
    await hit(page.locator('.finale'))
    await hit(button('再来一局'))
    assert.deepEqual(await check(0,32,null,red),initial)
  }
  assert.deepEqual(errors,[])
  await page.close()
  return trace
}

async function run() {
  fs.mkdirSync(out,{recursive:true})
  const {preview} = await import('vite')
  const server = await preview({build:{outDir:dir},preview:{host:'127.0.0.1',port:0,open:false}})
  let browser
  try {
    browser = await chromium.launch({channel:'msedge',headless:true})
    const url = 'http://127.0.0.1:' + server.httpServer.address().port
    const page = await browser.newPage()
    const errors = []
    page.on('pageerror',e => errors.push(e.message))
    await page.goto(url)
    await page.locator('.token').first().waitFor()
    await page.evaluate(() => document.fonts.ready)
    for (const [width,height] of sizes) {
      await page.setViewportSize({width,height})
      const {points,max,width:w,overflow,overlap,visible} = await layout(page)
      console.log(width,height,'board',w,'points',points,'offset',max.toFixed(4),'overflow',overflow,'overlap',overlap,'visible',visible)
      if ([1366,390,320,568,844].includes(width)) await page.screenshot({path:path.join(out,width+'.png'),fullPage:true})
    }
    for (const [width,height] of sizes) {
      await page.setViewportSize({width,height})
      const s = await read(page)
      assert.equal(s.pieces.length,32)
      for (const [id,at] of [[0,0],[8,8],[16,81],[24,89]]) assert.equal(s.pieces[id][1],at)
    }
    assert.deepEqual(errors,[])
    await page.close()
    const mouse = await sequence(browser,url,false)
    const touch = await sequence(browser,url,true)
    assert.deepEqual(touch,mouse)
    fs.writeFileSync(path.join(out,'trace.json'),JSON.stringify(mouse,null,2))
    console.log('Mouse and touch match at',mouse.length,'checkpoints')
  } finally {
    await browser?.close()
    await server.close()
  }
}
run().catch(e=>{console.error(e);process.exitCode=1})
