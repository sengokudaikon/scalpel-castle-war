import { expect, it } from 'vitest'
import { toInk } from '../src/ink'

/** 80 x 40: a dark panel on the left, bright art on the right, one text pixel in each. */
function picture() {
  const width = 80
  const height = 40
  const data = new Uint8ClampedArray(width * height * 4)
  for (let i = 0; i < width * height; i++) data.fill(i % width < 40 ? 25 : 170, i * 4, i * 4 + 3)
  const put = (x: number, y: number, rgb: number[]) => data.set(rgb, (y * width + x) * 4)
  put(15, 20, [255, 60, 60])
  put(65, 20, [255, 255, 255])
  return { data, width, height }
}

it('keeps coloured text on a dark panel and drops bright art', () => {
  const p = picture()
  const out = toInk(p)
  const at = (x: number, y: number) => out.data[(y * p.width + x) * 4]
  expect(at(15, 20)).toBe(0)
  expect(at(16, 20)).toBe(255)
  expect(at(65, 20)).toBe(255)
  expect(at(70, 5)).toBe(255)
})
