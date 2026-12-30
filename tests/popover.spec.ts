import { describe, expect, it } from 'vitest'
import { popoverPosition } from '../src/client/ui.tsx'

describe('popoverPosition', () => {
  it('opens the dashboard model filter below its toolbar anchor', () => {
    const position = popoverPosition(
      { top: 96, bottom: 124, right: 520 },
      { width: 1200, height: 800 },
      { placement: 'bottom', width: 300 },
    )
    expect(position).toEqual({ left: 220, top: 132, maxHeight: 640 })
  })

  it('keeps the default placement above the anchor for the composer pill and sidebar card', () => {
    const position = popoverPosition(
      { top: 700, bottom: 728, right: 500 },
      { width: 1000, height: 800 },
      { width: 300 },
    )
    expect(position).toEqual({ left: 200, bottom: 108, maxHeight: 640 })
  })

  it('keeps a bottom-placed panel inside a narrow viewport near the bottom edge', () => {
    const position = popoverPosition(
      { top: 760, bottom: 790, right: 100 },
      { width: 320, height: 800 },
      { placement: 'bottom', width: 300 },
    )
    expect(position).toEqual({ left: 8, top: 672, maxHeight: 120 })
  })
})
