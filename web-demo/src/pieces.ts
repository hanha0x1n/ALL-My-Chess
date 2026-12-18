// 定义普通象棋的身份、阵营、种类和标准开局。每次开局生成一套新棋子。
// 这里管“棋子是谁、最初在哪”，走子由 game.ts 处理，贴图由 ChessPiece.vue 选择。
import { position, ROWS } from './coordinates.ts'

export type Side = 'red' | 'black'
export type PieceKind = 'rook' | 'horse' | 'elephant' | 'advisor' | 'general' | 'cannon' | 'pawn'

// 合成时两枚原子各有借步，剩下的一手可任选一种走法。
export type LoanKind='horse'|'rook'|'both'
export const loanName=(kind:LoanKind)=>kind==='horse'?'马':kind==='rook'?'車':'马車'

export interface Piece {
  // 创造模式额外能力。暗子仅为无身份的占位符，揭开时才分配身份。
  extra?: PieceKind
  sources?: [number,number]
  covered?: boolean
  veilId?: number        // 揭开后保留原暗子编号，让棋盘能把暗面移到终点再换字。
  shield?: number       // 剩余防护回合，首次抵挡时清空
  bomb?: number         // 自爆前剩余的己方行动次数
  lives?: number
  bond?: number         // 殉情跟踪另一枚棋子的编号，不跟踪落点
  loan?:{kind:LoanKind;turns:number} // 只在本方行动结束时扣次数
  checkAs?:LoanKind // 借步落地后，借来的将军线路保留到对方应将
  frozen?: number
  muted?: number
  readonly id: number    // 同一局内不变，哪怕两个炮长得一样，也能分别跟踪。
  readonly side: Side
  readonly kind: PieceKind  // 规则判断用种类，例如将与帅同为 general。
  readonly name: string     // 中文显示名，供选中提示和屏幕阅读器使用。
  readonly at: number       // 当前局面的交叉点编号，走子时在新局面中更新。
}

const names: Record<Side, Record<PieceKind, string>> = {
  black: { rook: '車', horse: '馬', elephant: '象', advisor: '士', general: '将', cannon: '砲', pawn: '卒' },
  red: { rook: '俥', horse: '傌', elephant: '相', advisor: '仕', general: '帅', cannon: '炮', pawn: '兵' },
}

// 每项依次为本方序号、种类、黑方视图中的行和列。显式指定序号，调整表格顺序也不会改身份。
// 黑方使用 0 至 15，红方沿用原演示的 16 至 31。红方只镜像行号，列保持不变。
const layout: readonly [number, PieceKind, number, number][] = [
  [0, 'rook', 0, 0], [1, 'horse', 0, 1], [2, 'elephant', 0, 2],
  [3, 'advisor', 0, 3], [4, 'general', 0, 4], [5, 'advisor', 0, 5],
  [6, 'elephant', 0, 6], [7, 'horse', 0, 7], [8, 'rook', 0, 8],
  [9, 'cannon', 2, 1], [10, 'cannon', 2, 7],
  [11, 'pawn', 3, 0], [12, 'pawn', 3, 2], [13, 'pawn', 3, 4],
  [14, 'pawn', 3, 6], [15, 'pawn', 3, 8],
]

export function opening(): Piece[] {
  const pieces: Piece[] = []
  for (const side of ['black', 'red'] as const) {
    const red = side === 'red'
    for (const [number, kind, row, column] of layout) {
      pieces.push({
        id: red ? number + 16 : number,
        side, kind, name: names[side][kind],
        at: position(red ? ROWS - 1 - row : row, column),
      })
    }
  }
  return pieces
}

// 只比较交换是否以小换大，不能代替将帅安全或判断有无合法回吃。
const tier = { general:4, rook:3, horse:2, cannon:2, advisor:1, elephant:1, pawn:1 }
export function tradesUp(attacker:Piece, target:Piece) {
  return (attacker.extra?3:tier[attacker.kind]) < (target.extra?3:tier[target.kind])
}
