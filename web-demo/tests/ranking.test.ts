// 段位边界表与逐局推演。只使用真实结算入口，不写入玩家数据库。
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {initialRank,settleRank,rankText,streakBonus,matchRange,type Outcome,type Ladder} from '../src/ranking.ts'

function start(tier=0,stars=0,overrides:Partial<Ladder>={}):Ladder{
  return {...initialRank(),tier,stars,...overrides}
}
function play(s:Ladder,series:string){
  return [...series].reduce((p,r)=>settleRank(p,r as Outcome),s)
}
test('每小段有独立的 0 和 5 星，跨小段不丢多余星',()=>{
  assert.equal(rankText(play(start(0,4),'胜')),'黑铁Ⅲ 1 星')
  assert.equal(rankText(play(start(3,5),'胜')),'黄金Ⅲ 0 星')
  assert.equal(rankText(play(start(3,6),'负')),'黄金Ⅳ 5 星')
  for(let t=0;t<4;t++)assert.equal(play(start(t),'负负负负负负').stars,0)
})
test('黑铁每三负、黄铜每两负，和棋打断连胜和连败',()=>{
  assert.equal(play(start(0,10),'负负负负负负').stars,8)
  assert.equal(play(start(1,10),'负负负负负负').stars,7)
  assert.equal(play(start(0,10),'负负和负').stars,10)
  assert.equal(play(start(2),'胜胜和胜').stars,6)
})
test('所有小段顶线晋级、和棋兼容、晋级失败',()=>{
  for(let t=0;t<6;t++){
    const s=start(t,23)
    assert.equal(play(s,'负').stars,22)
    assert.equal(play(s,'和').tier,t<4?t+1:t)
    assert.equal(play(s,'和').stars,t<4?0:22)
    assert.equal(play(s,'胜').tier,t+1)
    assert.equal(play(s,'胜').stars,t===5?1:0)
  }
})
test('翡翠钻石一次保护，Ⅳ 3 星重新获得；低于此线再负会降段',()=>{
  for(const tier of [4,5]){
    const s=play(start(tier),'负')
    assert.equal(s.protected,false)
    const demoted=play(s,'胜负负')
    assert.equal(demoted.tier,tier-1)
    assert.equal(demoted.stars,23)
    assert.equal(play(s,'胜胜和胜负负负负').tier,tier)
  }
})
test('大师宗师须连胜两局，和棋重置进度，失败掉星，成功从 1 星起',()=>{
  for(const t of [6,7]){
    const s=start(t,44+t)
    assert.equal(play(s,'胜').qualifier,1)
    assert.equal(play(s,'胜和').qualifier,0)
    assert.equal(play(s,'胜和').stars,s.stars)
    assert.equal(play(s,'胜负').stars,s.stars-1)
    assert.equal(play(s,'胜胜').stars,1)
    assert.equal(play(s,'胜胜').tier,t+1)
    assert.equal(play(start(t,s.stars,{streak:2}),'胜胜').stars,2)
  }
  assert.equal(rankText(play(start(6,1),'负负')),'钻石Ⅰ 5 星')
  assert.equal(rankText(play(start(7,0),'负')),'大师 49 星')
  assert.equal(rankText(play(start(8,0),'负')),'宗师 50 星')
})
test('王者按赛前 50 和 100 星分界，星数无上限',()=>{
  for(const [n,want] of [[49,48],[50,48],[51,49],[99,97],[100,97],[101,98]] as const)
    assert.equal(play(start(8,n),'负').stars,want)
  assert.equal(play(start(8,9999),'胜胜胜').stars,10003)
})
test('全段位里程碑只在指定场次发放，高段按单次上限折算',()=>{
  const milestones=[2,3,4,5,8,10,15,16,20,25,30]
  for(let t=0;t<9;t++)
    assert.deepEqual(milestones.map(n=>streakBonus(n,t)),[0,1,0,3,5,7,10,0,11,12,13].map(x=>Math.min(x,t===8?1:t>5?3:Infinity)))
})
test('溢出在后续里程碑补发，晋级赛当局奖励发到新段，和负清空',()=>{
  const s=play(start(0,22,{streak:2}),'胜')
  assert.equal(s.reserve,3)
  assert.equal(play(s,'和').reserve,0)
  assert.equal(play(s,'负').reserve,0)
  const next=play(s,'胜胜')
  assert.equal(next.stars,7)
  assert.equal(next.reserve,2)
  assert.deepEqual(next.payouts,[3])
  assert.equal(play(start(5,23,{streak:19}),'胜').stars,4)
  assert.equal(play(start(7,51,{streak:18}),'胜胜').stars,2)
  assert.equal(play(start(0,23,{streak:4}),'胜').stars,3)
})
test('滚动 50 局限制补发，超额清掉，原奖励不受限，第 51 局释放首个名额',()=>{
  const s=start(3,22,{rounds:49,streak:14,payouts:[1,5,10,15,20]})
  const full=play(s,'胜')
  assert.equal(full.reserve,0)
  assert.ok(full.last!.details.includes('15 连胜 +10'))
  assert.equal(play({...s,rounds:50},'胜').reserve,1)
  assert.equal(play({...s,payouts:[]},'胜').reserve,5)
})
test('排位等待按 15、30、60 秒扩围',()=>{
  assert.deepEqual([0,14999,15000,29999,30000,59999,60000].map(matchRange),[0,0,1,1,2,2,8])
})
test('长连胜与混合赛果推演，检查保护、上限、记录长度和状态隔离',()=>{
  let s=initialRank(),seed=12
  for(let i=0;i<8000;i++){
    seed=(seed*16807)%2147483647
    const old=JSON.stringify(s)
    const next=settleRank(s,i<180?'胜':(['负','胜','和','负','胜'] as const)[seed%5]!)
    assert.equal(JSON.stringify(s),old)
    s=next
    assert.ok(s.stars>=0&&s.stars<=[23,23,23,23,23,23,50,51,Infinity][s.tier]!)
    assert.ok(s.payouts.length+s.reserve<=5&&s.reserve>=0)
    assert.equal(s.recent.length,Math.min(i+1,10))
    if(i===179)assert.equal(s.tier,8)
  }
})
