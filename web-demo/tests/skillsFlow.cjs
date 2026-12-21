// 独立浏览器上下文模拟两名玩家。房间只监听本机，触摸仿真不代替真机。
const { chromium }=require('playwright')
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const out=path.resolve(process.argv[3])
fs.mkdirSync(out,{recursive:true})
async function run(){
  const {preview}=await import('vite')
  const server=await preview({build:{outDir:path.resolve(process.argv[2])},preview:{port:0,host:'127.0.0.1'}})
  const url='http://127.0.0.1:'+server.httpServer.address().port
  const browser=await chromium.launch({channel:'msedge',headless:true}),errors=[]
  let p
  const create=async(touch=false)=>{
    p=await browser.newPage({viewport:touch?{width:390,height:844}:{width:1366,height:768},isMobile:touch,hasTouch:touch})
    await p.addInitScript(()=>sessionStorage.setItem('guest','yes'))
    p.setDefaultTimeout(8000);p.on('pageerror',e=>errors.push(e.message));await p.goto(url)
    await p.locator('.tiles').waitFor()
    await p.evaluate(()=>{
      window.heard=[]
      const play=HTMLMediaElement.prototype.play
      HTMLMediaElement.prototype.play=function(){
        if(this.src.includes('/voice/'))this.addEventListener('playing',()=>window.heard.push(new URL(this.currentSrc).pathname),{once:true})
        return play.call(this)
      }
    })
  }
  const shot=name=>p.screenshot({path:path.join(out,name+'.png'),fullPage:true})
  const btn=(name,q=p)=>q.getByRole('button',{name,exact:true})
  const click=(name,q)=>btn(name,q).click()
  const tap=(n,q=p)=>q.locator('[data-at="'+n+'"]').click()
  const flag=k=>p.getByRole('switch',{name:new RegExp('^'+k)}).click()
  const turn=(n,q=p)=>q.waitForFunction(n=>document.querySelector('.label')?.textContent.endsWith('第 '+n+' 手'),n)
  const list=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('xiangqi.variant.v9')).list)
  const regular=n=>p.waitForFunction(n=>document.querySelector('.status b')?.textContent===String(n),n)
  const checkWidth=()=>p.evaluate(()=>document.documentElement.scrollWidth-innerWidth).then(x=>assert.ok(x<=1,'overflow '+x))
  try{
    const launch=async(flags,ai=false)=>{
      await create(true);await click('创造模式')
      if(flags.includes('复活'))await flag('开局禁炮打马') // 专测炮打马后的挡吃和复活
      await click('技能')
      for(const k of flags)await flag(k)
      await checkWidth();await shot('setup-'+flags.length)
      await click('选择对手');await click(ai?'人机对战':'本机双人');await click('开始对局');await turn(0)
    }
    const move=async(a,b)=>{await tap(a);await tap(b)}
    await launch(['自爆'])
    await move(54,45);await click('跳过');await move(27,36);await click('自爆');await tap(1)
    for(const [i,[a,b]] of [[56,47],[29,38],[58,49],[31,40],[60,51],[33,42],[62,53],[35,44]].entries()){
      await move(a,b);await turn(i+3)
      if(i%2===0)await click('跳过')
    }
    await p.getByRole('alert').filter({hasText:'红方本手结束后自爆'}).waitFor()
    await checkWidth();await shot('blast-warning')
    await p.reload();await click('继续特殊对局');await turn(10)
    await move(82,65);await turn(11)
    assert.equal(await p.locator('.effect.bomb').count(),0)
    await p.close()
    console.log('OK 黑方自爆在红方第五次行棋前预警，刷新后按期爆炸')
    await launch(['定身','禁吃','借马','借車','护盾','自爆','丘比特之箭','复活','净化'])
    const top=async()=>Math.round((await p.locator('.boardbox').boundingBox()).y)
    const before=await top()
    await click('跳过')
    await move(54,45)
    assert.equal(await top(),before)
    assert.match(await p.locator('.skills strong').innerText(),/技能 · [1-5] 秒/)
    await click('护盾');await shot('pick');await checkWidth();await tap(82)
    await turn(1);assert.equal((await list())[0].skill.op,'shield')
    await click('跳过');await move(19,82)
    await p.locator('.rebounding').waitFor()
    await p.waitForTimeout(155);await shot('block')
    const read=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('xiangqi.variant.v9')))
    const saved=await read()
    assert.equal(saved.clock.since,null)
    await p.reload();await click('继续特殊对局');await turn(2)
    assert.equal((await read()).skillUntil,saved.skillUntil)
    await p.waitForFunction(()=>document.querySelector('.skills strong')?.textContent.includes('红方走前'),null,{timeout:7000})
    await btn('跳过').waitFor({state:'hidden',timeout:7000})
    assert.equal((await read()).clock.since,saved.skillUntil+5000)
    assert.equal((await list())[1].skill,undefined)
    await click('悔棋');await turn(1)
    await click('跳过');await move(27,36);await click('丘比特之箭');await tap(1);await tap(7)
    await turn(2);await click('跳过');assert.equal(await top(),before);await shot('pair')
    assert.deepEqual((await list())[1].skill,{op:'cupid',from:1,to:7})
    await click('菜单');await click('和棋');await click('本局回放');await turn(0)
    await click('下一步');await turn(1);await click('下一步');await turn(2)
    assert.equal(await p.locator('.skills').count(),0)
    await p.close()
    console.log('OK 九技能、护盾回弹、刷新不续时、超时按原截止换钟、悔棋、两步指定和回放')
    await launch(['复活'])
    await move(54,45);await move(19,82);await move(56,47);await click('复活')
    await p.locator('.skills .buttons button').first().click()
    assert.equal((await list())[2].skill.id,17)
    assert.equal(await p.locator('.effect').innerText(),'锁3')
    await shot('revive');await p.close()
    console.log('OK 复活列表只在有己方死子时出现，复活红马定身三回合')
    await launch(['护盾','定身'],true)
    await move(54,45);await click('定身');await p.waitForTimeout(1800)
    assert.equal((await list()).length,1)
    await click('跳过');await turn(2)
    assert.ok((await list())[1].skill);await shot('ai')
    console.log('OK 人机等待玩家跳过后出手，AI 同手使用技能')
    await p.close()
    await launch(['借马','借車'],true)
    await click('借車');await tap(54);await move(54,55);await turn(2)
    const choices=await list()
    assert.equal(choices[0].before.op,'borrowRook')
    // 进阶会按收益决定借步时机，具体的走前强杀由 variantAIFlow 单独验证。
    assert.ok(!choices[0].skill)
    assert.ok(choices.every(x=>!(x.before&&x.skill)))
    const {variantReplay}=await import('../src/variant.ts')
    const frames=variantReplay((await read()).launch.setup,undefined,choices)
    assert.equal(frames.at(-1).turn,'red')
    await shot('aiLoan')
    console.log('OK 走前玩家借車、人机合法应手，双方均未重复施放并可重演')
    assert.deepEqual(errors,[])
  }catch(e){
    if(!p.isClosed()){console.error(await p.locator('body').innerText(),errors);await shot('error')}
    throw e
  }finally{await browser.close();await server.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
