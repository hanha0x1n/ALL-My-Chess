// 单人管理台通过独立连接访问同一账号库，所有变更和原因在同一个事务里落库。
import type {DatabaseSync} from 'node:sqlite'
import {randomBytes} from 'node:crypto'
import {makeKey,nickname} from './platform.ts'
import {initialRank,rankText,type Ladder} from '../src/ranking.ts'

function requireValue(ok:unknown,message:string):asserts ok{if(!ok)throw Error(message)}
const ladder=(data:unknown):Ladder=>typeof data==='string'?JSON.parse(data):initialRank()
export async function manage(db:DatabaseSync,input:Record<string,unknown>){
  const {op,id}=input
  if(op==='list'){
    const q=String(input.search??'').trim().toLowerCase().slice(0,64)
    const offset=Number(input.offset??0)
    requireValue(Number.isSafeInteger(offset)&&offset>=0,'页码错误')
    const rows=db.prepare(`SELECT u.id,u.name,u.login,u.wins,u.losses,u.draws,l.data,b.uid IS NOT NULL banned,
      (SELECT count(*) FROM sessions WHERE uid=u.id AND expires>?) sessions
      FROM users u LEFT JOIN ladder l ON l.uid=u.id LEFT JOIN bans b ON b.uid=u.id
      WHERE instr(u.login,?) OR instr(lower(u.name),?) OR u.id=? ORDER BY u.rowid DESC LIMIT 26 OFFSET ?`)
      .all(Date.now(),q,q,q,offset)
    const users=rows.slice(0,25).map(({data,...u})=>{
      const rank=ladder(data)
      return {...u,rank:rankText(rank),tier:rank.tier,stars:rank.stars,peak:rankText(rank.peak),streak:rank.streak}
    })
    const totals=db.prepare(`SELECT (SELECT count(*) FROM users) players,(SELECT count(*) FROM bans) banned,
      (SELECT count(*) FROM games) games`).get()
    return {users,more:rows.length>25,totals}
  }
  if(op==='log'){
    const offset=Number(input.offset??0)
    requireValue(Number.isSafeInteger(offset)&&offset>=0,'页码错误')
    return {events:db.prepare(`SELECT stamp,login,action,detail,reason FROM audit a JOIN users u ON a.uid=u.id
      ORDER BY a.id DESC LIMIT 25 OFFSET ?`).all(offset)}
  }
  requireValue(typeof id==='string','请先选择玩家')
  const reason=String(input.reason??'').trim()
  requireValue(reason.length>=2&&reason.length<=120,'操作原因须为 2 到 120 个字')
  let salt='',secret=''
  if(op==='password'){
    const pass=input.password
    requireValue(typeof pass==='string'&&pass.length>=8&&pass.length<=128&&pass===input.confirmation,'密码需为 8 至 128 位且两次相同')
    salt=randomBytes(16).toString('hex')
    secret=(await makeKey(pass,salt)).toString('hex')
  }
  db.exec('BEGIN IMMEDIATE')
  try{
    const row=db.prepare('SELECT name,data FROM users LEFT JOIN ladder ON uid=id WHERE id=?').get(id)
    requireValue(row,'该玩家不存在')
    let detail='',action=''
    if(op==='name'){
      const next=nickname(input.name)
      db.prepare('UPDATE users SET name=? WHERE id=?').run(next,id)
      action='更改昵称';detail=row.name+' → '+next
    }else if(op==='rank'){
      const {tier,stars}=input
      requireValue(typeof tier==='number'&&Number.isInteger(tier)&&tier>=0&&tier<=8,'段位无效')
      requireValue(typeof stars==='number'&&Number.isSafeInteger(stars)&&stars>=0&&
        (tier<6?stars<=23:tier===6?stars<=50:tier===7?stars<=51:true),'星数超出段位范围')
      const old=ladder(row.data)
      requireValue(old.tier===input.previousTier&&old.stars===input.previousStars,'段位有变化，请刷新再操作')
      const next:Ladder={...old,tier,stars,protected:true,qualifier:0,reserve:0,last:undefined}
      if(tier>old.peak.tier||tier===old.peak.tier&&stars>old.peak.stars)next.peak={tier,stars}
      db.prepare('INSERT OR REPLACE INTO ladder VALUES(?,?)').run(id,JSON.stringify(next))
      action='段位纠错';detail=rankText(old)+' → '+rankText(next)
    }else if(op==='unban'){
      requireValue(db.prepare('DELETE FROM bans WHERE uid=?').run(id).changes,'账号未被封禁')
      action='解封'
    }else{
      if(op==='ban'){
        requireValue(db.prepare('INSERT OR IGNORE INTO bans VALUES(?)').run(id).changes,'账号已封禁')
        action='封禁'
      }else if(op==='password'){
        db.prepare('UPDATE users SET salt=?,secret=? WHERE id=?').run(salt,secret,id)
        action='重置密码'
      }else if(op==='kick')action='强制下线'
      else throw Error('无效操作')
      const revoked=db.prepare('DELETE FROM sessions WHERE uid=?').run(id).changes
      detail='注销 '+revoked+' 个会话'
    }
    db.prepare('INSERT INTO audit(stamp,uid,action,detail,reason) VALUES(?,?,?,?,?)').run(Date.now(),id,action,detail,reason)
    db.exec('COMMIT')
    return {ok:true,action}
  }catch(e){db.exec('ROLLBACK');throw e}
}
