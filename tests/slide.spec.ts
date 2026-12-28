import { expect, test, type Page } from '@playwright/test'

async function checkSlide(page: Page, direction: -1 | 1, outgoing: RegExp, incoming: RegExp) {
  const departing = page.locator('.stack .departing')
  const travel = await departing.evaluate(el => {
    const slide = el.getAnimations().find(a => a instanceof CSSAnimation)
    if (!slide?.effect) throw new Error('Expected a card slide')
    slide.pause()
    const duration = Number(slide.effect.getComputedTiming().duration)
    // Inspect an actual intermediate frame without relying on wall-clock timing.
    slide.currentTime = 0
    const start = el.getBoundingClientRect()
    slide.currentTime = duration * 0.45
    const midway = el.getBoundingClientRect()
    return (midway.x - start.x) / start.width
  })
  expect(direction * travel).toBeGreaterThan(0.1)
  await expect(departing).toHaveAttribute('aria-hidden', 'true')
  await expect(departing).toHaveJSProperty('inert', true)
  // An outgoing answer is already facing the viewer, so it must not inherit the 3D back rotation.
  await expect(departing.locator('.scene')).toHaveCSS('transform', 'none')
  await expect(departing.locator('.face-copy')).toHaveText(outgoing)
  await expect(page.getByRole('button', { name: incoming })).toBeVisible()
  await departing.evaluate(el => el.getAnimations().forEach(a => a.finish()))
  await expect(departing).toHaveCount(0)
}

test('Next slides the revealed answer left and Previous slides the question right', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/')
  await page.getByRole('button', { name: /Japan.*Flip card/ }).click()
  await page.locator('.flipper').evaluate(el => el.getAnimations().forEach(a => a.finish()))
  await page.getByRole('button', { name: 'Next card' }).click()
  await checkSlide(page, -1, /^Tokyo$/, /France.*Flip card/)
  await page.keyboard.press('ArrowLeft')
  await checkSlide(page, 1, /capital of France/, /Japan.*Flip card/)
})

test('fast changes settle on the right card and reduced motion skips the slide', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/')
  await expect(page.locator('.face')).toBeVisible()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('button', { name: /Canada.*Flip card/ })).toBeVisible()
  await expect(page.locator('.departing')).toHaveCount(0)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.keyboard.press('ArrowLeft')
  await expect(page.getByRole('button', { name: /France.*Flip card/ })).toBeVisible()
  expect(await page.locator('.departing').count()).toBe(0)
})
