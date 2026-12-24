import { parseInfoScore, parseRank, type Score } from './score'

export interface Evaluation {
  score: Score
  best: string
  /** The moves the engine expects next, starting with `best`. */
  line?: string[]
  /** The best few moves, each with its score and what follows, when more than one was asked for. */
  top?: { score: Score; line: string[] }[]
}

export interface Evaluator {
  evaluate(moves: string[], ms: number, urgent?: boolean, count?: number): Promise<Evaluation>
}

interface Job {
  moves: string[]
  ms: number
  count: number
  resolve: (e: Evaluation) => void
  reject: (e: Error) => void
}

const ENGINE_FILE = 'engine/stockfish-19-lite-single.js'
const BOOT_TIMEOUT = 60_000
const REPLY_GRACE = 20_000

/**
 * One Stockfish worker shared by analysis and puzzles. Searches run one at a time and urgent jobs
 * (a move the user is waiting on) go first. The single-threaded build cannot read "stop" while it
 * searches, so callers use short searches and cancel between them.
 */
export class Engine implements Evaluator {
  private worker: Worker | null = null
  private queue: Job[] = []
  private busy = false
  /** How many lines the worker is set to report. */
  private reporting = 1

  evaluate(moves: string[], ms: number, urgent = false, count = 1): Promise<Evaluation> {
    return new Promise((resolve, reject) => {
      const job = { moves, ms, count, resolve, reject }
      if (urgent) this.queue.unshift(job)
      else this.queue.push(job)
      void this.drain()
    })
  }

  private async drain() {
    if (this.busy) return
    this.busy = true
    for (let job = this.queue.shift(); job; job = this.queue.shift()) {
      try {
        job.resolve(await this.search(job).catch(() => this.restartAndSearch(job)))
      } catch (error) {
        job.reject(error as Error)
      }
    }
    this.busy = false
  }

  /** Phones can kill or suspend a worker in the background, so retry once with a fresh one. */
  private restartAndSearch(job: Job) {
    this.shutdown()
    return this.search(job)
  }

  private shutdown() {
    this.worker?.terminate()
    this.worker = null
    this.reporting = 1
  }

  private async search({ moves, ms, count }: Job): Promise<Evaluation> {
    if (!this.worker) {
      this.worker = new Worker(new URL(import.meta.env.BASE_URL + ENGINE_FILE, document.baseURI))
      await this.command(['uci'], 'uciok', BOOT_TIMEOUT)
      await this.command(['isready'], 'readyok', BOOT_TIMEOUT)
    }
    const top: { score: Score; line: string[] }[] = []
    const position = moves.length ? `position startpos moves ${moves.join(' ')}` : 'position startpos'
    const setup = count === this.reporting ? [] : [`setoption name MultiPV value ${count}`]
    this.reporting = count
    const reply = await this.command([...setup, position, `go movetime ${ms}`], 'bestmove', ms + REPLY_GRACE, (line) => {
      const score = parseInfoScore(line)
      if (score) top[parseRank(line) - 1] = { score, line: line.split(' pv ')[1]?.trim().split(' ') ?? [] }
    })
    const best = reply.split(' ')[1]
    if (!top[0] || !best || best === '(none)') throw new Error('The chess engine gave no result.')
    return { ...top[0], best, ...(count > 1 && { top: top.filter(Boolean) }) }
  }

  private command(lines: string[], until: string, timeout: number, onLine?: (line: string) => void): Promise<string> {
    const worker = this.worker!
    return new Promise((resolve, reject) => {
      const finish = (error: Error | null, line = '') => {
        clearTimeout(timer)
        worker.onmessage = worker.onerror = null
        if (!error) return resolve(line)
        this.shutdown()
        reject(error)
      }
      const timer = setTimeout(() => finish(new Error('The chess engine stopped responding.')), timeout)
      worker.onerror = () => finish(new Error('The chess engine couldn’t start.'))
      worker.onmessage = (event: MessageEvent<unknown>) => {
        const line = String(event.data)
        if (line.startsWith(until)) finish(null, line)
        else onLine?.(line)
      }
      for (const line of lines) worker.postMessage(line)
    })
  }
}
