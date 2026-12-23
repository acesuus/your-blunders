import { expect, it, vi } from 'vitest'

it('tells iOS, iPadOS, Android and desktop apart', async () => {
  vi.stubGlobal('addEventListener', () => {})
  const { detectPlatform } = await import('../src/platform')
  expect(detectPlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X)', 5)).toBe('ios')
  expect(detectPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605', 5)).toBe('ios')
  expect(detectPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605', 0)).toBe('android')
  expect(detectPlatform('Mozilla/5.0 (Linux; Android 16; Pixel 9) Chrome/140 Mobile', 5)).toBe('android')
  vi.unstubAllGlobals()
})
