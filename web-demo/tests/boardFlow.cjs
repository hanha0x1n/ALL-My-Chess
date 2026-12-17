// v3 同机对局的棋盘回归。读取已构建的 dist 或从 APK 提取的网页目录。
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
        steps: Number(document.querySelector('.status b')?.innerText ??
          document.querySelector('.replay-status strong').innerText.match(/第 (\d+) 手/)?.[1] ?? 0)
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
  await page.getByRole('button',{name:'开始对局'}).click()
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
  // 提示只允许下方一侧。真实测量演示在起点、终点与快速返回处的位置。
  assert.equal(await page.locator('.tools button').count(),5)
  assert.equal(await page.locator('.danger').count(),0)
  assert.equal(await page.locator('.opportunity').count(),0)
  async function advice() {
    await hit(button('支招'))
    await page.locator('.route').waitFor({timeout:10000})
    const points = await page.evaluate(() => {
      const token = document.querySelector('.advising')
      const animation = token.getAnimations().find(a=>a.animationName.includes('demonstrate'))
      animation.pause()
      const pos = fraction => {
        animation.currentTime = animation.effect.getTiming().duration * fraction
        const r = token.getBoundingClientRect()
        return [r.x,r.y]
      }
      return [pos(0),pos(.65),pos(.9),pos(1.62)]
    })
    assert.deepEqual(points[0],points[2])
    assert.deepEqual(points[1],points[3])
    assert.notDeepEqual(points[0],points[1])
    await page.screenshot({path:path.join(out,touch?'tip-touch.png':'tip-mouse.png')})
    await hit(button('停止'))
    assert.equal(await page.locator('.advising').count(),0)
  }
  await advice()
  assert.deepEqual(await check(0,32,null,red),initial)
  await at(82); await at(65)
  const horse = await check(1,32,null,black)
  assert(await button('支招').isDisabled())
  await hit(button('翻转'))
  assert.equal(await page.locator('.point').first().getAttribute('data-at'),'89')
  assert(await button('支招').isEnabled())
  await layout(page)
  // 从黑方视角进沙盘，进出都不能改变朝向。
  async function fixedView(first) {
    assert.equal(await button('翻转').count(),0)
    assert.equal(await page.locator('.point').first().getAttribute('data-at'),first)
    const widths = await page.locator('.tools button').evaluateAll(els=>els.map(b=>b.clientWidth))
    assert.equal(widths.length,4)
    assert(Math.max(...widths)-Math.min(...widths)<=1)
  }
  await hit(button('沙盘'))
  await fixedView('89')
  await hit(button('重置'))
  await fixedView('89')
  await hit(button('退出'))
  assert.equal(await page.locator('.point').first().getAttribute('data-at'),'89')
  await advice()
  await at(1); await at(20)
  assert(await button('本局回放').isDisabled())
  await button('本局回放').evaluate(b => b.click())
  assert.equal(await button('退出回放').count(),0)
  await hit(button('悔棋'))
  await hit(button('翻转'))
  assert.deepEqual(await check(1,32,null,black),horse)
  await at(1)
  const saved = await check(1,32,1,black)
  const palette = () => page.evaluate(() => ['.frame','.board','.tools'].map(s =>
    getComputedStyle(document.querySelector(s)).backgroundImage))
  const normal = await palette()
  await hit(button('沙盘'))
  await layout(page)
  assert((await palette()).every((bg,i)=>bg!==normal[i]),'沙盘应使用独立棋盘和工具栏配色')
  assert(await page.locator('.trial-seal').isVisible())
  await fixedView('0')
  assert.equal(await button('本局回放').count(),0)
  await page.screenshot({path:path.join(out,touch?'sandbox-touch.png':'sandbox-mouse.png')})
  assert(await button('悔棋').isDisabled())
  await at(1); await at(20)
  await check(1,32,null,red)
  await hit(button('悔棋'))
  await check(0,32,null,black)
  await at(1); await at(20)
  await hit(button('重置'))
  await check(0,32,null,black)
  await at(1); await at(20)
  await hit(button('返回实战'))
  assert.equal(await page.locator('.trial-seal').count(),0)
  assert.deepEqual(await palette(),normal)
  assert.deepEqual(await check(1,32,1,black),saved)
  await hit(button('重来'))
  await hit(button('确认'))
  // 计算中翻转，旧结果不能覆盖当前视角。
  await hit(button('支招'))
  await hit(button('翻转'))
  await page.waitForTimeout(300)
  assert.equal(await page.locator('.route').count(),0)
  await hit(button('翻转'))
  assert.deepEqual(await check(0,32,null,red),initial)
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
  // 选中右上角黑车，换选左上角 0 号点，拒绝斜走，换右黑炮隔炮吃马。
  await at(8)
  await check(1,32,8,black)
  await at(0)
  await check(1,32,0,black)
  await at(67)
  await check(1,32,0,black)
  assert.equal(await page.locator('.legal[data-at="67"]').count(),0)
  assert.match(await page.locator('.toast').innerText(), /不合法/)
  await page.locator('.toast').waitFor({state:'hidden',timeout:3500})
  await at(25)
  assert.equal(await page.locator('.legal.capture[data-at="88"]').count(),1)
  assert(await page.locator('.legal:not(.capture)').count()>0)
  await check(1,32,25,black)
  await page.screenshot({path:path.join(out,touch?'targets-touch.png':'targets-mouse.png')})
  await at(88)
  const capture = await check(2,31,null,red)
  assert.deepEqual(capture.pieces.find(([id])=>id===10),[10,88])
  assert(!capture.pieces.some(([id]) => id === 23))
  assert.deepEqual(capture.origin,[25])
  assert.deepEqual(capture.recent,[10])
  await page.screenshot({path:path.join(out,touch?'capture-touch.png':'capture-mouse.png')})
  await at(70)
  await hit(button('悔棋'))
  assert.deepEqual(await check(1,32,null,black),middle)
  await hit(button('悔棋'))
  assert.deepEqual(await check(0,32,null,red),initial)
  assert(await button('悔棋').isDisabled())

  // 退砲时同一条线有根为绿，无根为红。核实圆点的实际颜色和落子后的威胁灯。
  for (const n of [[70,52],[19,22],[64,65],[1,18],[65,70],[25,70],[52,53],[22,58],[88,69],[7,26],[69,58],[31,40],[89,88]].flat()) await at(n)
  await at(70)
  const marker = n => page.locator('[data-at="'+n+'"].legal')
    .evaluate(el=>getComputedStyle(el,'::after').backgroundColor)
  assert.equal(await marker(7),'rgb(8, 121, 68)')
  assert.equal(await marker(16),'rgb(197, 43, 27)')
  await page.locator('.selected').evaluate(el=>Promise.all(el.getAnimations({subtree:true}).map(a=>a.finished)))
  await page.screenshot({path:path.join(out,touch?'root-touch.png':'root-mouse.png')})
  await at(7)
  assert.equal(await page.locator('[data-piece-id="10"] .light').count(),0)
  await hit(button('重来'))
  await hit(button('确认'))

  // 有根的黑马可以隔炮吃，但不亮绿灯。再让两个无根兵卒正面相遇。
  await at(64)
  assert.equal(await page.locator('.legal:not(.risky)[data-at="67"]').count(),1)
  assert.equal(await page.locator('.legal.risky.capture[data-at="1"]').count(),1)
  assert.equal(await page.locator('.light').count(),0)
  await at(64)
  for (const n of [56,47,29,38,47]) await at(n)
  await check(2,32,47,red)
  const target = page.locator('.legal.capture[data-at="38"]')
  const lamp = page.locator('.opportunity[data-piece-id="12"] .light')
  assert(await lamp.isVisible())
  assert.equal(await page.locator('.danger').count(),1)
  const lighting = () => lamp.evaluate(el=>getComputedStyle(el).boxShadow)
  const before = await lighting()
  assert.notEqual(before,'none')
  if(!touch) await target.hover()
  assert.equal(await target.evaluate(el=>getComputedStyle(el,'::after').content),'none')
  assert.equal(await lighting(),before)
  await page.screenshot({path:path.join(out,touch?'lights-touch.png':'lights-hover.png')})
  await at(47)
  await hit(button('悔棋')); await hit(button('悔棋'))
  assert.deepEqual(await read(page),initial)
  // 不等待棋子落地，快速交替移动，再从有选子的局面重开。
  for (const n of [54,45,27,36,56,47,29,38,58,49,31,40,60,51,33,42,62,53,35,44,82,65,1,20]) await at(n)
  await check(12,32,null,red)
  await at(64)
  await check(12,32,64,red)
  assert(await button('本局回放').isDisabled())
  await at(64)
  const live = await check(12,32,null,red)
  // 再走两轮同形。回放中第 11、12 手分别是双方跳马。
  for(let i=0;i<2;i++) for(const n of [70,67,25,22,67,70,22,25]) await at(n)
  await hit(button('返回棋盘'))
  const final = await check(20,32,null,'和棋')
  assert(await button('翻转').isDisabled())
  await hit(button('本局回放'))
  const heading = page.locator('.replay-status strong')
  const color = () => heading.evaluate(el => getComputedStyle(el).color)
  assert.equal(await page.locator('.info p').first().textContent(),'目前只支持查看本次对局')
  const opening = await check(0,32,null,'开局 · 红方先行')
  assert.deepEqual(opening.pieces,initial.pieces)
  assert.equal(await page.locator('.point:disabled').count(),90)
  assert(await button('上一步').isDisabled())
  await hit(button('沙盘'))
  await at(64); await at(67)
  await check(1,32,null,black)
  await hit(button('返回回放'))
  assert.deepEqual(await read(page),opening)
  await hit(button('下一步'))
  await check(1,32,null,'第 1 手 · 红方兵九进一')
  await hit(button('上一步'))
  for (let i=0;i<11;i++) await hit(button('下一步'))
  await check(11,32,null,'第 11 手 · 红方马八进七')
  assert.equal(await color(),'rgb(164, 50, 35)')
  await hit(button('下一步'))
  const savedFrame = await check(12,32,null,'第 12 手 · 黑方马二进三')
  assert.equal(await color(),'rgb(23, 25, 28)')
  assert.deepEqual(savedFrame.pieces,live.pieces)
  await page.screenshot({path:path.join(out,touch?'review-touch.png':'review-mouse.png')})
  // 推演起点是所选棋谱帧。走两手、悔棋、重置都不能修改原局，沙盘固定视角。
  await hit(button('沙盘'))
  assert.deepEqual((await check(0,32,null,red)).pieces,live.pieces)
  assert(await button('悔棋').isDisabled())
  await page.screenshot({path:path.join(out,touch?'review-trial-touch.png':'review-trial-mouse.png')})
  for (const n of [70,67,25,22]) await at(n)
  await check(2,32,null,red)
  await hit(button('悔棋'))
  await check(1,32,null,black)
  await hit(button('重置'))
  assert.deepEqual((await check(0,32,null,red)).pieces,live.pieces)
  await fixedView('0')
  await hit(button('返回回放'))
  assert.equal(await page.locator('.point').first().getAttribute('data-at'),'0')
  assert.deepEqual(await read(page),savedFrame)
  for(let i=0;i<8;i++) await hit(button('下一步'))
  assert(await button('下一步').isDisabled())
  assert(await button('沙盘').isDisabled())
  await hit(button('上一步'))
  const penultimate = await read(page)
  await hit(button('沙盘'))
  await check(0,32,null,black)
  await at(22); await at(25)
  await check(1,32,null,'和棋')
  await fixedView('0')
  await hit(button('悔棋'))
  await check(0,32,null,black)
  await hit(button('返回回放'))
  assert.deepEqual(await read(page),penultimate)
  await hit(button('下一步'))
  await hit(button('退出回放'))
  assert.deepEqual(await check(20,32,null,'和棋'),final)
  assert(await button('翻转').isDisabled())
  await hit(button('重来'))
  assert.deepEqual(await check(0,32,null,red),initial)
  // 黑士成为红炮的炮架。黑卒不能解将，黑炮垫上可以解将。
  for (const n of [64,67,3,13,67,31]) await at(n)
  const checked = await check(3,31,null,black)
  assert.match(await page.locator('.info').innerText(),/应将/)
  assert.equal(await page.locator('.check[data-at="4"]').count(),1)
  await at(27)
  await at(36)
  await check(3,31,27,black)
  assert.equal(await page.locator('.legal').count(),0)
  await at(19)
  await check(3,31,19,black)
  assert.equal(await page.locator('.legal[data-at="22"]').count(),1)
  await page.screenshot({path:path.join(out,touch?'check-touch.png':'check-mouse.png')})
  await at(22)
  await check(4,31,null,red)
  assert.equal(await page.locator('.check').count(),0)
  await hit(button('悔棋'))
  assert.deepEqual(await check(3,31,null,black),checked)
  assert.match(await page.locator('.info').innerText(),/应将/)
  await hit(button('重来'))
  await hit(button('确认'))
  // 两轮同形直接和棋。退出回放不能解除终局。
  for (let i=0;i<2;i++) for (const n of [64,67,19,22,67,64,22,19]) await at(n)
  assert.equal(await page.locator('dialog[open] h2').innerText(),'和棋')
  await hit(button('返回棋盘'))
  await hit(button('本局回放'))
  await hit(button('退出回放'))
  const draw = await check(8,32,null,'和棋')
  assert.deepEqual(draw.pieces,initial.pieces)
  assert.equal(await page.locator('.point:disabled').count(),90)
  assert(await button('悔棋').isDisabled())
  await hit(button('重来'))
  assert.equal(await button('预览绝杀').count(),0)
  assert.deepEqual(await read(page),initial)
  // 黑炮将军，红方应将。标题仍然属于黑方，沙盘由红方先解将。
  for(const n of [54,45,19,22,84,76,22,58,76,84]) await at(n)
  for(let i=0;i<2;i++) for(const n of [25,24,70,69,24,25,69,70]) await at(n)
  await hit(button('返回棋盘'))
  await hit(button('本局回放'))
  for(let i=0;i<4;i++) await hit(button('下一步'))
  const blackCheck = await check(4,31,null,'第 4 手 · 黑方炮五进四')
  assert.equal(await color(),'rgb(23, 25, 28)')
  assert.equal(await page.locator('.info p').first().textContent(),'将军 · 红方应将')
  for(const [width,height] of (touch ? [[320,568],[390,844]] : [[568,320],[1080,772]])) {
    await page.setViewportSize({width,height})
    assert.deepEqual(await read(page),blackCheck)
    assert(await page.locator('header,.status,.review button').evaluateAll(els=>els.every(el=>el.scrollWidth<=el.clientWidth+1)))
  }
  await page.screenshot({path:path.join(out,touch?'black-check-touch.png':'black-check-mouse.png')})
  await page.setViewportSize(viewport)
  await hit(button('沙盘'))
  await check(0,31,null,red)
  await at(76); await at(84)
  await check(1,31,null,black)
  await hit(button('返回回放'))
  assert.deepEqual(await read(page),blackCheck)
  await hit(button('退出回放'))
  await check(13,31,null,'和棋')
  await hit(button('重来'))
  for (const [line,side] of [[[64,67,27,36,67,31,35,44,70,52,29,38,52,49],'红方获胜'],[[54,45,19,22,62,53,22,58,56,47,25,43,60,51,43,40],'黑方获胜']]) {
    for (const n of line) await at(n)
    await hit(page.locator('.finale'))
    assert.equal(await page.locator('dialog[open] h2').innerText(),side)
    await hit(button('返回棋盘'))
    await check(line.length/2,31,null,side)
    assert(await button('悔棋').isDisabled())
    assert.equal(await page.locator('.point:disabled').count(),90)
    assert.equal(await page.locator('.point.check').count(),1)
    assert.equal(await button('重播绝杀').count(),0)
    assert(await button('沙盘').isDisabled())
    assert(await button('翻转').isDisabled())
    await button('翻转').evaluate(b => b.click())
    assert.equal(await page.locator('.point').first().getAttribute('data-at'),'0')
    assert(await button('支招').isDisabled())
    await hit(button('本局回放'))
    for (let i=0;i<line.length/2;i++) await hit(button('下一步'))
    assert.match(await heading.innerText(),/第 [78] 手 · [红黑]方炮/)
    await hit(button('退出回放'))
    assert(await button('悔棋').isDisabled())
    await hit(button('重来'))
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
    await page.getByRole('button',{name:'开始对局'}).click()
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
