import type { ScalpelPluginContext } from '@scalpelpoe/plugin-sdk'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { readScreen } from '../src/scan'

type Options = { errorHandler?: (err: unknown) => void }
const start = vi.hoisted(() => ({ worker: (_: Options): Promise<unknown> => new Promise(() => undefined) }))
vi.mock('tesseract.js', () => ({
  PSM: {},
  createWorker: (_langs: string, _oem: number, options: Options = {}) => start.worker(options),
}))

const ctx = { captureGameWindow: async () => ({}) } as unknown as ScalpelPluginContext

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

it('gives up when the language file fails, and starts afresh the next time', async () => {
  // tesseract.js never settles its promise in this case.
  start.worker = ({ errorHandler }) => {
    errorHandler?.('Network error')
    return new Promise(() => undefined)
  }
  const failed = expect(readScreen(ctx, 0)).rejects.toThrow('Network error')
  await vi.advanceTimersByTimeAsync(1)
  await failed

  const again = vi.fn(async () => {
    throw new Error('second start')
  })
  start.worker = again
  const second = expect(readScreen(ctx, 0)).rejects.toThrow('second start')
  await vi.advanceTimersByTimeAsync(1)
  await second
  expect(again).toHaveBeenCalledOnce()
})

it('gives up on a start that never ends, and stops a reader that turns up late', async () => {
  const terminate = vi.fn(async () => undefined)
  let arrive = (_: unknown) => undefined as void
  start.worker = () => new Promise((resolve) => (arrive = resolve))
  const failed = expect(readScreen(ctx, 0)).rejects.toThrow('too long')
  await vi.advanceTimersByTimeAsync(120_000)
  await failed
  arrive({ setParameters: async () => undefined, terminate })
  await vi.advanceTimersByTimeAsync(1)
  expect(terminate).toHaveBeenCalledOnce()
})
