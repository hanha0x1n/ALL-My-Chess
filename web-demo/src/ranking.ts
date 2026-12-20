// 普通慢棋排位。服务端按终局调用一次，界面只展示裁判发回的结果。
// 小段把 0～5 星当作六个独立位置，Ⅳ 0 星为 0，Ⅰ 5 星为 23。
export const tiers = ['黑铁','黄铜','白银','黄金','翡翠','钻石','大师','宗师','王者'] as const
const divisions = ['Ⅳ','Ⅲ','Ⅱ','Ⅰ']
export type Outcome = '胜'|'和'|'负'
export type Standing = {tier:number; stars:number}
export type RankResult = {before:string; after:string; outcome:Outcome; details:string[]}
export type Ladder = Standing & {
  peak:Standing; streak:number; best:number; defeats:number
  protected:boolean; qualifier:number; reserve:number
  rounds:number; payouts:number[]; recent:Outcome[]; last?:RankResult
}

export function initialRank():Ladder {
  return {tier:0,stars:0,peak:{tier:0,stars:0},streak:0,best:0,defeats:0,
    protected:true,qualifier:0,reserve:0,rounds:0,payouts:[],recent:[]}
}
export function rankName(s:Standing){
  return tiers[s.tier]!+(s.tier<6?divisions[Math.floor(s.stars/6)]!:'')
}
export function displayStars(s:Standing){return s.tier<6?s.stars%6:s.stars}
export function rankText(s:Standing){return rankName(s)+' '+displayStars(s)+' 星'}
export function qualifying(s:Standing){
  return s.tier<6?s.stars===23:s.tier===6?s.stars===50:s.tier===7&&s.stars===51
}
export function goal(s:Ladder){
  if(!qualifying(s))return ''
  return '晋级'+tiers[s.tier+1]+' · '+(s.tier<4?'胜或和即可':s.tier<6?'需获胜':'连胜 '+s.qualifier+'/2')
}
export function streakBonus(n:number,tier:number){
  const reward= n===3?1:n===5?3:n===8?5:n===10?7:n>=15&&n%5===0?10+(n-15)/5:0
  return Math.min(reward,tier===8?1:tier>=6?3:Infinity)
}
export function matchRange(ms:number){return ms<15000?0:ms<30000?1:ms<60000?2:8}

// 在晋级线截住本局收益。已用的补发名额占用滚动窗口，不能把多出的星留到下一窗口。
function gain(s:Ladder,amount:number,notes:string[]){
  const limit=s.tier<6?23:s.tier===6?50:s.tier===7?51:Infinity
  const excess=Math.max(0,s.stars+amount-limit)
  s.stars+=amount-excess
  if(!excess)return
  const saved=Math.min(excess,5-s.payouts.length-s.reserve)
  s.reserve+=saved
  if(saved)notes.push('暂存 '+saved+' 星')
  if(saved<excess)notes.push('超额清除 '+(excess-saved)+' 星')
}
function winBonus(s:Ladder,notes:string[],count=s.streak,tier=s.tier){
  const reward=streakBonus(count,tier)
  if(!reward)return 0
  notes.push(count+' 连胜 +'+reward)
  if(!s.reserve)return reward
  s.reserve--
  s.payouts.push(s.rounds)
  notes.push('溢出补发 +1')
  return reward+1
}
function lose(s:Ladder,notes:string[]){
  const t=s.tier
  const interval=t===0?3:t===1?2:1
  if(s.defeats%interval){notes.push('连负 '+s.defeats%interval+'/'+interval+'，免扣');return}
  if(s.stars===0){
    if(t<=3){notes.push('大段保护');return}
    if(t<=5&&s.protected){s.protected=false;notes.push('已用掉段保护');return}
    s.tier--
    s.stars=t<=6?23:t===7?49:50
    s.protected=true
    notes.push('掉段')
    return
  }
  const cost=t===8&&s.stars>=100?3:t===8&&s.stars>=50?2:1
  s.stars-=cost
  notes.push('负局 −'+cost)
}

// 晋级赛不发基础胜星。高段的首胜里程碑延迟到晋级成功时一起结算。
export function settleRank(prev:Ladder,outcome:Outcome):Ladder {
  const s:Ladder={...prev,rounds:prev.rounds+1,
    payouts:prev.payouts.filter(n=>prev.rounds+1-n<50),recent:[outcome,...prev.recent].slice(0,10)}
  const notes:string[]=[]
  const win=outcome==='胜',draw=outcome==='和'
  s.streak=win?prev.streak+1:0
  s.defeats=outcome==='负'?prev.defeats+1:0
  s.best=Math.max(prev.best,s.streak)
  if(!win&&s.reserve){notes.push('连胜中断，清除 '+s.reserve+' 星');s.reserve=0}
  if(qualifying(prev)){
    if(s.tier>=6&&draw){
      s.qualifier=0
      notes.push('和棋，晋级连胜归零')
    }else if(!win&&!(s.tier<4&&draw)){
      s.stars--
      s.qualifier=0
      s.defeats=0
      notes.push('晋级失败 −1')
    }else if(s.tier>=6&&!s.qualifier){
      s.qualifier=1
      notes.push('晋级首胜，还需一胜')
    }else{
      // 晋级赛奖励按新段封顶，避免将钻石的高额奖励带入大师。
      let bonus=0
      if(win){
        if(s.qualifier)bonus+=winBonus(s,notes,s.streak-1,s.tier+1)
        bonus+=winBonus(s,notes,s.streak,s.tier+1)
      }
      s.qualifier=0
      s.tier++
      s.stars=s.tier>=6?1:0
      s.protected=true
      notes.unshift(draw?'和棋晋级':'晋级成功')
      gain(s,bonus,notes)
    }
  }else if(win){
    const base=s.tier<2?3:s.tier===2?2:1
    notes.push('胜局 +'+base)
    gain(s,base+winBonus(s,notes),notes)
  }else if(draw)notes.push('和棋，星数不变')
  else lose(s,notes)

  if(!s.protected&&s.stars>=3){s.protected=true;notes.push('恢复掉段保护')}
  if(s.tier>s.peak.tier||s.tier===s.peak.tier&&s.stars>s.peak.stars)s.peak={tier:s.tier,stars:s.stars}
  s.last={before:rankText(prev),after:rankText(s),outcome,details:notes}
  return s
}
