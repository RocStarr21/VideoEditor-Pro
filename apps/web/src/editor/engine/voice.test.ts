import { describe, expect, it } from 'vitest'
import { clampPace, paceToFit, sampleOf } from './voice'

describe('paceToFit', () => {
  it('is the speed that makes a take fill the original time', () => {
    expect(paceToFit(12, 10)).toBeCloseTo(1.2)
    expect(paceToFit(8, 10)).toBeCloseTo(0.8)
  })
  it('leaves a take alone when it is within 3% of the time', () => {
    expect(paceToFit(10.2, 10)).toBe(1)
    expect(paceToFit(9.75, 10)).toBe(1)
    expect(paceToFit(10.4, 10)).toBeCloseTo(1.04)
  })
  it('is 1 when either length is unknown', () => {
    expect(paceToFit(0, 10)).toBe(1)
    expect(paceToFit(10, 0)).toBe(1)
    expect(paceToFit(Number.NaN, 10)).toBe(1)
  })
})

describe('clampPace', () => {
  it('keeps a pace inside the range that still sounds natural', () => {
    expect(clampPace(1.6, 0.8, 1.25)).toBe(1.25)
    expect(clampPace(0.5, 0.8, 1.25)).toBe(0.8)
    expect(clampPace(1.1, 0.8, 1.25)).toBe(1.1)
  })
})

describe('sampleOf', () => {
  it('returns a short script whole', () => {
    expect(sampleOf('  Hello   there.  ')).toBe('Hello there.')
  })
  it('cuts a long script at a sentence end', () => {
    const text = 'Something broke at home? Search by service, city and ZIP code. Explore local businesses and open a profile. Then call, or visit the business website.'
    expect(sampleOf(text, 80)).toBe('Something broke at home? Search by service, city and ZIP code.')
  })
  it('cuts at a word when there is no sentence end to use', () => {
    const out = sampleOf('word '.repeat(60), 50)
    expect(out.endsWith('…')).toBe(true)
    expect(out.length).toBeLessThanOrEqual(51)
  })
})
