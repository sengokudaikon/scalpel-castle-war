/** Turns a game picture into black text on white. Tooltip text is bright on a
 *  dark panel, so a bright pixel only counts where most pixels around it are
 *  dark. That drops nearly all of the game art behind and beside the tooltip. */

export interface Pixels {
  data: Uint8ClampedArray
  width: number
  height: number
}

export interface InkOptions {
  /** Half the side of the patch checked around a pixel. */
  reach: number
  /** Brightness under which a pixel is panel, not text. */
  dark: number
  /** Brightness at which a pixel starts to count as text. */
  bright: number
  /** Share of the patch that has to be dark. */
  share: number
}

export const INK: InkOptions = { reach: 14, dark: 80, bright: 130, share: 0.55 }

export function toInk({ data, width, height }: Pixels, o: InkOptions = INK): Pixels {
  const value = new Uint8Array(width * height)
  // Running count of dark pixels above and left of each point.
  const row = width + 1
  const sum = new Uint32Array(row * (height + 1))
  for (let y = 0; y < height; y++) {
    let line = 0
    for (let x = 0; x < width; x++) {
      const i = y * width + x
      // The brightest channel keeps gold and red text as strong as white text.
      const v = Math.max(data[i * 4]!, data[i * 4 + 1]!, data[i * 4 + 2]!)
      value[i] = v
      if (v < o.dark) line++
      sum[(y + 1) * row + x + 1] = sum[y * row + x + 1]! + line
    }
  }
  const out = new Uint8ClampedArray(width * height * 4).fill(255)
  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - o.reach)
    const y1 = Math.min(height, y + o.reach + 1)
    for (let x = 0; x < width; x++) {
      const v = value[y * width + x]!
      if (v < o.bright) continue
      const x0 = Math.max(0, x - o.reach)
      const x1 = Math.min(width, x + o.reach + 1)
      const dark = sum[y1 * row + x1]! - sum[y0 * row + x1]! - sum[y1 * row + x0]! + sum[y0 * row + x0]!
      if (dark < o.share * (x1 - x0) * (y1 - y0)) continue
      const i = (y * width + x) * 4
      out[i] = out[i + 1] = out[i + 2] = 255 - v
    }
  }
  return { data: out, width, height }
}
