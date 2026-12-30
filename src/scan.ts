/** "Show on map": one screen capture per key press, read on this computer. */

import type { GameCapture, ScalpelPluginContext } from '@scalpelpoe/plugin-sdk'
import { createWorker, PSM, type Worker } from 'tesseract.js'
import { toInk } from './ink'

/** Tooltip text reads best with the game scaled to about this height. */
export const OCR_HEIGHT = 1300
/** Free the text reader's memory when it hasn't been used for a while. */
const IDLE_MS = 5 * 60_000
/** The first start downloads about 10 MB. */
const START_MS = 90_000

let worker: Promise<Worker> | null = null
let idle: ReturnType<typeof setTimeout> | undefined

function reader(): Promise<Worker> {
  if (worker) return worker
  const starting = startReader()
  worker = starting
  starting.catch(() => {
    if (worker === starting) worker = null
  })
  return starting
}

/** tesseract.js never settles when its language file fails to load, and only
 *  tells `errorHandler`. */
function startReader(): Promise<Worker> {
  return new Promise((resolve, reject) => {
    let over = false
    const fail = (err: unknown) => {
      over = true
      clearTimeout(late)
      reject(err instanceof Error ? err : new Error(String(err)))
    }
    const late = setTimeout(() => fail('The text reader took too long to start'), START_MS)
    createWorker('eng', 1, { errorHandler: fail })
      .then(async (w) => {
        if (over) return void w.terminate()
        await w.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT, user_defined_dpi: '300' })
        clearTimeout(late)
        resolve(w)
      })
      .catch(fail)
  })
}

export function stopReader(): void {
  clearTimeout(idle)
  void worker?.then((w) => w.terminate()).catch(() => undefined)
  worker = null
}

function toCanvas(frame: GameCapture): HTMLCanvasElement {
  const full = document.createElement('canvas')
  full.width = frame.width
  full.height = frame.height
  full
    .getContext('2d')!
    .putImageData(new ImageData(frame.pixels as Uint8ClampedArray<ArrayBuffer>, frame.width, frame.height), 0, 0)
  const scaled = document.createElement('canvas')
  scaled.width = Math.round((frame.width * OCR_HEIGHT) / frame.height)
  scaled.height = OCR_HEIGHT
  const g = scaled.getContext('2d', { willReadFrequently: true })!
  g.imageSmoothingQuality = 'high'
  g.drawImage(full, 0, 0, scaled.width, scaled.height)
  const image = g.getImageData(0, 0, scaled.width, scaled.height)
  image.data.set(toInk(image).data)
  g.putImageData(image, 0, 0)
  return scaled
}

/** Text on the game screen, or null when the game isn't in front. */
export async function readScreen(ctx: ScalpelPluginContext, delay: number): Promise<string | null> {
  // After the radial menu closes, the game needs a moment to show the tooltip again.
  await new Promise((done) => setTimeout(done, delay))
  const frame = await ctx.captureGameWindow()
  if (!frame) return null
  clearTimeout(idle)
  try {
    const { data } = await (await reader()).recognize(toCanvas(frame))
    return data.text
  } finally {
    idle = setTimeout(stopReader, IDLE_MS)
  }
}
