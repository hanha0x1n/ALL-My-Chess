// 管理普通对局的选子、换选、取消、历史和悔棋。
// 页面只负责把点击交给这里，再按结果播放音效或弹出结算。
import { isPosition } from './coordinates.ts'
import { finished, forbiddenCheck, move, start, type Game } from './game.ts'

export interface Session {
  simulation?: boolean
  // 沙盘首手判断再将的依据，不参与悔棋和实战存档。
  prior?: Game
  history: Game[]
  selected: number | null
  needsSelection: boolean
}

// 每次重开产生独立棋子。第一份局面永远保留，因此步数是历史长度减一。
export function createSession(): Session {
  return { history: [start()], selected: null, needsSelection: false }
}

// 沙盘只带入当前棋局，保留循环计数。之后的每一步、选择与悔棋栈都独立。
export function sandbox(game: Game, prior?:Game): Session {
  const copy: Game = JSON.parse(JSON.stringify(game))
  return { simulation: true, prior, history: [copy], selected: null, needsSelection: false }
}

export function current(session: Session): Game {
  return session.history[session.history.length - 1]!
}

// 只存一个选中点。点击另一个己方棋子就替换它，不追加走子历史。
export function choose(session: Session, at: number) {
  const game = current(session)
  if (finished(game) || !isPosition(at)) return 'ignored'
  if (game.pieces.some(p => p.at === at && p.side === game.turn)) {
    session.needsSelection = false
    session.selected = session.selected === at ? null : at
    return session.selected === null ? 'cancelled' : 'selected'
  }
  if (session.selected === null) {
    session.needsSelection = true
    return 'ignored'
  }

  // 空点或对方棋子都是候选落点。只在成功生成新局面时换手和计步。
  const next = move(game, session.selected, at)
  if (!next) return forbiddenCheck(game, session.selected, at) ? 'long-check' : 'illegal'
  session.history.push(next)
  session.selected = null
  return 'moved'
}

export function canUndo(session: Session): boolean {
  return session.history.length > 1 && (session.simulation === true || !finished(current(session)))
}

// 恢复整份局面，连同被吃的棋子、行棋方和上一步提示一起恢复。
export function undo(session: Session): boolean {
  if (!canUndo(session)) return false
  session.history.pop()
  session.selected = null
  session.needsSelection = false
  return true
}
