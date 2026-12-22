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
  const flag=k=>p.getByRole('switch',{name:new RegExp(k)}).click()
  const turn=(n,q=p)=>q.waitForFunction(n=>document.querySelector('.label')?.textContent.endsWith('第 '+n+' 手'),n)
  const list=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('xiangqi.variant.v9')).list)
  const regular=n=>p.waitForFunction(n=>document.querySelector('.status b')?.textContent===String(n),n)
  const checkWidth=()=>p.evaluate(()=>document.documentElement.scrollWidth-innerWidth).then(x=>assert.ok(x<=1,'overflow '+x))
  try{
    await create()
    await shot('home');await click('人机对战')
    for(const k of ['入门','进阶','挑战','高手','大师'])assert.ok(await btn(k).isVisible())
    await click('入门');await click('开始对局')
    await tap(64);await tap(67);await click('翻转')
    await p.waitForTimeout(1500);await regular(1);assert.ok(await btn('支招').isEnabled())
    await click('支招');await p.locator('svg.route').waitFor()
    await click('翻转');assert.ok(await btn('支招').isDisabled())
    const t=Date.now()
    await regular(2);assert.ok(Date.now()-t>=900)
    assert.ok(await btn('支招').isEnabled())
    console.log('OK 人机五档、翻转接管、黑方支招、旧计算取消和应手下限')
    await p.close()
    await create(true);await shot('home-mobile');await click('创造模式')
    await flag('自由兵卒');await click('技能')
    for(const k of ['借马','定身','禁吃'])await flag(k)
    await click('合成');await flag('車马');await flag('馬炮|马炮')
    await shot('modes');await click('编辑棋局');await click('阵前合成 · 0')
    await tap(81);await tap(82)
    await click('保存');await click('复原');await click('读取')
    assert.match(await p.locator('textarea').inputValue(),/81-82/)
    await shot('editor');await click('使用这个局面')
    await click('保存方案');await click('清空');await click('读取方案')
    await click('选择对手');await click('本机双人');await click('开始对局')
    await turn(0);await click('跳过');await click('支招');await p.locator('svg.route').waitFor();await tap(56);await tap(47);await click('定身');await tap(0);await turn(1)
    assert.equal(await p.locator('.effect').innerText(),'锁3')
    await click('跳过');await click('合成 0/3');await tap(7);await tap(8);await turn(2);await click('跳过');await click('跳过')
    await shot('match');await checkWidth()
    await click('沙盘');await click('跳过');await tap(58);await tap(49);await click('借马');await tap(54);await click('跳过')
    await turn(1);await click('悔棋');await turn(0);await click('跳过');await click('返回实战');await turn(2)
    assert.equal((await list()).length,2)
    await click('翻转');await click('菜单');await click('保存并退出');await p.reload()
    await click('继续特殊对局');await turn(2)
    assert.match(await p.locator('.label').innerText(),/我执黑/)
    await click('悔棋');await turn(1);await click('跳过');assert.equal(await p.locator('.effect').innerText(),'锁3')
    await click('菜单');await click('和棋');await click('本局回放');await turn(0)
    await click('沙盘');await click('跳过');await tap(54);await tap(55);await turn(1);await click('跳过');await click('跳过')
    await click('返回回放');await turn(0);await click('下一步');await turn(1)
    console.log('OK 手机布局、阵前合成、规则读写、局内合成、技能、续局、沙盘和回放')
    await p.close()
    await create()
    await click('揭棋');await click('纯揭棋');await click('选择对手');await click('开始对局')
    await turn(0);assert.equal(await p.locator('.hidden-face').count(),30)
    await tap(0);await tap(81);await tap(81)
    await turn(0);assert.equal((await list()).length,0)
    await tap(81);await tap(72);await turn(2);await shot('hidden')
    assert.equal((await list())[0].op,'walk')
    assert.equal((await list())[1].op,'walk')
    await click('悔棋');await turn(0);assert.equal(await p.locator('.hidden-face').count(),30)
    await click('翻转');await turn(1);assert.ok(await btn('支招').isEnabled());await click('支招');await p.locator('svg.route').waitFor()
    console.log('OK 纯揭棋人机、暗子还原、换边后红方自动走')
    await p.close()
    // 两边沿同一条路线验证双士，覆盖局内合成、沙盘、回放、阵前合成和房间同步。
    const crossing=[[56,47],[33,42],[86,66],[3,23],[66,56],[23,33],[56,46],[33,43],[46,36],[43,53]]
    const twins=async()=>{
      await click('创造模式');await flag('士可过河');await click('合成');await flag('双士')
    }
    const square=(q,n)=>q.locator('[data-at="'+n+'"]')
    const movePair=async(q,from,to)=>{
      await tap(from,q)
      await q.locator('[data-at="'+to+'"].legal').waitFor()
      await tap(to,q)
    }
    await create(true);await click('创造模式');assert.equal(await p.getByRole('switch',{name:/开局禁炮打马/}).getAttribute('aria-checked'),'true')
    await click('选择对手');await click('本机双人');await click('开始对局')
    const denied=async(from,to)=>{
      await tap(from)
      assert.equal(await p.locator('[data-at="'+to+'"].legal').count(),0)
      await tap(to);await p.getByText('开局前 5 回合不能炮打马，第 11 手起解除',{exact:true}).waitFor()
      await tap(from)
    }
    await denied(64,1);await turn(0)
    for(const [i,[from,to]] of [[54,45],[27,36],[45,36],[35,44],[62,53],[29,38],[56,47],[31,40],[60,51]].entries()){
      await movePair(p,from,to);await turn(i+1)
    }
    await denied(25,88);await turn(9)
    await click('沙盘');await denied(19,82);await movePair(p,33,42);await movePair(p,64,1)
    await turn(2);await click('返回实战');await turn(9)
    await tap(19);await tap(82);await p.locator('.toast').waitFor();await shot('horse-ban')
    await tap(19);await movePair(p,33,42);await turn(10)
    await p.reload();await click('继续特殊对局');await turn(10)
    await tap(64);await p.locator('[data-at="1"].legal').waitFor();await shot('horse-allowed')
    await tap(1);await turn(11);await click('悔棋');await turn(10);await click('悔棋');await turn(9)
    await denied(19,82);await turn(9)
    console.log('OK 前五回合禁炮打马，沙盘继承手数，刷新后第十一手解禁，悔棋后恢复限制')
    await p.close()
    await create(true);await twins();await click('选择对手');await click('本机双人');await click('开始对局')
    await click('合成 0/3');await movePair(p,84,86);await turn(1)
    await click('合成 0/3');await movePair(p,5,3);await turn(2)
    await click('沙盘')
    for(const [i,[from,to]] of crossing.entries()){await movePair(p,from,to);await turn(i+1)}
    await tap(36)
    assert.equal(await p.locator('[data-at="86"].legal').count(),0)
    await p.waitForTimeout(380);await shot('twins-sandbox')
    await click('返回实战');await turn(2)
    assert.match(await square(p,86).getAttribute('aria-label'),/双士/)
    for(const [i,[from,to]] of crossing.entries()){await movePair(p,from,to);await turn(i+3)}
    await tap(36);await p.waitForTimeout(380);await shot('twins-river')
    await click('菜单');await click('和棋');await click('本局回放')
    for(let i=1;i<=12;i++){await click('下一步');await turn(i)}
    for(const n of [36,53])assert.match(await square(p,n).getAttribute('aria-label'),/双士/)
    console.log('OK 触屏双士局内合成、双方出宫过河、沙盘独立、回放一致')
    await p.close()
    for(const mode of ['twins','custom','camp','finish','rescue']){
      const hidden=mode==='camp'
      await create()
      if(mode==='twins'){
        await twins();await click('编辑棋局');await click('阵前合成 · 0')
        await tap(84);await tap(86);await tap(5);await tap(3)
        await click('使用这个局面')
      }else if(hidden){await click('揭棋')}
      else if(mode==='finish'||mode==='rescue'){
        await click('自定义棋局')
        await p.locator('textarea').fill(mode==='rescue'
          ?'rnbakabnr/9/1c7/p1p1p1p1p/5c3/P8/RCP1P1P1P/7C1/9/1NBAKABNR b - - 0 1'
          :'rnbakabnr/9/1c5c1/4C1p2/p1p5p/7C1/P1P1P1P1P/9/9/RNBAKABNR w - - 0 1')
        await click('导入');await click('使用这个局面')
        await click('使用创造规则');await flag('自由兵卒')
      }else{
        await click('自定义棋局');await click('黑方先行');await click('使用这个局面')
        await click('使用创造规则');await flag('自由兵卒');await click('技能');await flag('定身')
      }
      await click('选择对手');await click('好友联机');await click('进入房间大厅')
      await p.locator('input[type=password]').fill('0309')
      if(!hidden){
        await p.route('**/api/room/status',route=>route.fulfill({json:{service:'xiangqi',version:9}}))
        await click('开一桌')
        await p.getByText(/当前服务不支持特殊玩法/).waitFor()
        await p.unroute('**/api/room/status')
      }
      await click('开一桌')
      const code=await p.locator('.statusline strong').innerText(),a=p
      const old=await p.request.post(url+'/api/room/join',{data:{code,password:'0309'}})
      assert.match((await old.json()).error,/v11\.15/)
      await create(true);await click('联机对战');await click('加入房间')
      await p.locator('input[placeholder=四位数字]').fill(code)
      await p.locator('input[type=password]').fill('0309')
      await click('入座');await click('准备',a);await click('准备')
      await turn(0);await turn(0,a)
      assert.equal(await btn('翻转').count(),0);assert.equal(await btn('支招').count(),0)
      if(mode==='twins'){
        for(const [i,[from,to]] of crossing.entries()){
          await movePair(i%2?p:a,from,to)
          await turn(i+1);await turn(i+1,a)
        }
        for(const q of [a,p])for(const n of [36,53])assert.match(await square(q,n).getAttribute('aria-label'),/双士/)
        await p.waitForTimeout(380);await shot('twins-friend')
        await click('请求悔棋',a);await click('同意');await turn(8);await turn(8,a)
        console.log('OK 好友房自定义阵前双士，双端过河与悔棋同步')
        await a.close();await p.close();continue
      }
      if(mode==='rescue'){
        await tap(41);await tap(36)
        await turn(1,a);await turn(1)
        await p.waitForTimeout(390)
        for(const q of [a,p])assert.deepEqual(await q.evaluate(()=>window.heard),[])
        await tap(45,a);await tap(36,a);await turn(2);await turn(2,a)
        for(const q of [a,p]){
          await q.waitForFunction(()=>window.heard.length)
          assert.deepEqual(await q.evaluate(()=>window.heard),['/voice/take.wav'])
        }
        await click('求和',a);await click('同意')
        await click('本局回放',a);await turn(0,a)
        await a.evaluate(()=>window.heard=[])
        await click('下一步',a);await turn(1,a)
        await click('沙盘',a);await tap(45,a);await tap(36,a)
        await a.waitForFunction(()=>window.heard.length===1)
        await click('返回回放',a);await click('下一步',a);await turn(2,a)
        await a.waitForFunction(()=>window.heard.length===2)
        assert.deepEqual(await a.evaluate(()=>window.heard),['/voice/take.wav','/voice/take.wav'])
        assert.deepEqual(await p.evaluate(()=>window.heard),['/voice/take.wav'])
        console.log('OK 自定义创造房两端实播一致，回放与回放沙盘只在本端单播')
        await a.close();await p.close()
        continue
      }
      if(mode==='finish'){
        await tap(52,a);await tap(49,a)
        await Promise.all([a,p].map(async q=>{
          await q.locator('.finale svg').waitFor()
          assert.equal(await q.locator('video').count(),0)
          await q.waitForFunction(()=>document.querySelector('video')?.currentTime>.08)
          assert.match(await q.locator('video').getAttribute('src'),/battery.mp4/)
          assert.deepEqual(await q.evaluate(()=>window.heard),['/voice/mate.wav','/voice/battery.wav'])
        }))
        await shot('custom-room-film')
        console.log('OK 自定义创造房两端同时将死，均先显示绝杀再播放重炮')
        await a.close();await p.close()
        continue
      }
      const first=hidden?a:p,other=hidden?p:a
      if(hidden){await tap(64,a);await tap(67,a)}
      else{await tap(27);await tap(28);await click('定身');await tap(81)}
      await turn(1,other);await turn(1,first)
      const board=q=>q.locator('.point').evaluateAll(items=>items.map(e=>e.dataset.at+' '+e.getAttribute('aria-label').split('列')[1].replace(/，(己方受威胁|对方可吃)/,'，被攻')).sort())
      assert.deepEqual(await board(a),await board(p))
      await shot(hidden?'room-hidden':'room')
      await click('请求悔棋',first);await click('同意',other)
      await turn(0,a);await turn(0)
      if(!hidden){
        await tap(27);await tap(28);await click('跳过');await turn(1,a)
        await click('沙盘',a);await tap(54,a);await tap(55,a);await click('跳过',a);await turn(1,a)
        await click('返回实战',a);await turn(1,a)
        await click('求和',a);await click('同意');await btn('本局回放').waitFor()
        await click('换边再来');await click('换边再来',a)
        await turn(0);assert.match(await p.locator('.label').innerText(),/我执红/)
      }
      console.log('OK 双会话开房、同步和悔棋',hidden?'阵营揭棋':'自定义黑先创造、沙盘、求和与换边')
      await a.close();await p.close()
    }
    assert.deepEqual(errors,[])
  }catch(e){
    if(!p.isClosed()){console.error(await p.locator('body').innerText(),errors);await shot('error')}
    throw e
  }finally{await browser.close();await server.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
