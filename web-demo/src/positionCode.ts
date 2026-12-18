// 自定义棋局和皮卡鱼共用 FEN。点 0 是黑方左上角 a9，点 89 是红方右下角 i0。
// FEN 表达盘面与轮次，不含棋子的历史身份。同类棋子按扫描顺序重新分配原始编号。
import { evaluate, opening, type Game, type Piece, type Side } from './game.ts'
import { inCheck, opposite, type Step } from './rules/movement.ts'
import { isPosition } from './coordinates.ts'

const letters={rook:'r',horse:'n',elephant:'b',advisor:'a',general:'k',cannon:'c',pawn:'p'}
export const draftKey='xiangqi.editor.v6'
export function toFen(game:Game){
  const rows=Array.from({length:10},()=>Array<string>(9).fill('.'))
  for(const p of game.pieces){
    const mark=letters[p.kind]
    rows[Math.floor(p.at/9)]![p.at%9]=p.side==='red'?mark.toUpperCase():mark
  }
  return rows.map(row=>row.join('').replace(/\.+/g,dots=>String(dots.length))).join('/')+
    (game.turn==='red'?' w':' b')+' - - 0 1'
}

export function parseFen(text:string):Game{
  if(typeof text!=='string'||text.length>150) throw Error('局面码无效')
  const parts=text.trim().split(/\s+/)
  const grid=parts[0]!.split('/')
  if(grid.length!==10 || !['w','r','b'].includes(parts[1]??'') ||
    (parts.length!==2 && !/^- - \d+ \d+$/.test(parts.slice(2).join(' ')))) throw Error('请检查十行棋盘和先手方')
  const pool=opening(),pieces:Piece[]=[]
  for(const [row,line] of grid.entries()){
    let x=0
    for(const letter of line){
      if(/^[1-9]$/.test(letter)){ x+=Number(letter); continue }
      const side=letter===letter.toLowerCase()?'black':'red'
      const kind=letter.toLowerCase().replace('h','n').replace('e','b')
      const i=pool.findIndex(p=>p.side===side && letters[p.kind]===kind)
      if(i<0||x>=9) throw Error('棋子数量超限或符号有误')
      pieces.push({...pool.splice(i,1)[0]!,at:row*9+x++})
    }
    if(x!==9) throw Error('每行必须有九个交叉点')
  }
  const pos:Game={turn:parts[1]==='b'?'black':'red',pieces}
  return pos
}

export function fromFen(text:string):Game{
  const pos=parseFen(text)
  validate(pos)
  return {...pos,...evaluate(pos)}
}

// 只允许普通棋规可用的局面进入引擎。无需证明整局一定可从开局逐手抵达。
function validate(pos:Game){
  for(const side of ['red','black'] as Side[]){
    const own=pos.pieces.filter(p=>p.side===side)
    if(!own.some(p=>p.kind==='general')) throw Error('红帅和黑将必须各有一枚')
    const files=new Set<number>()
    for(const p of own){
      const at=side==='red'?89-p.at:p.at
      const x=at%9,y=Math.floor(at/9)
      if(p.kind==='general'&&(x<3||x>5||y>2)) throw Error('将帅必须在九宫内')
      if(p.kind==='advisor'&&![3,5,13,21,23].includes(at)) throw Error('士仕须在九宫的斜线上')
      if(p.kind==='elephant'&&![2,6,18,22,26,38,42].includes(at)) throw Error('象相须在己方七个象位')
      if(p.kind==='pawn'&&y<5){
        if(y<3||x%2||files.has(x)) throw Error('未过河的兵卒位置或同路数量不合法')
        files.add(x)
      }
    }
  }
  if(inCheck(pos.pieces,opposite(pos.turn))) throw Error('将帅不能照面，非行棋方不能正被将军')
  if(evaluate(pos).end) throw Error('局面已结束，请保留可行棋的局面')
}

export function toUci(at:number){
  if(!isPosition(at)) throw Error('超出棋盘')
  return 'abcdefghi'[at%9]!+String(9-Math.floor(at/9))
}
export function fromUci(text:string):Step{
  if(!/^[a-i][0-9][a-i][0-9]$/.test(text)) throw Error('引擎未返回可用着法')
  const point=(i:number)=>(9-Number(text[i+1]))*9+text.charCodeAt(i)-97
  return {from:point(0),to:point(2)}
}
export const levels=['入门','进阶','挑战','高手','大师'] as const
export type Options={untimed?:boolean;difficulty?:number;fen?:string}
