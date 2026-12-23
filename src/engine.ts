import { parseInfoScore, type Score } from './score'

export interface Evaluation {
  score: Score
  best: string
  /** The moves the engine expects next, starting with `best`. */
  line?: string[]
}

export interface Evaluator {
  evaluate(moves: string[], ms: number, urgent?: boolean): Promise<Evaluation>
}

interface Job {
  moves: string[]
  ms: number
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

  evaluate(moves: string[], ms: number, urgent = false): Promise<Evaluation> {
    return new Promise((resolve, reject) => {
      const job = { moves, ms, resolve, reject }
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
  }

  private async search({ moves, ms }: Job): Promise<Evaluation> {
    if (!this.worker) {
      this.worker = new Worker(new URL(import.meta.env.BASE_URL + ENGINE_FILE, document.baseURI))
      await this.command(['uci'], 'uciok', BOOT_TIMEOUT)
      await this.command(['isready'], 'readyok', BOOT_TIMEOUT)
    }
    let score: Score | null = null
    let expected: string[] = []
    const position = moves.length ? `position startpos moves ${moves.join(' ')}` : 'position startpos'
    const reply = await this.command([position, `go movetime ${ms}`], 'bestmove', ms + REPLY_GRACE, (line) => {
      const next = parseInfoScore(line)
      if (!next) return
      score = next
      expected = line.split(' pv ')[1]?.trim().split(' ') ?? []
    })
    const best = reply.split(' ')[1]
    if (!score || !best || best === '(none)') throw new Error('The chess engine gave no result.')
    return { score, best, line: expected }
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
