import { expect, test, type Locator } from '@playwright/test'

async function checkTurn(flipper: Locator, finalDirection: 1 | -1) {
  const turn = await flipper.evaluate(el => {
    const animation = el.getAnimations().find(a => a instanceof CSSTransition && a.transitionProperty === 'transform')
    if (!animation?.effect) throw new Error('Expected a transform transition on the full card')
    const duration = Number(animation.effect.getComputedTiming().duration)
    const matrix = () => new DOMMatrixReadOnly(getComputedStyle(el).transform)

    // Sample the transition itself so the assertions don't depend on frame timing.
    animation.pause()
    const depth = [0.25, 0.5, 0.75].map(fraction => {
      animation.currentTime = duration * fraction
      return Math.abs(matrix().m13)
    })
    animation.finish()
    return { duration, depth: Math.max(...depth), direction: matrix().m11 }
  })
  expect(turn.duration).toBeGreaterThanOrEqual(350)
  expect(turn.depth).toBeGreaterThan(0.65)
  expect(turn.direction).toBeCloseTo(finalDirection)
}

test('the full card rotates in 3D on click and turns back with Space', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/')
  const flipper = page.locator('.stack .flipper')
  await expect(flipper).toHaveCSS('transform-style', 'preserve-3d')
  const sides = flipper.locator('.scene')
  await expect(sides).toHaveCount(2)
  for (const side of await sides.all()) await expect(side).toHaveCSS('backface-visibility', 'hidden')

  await page.getByRole('button', { name: /Japan.*Flip card/ }).click()
  await checkTurn(flipper, -1)
  await expect(page.getByRole('button', { name: 'Tokyo. Flip card' })).toBeVisible()
  await page.keyboard.press('Space')
  await checkTurn(flipper, 1)
  await expect(page.getByRole('button', { name: /Japan.*Flip card/ })).toBeVisible()
})

test('changing cards resets the turn and reduced motion skips it', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/')
  const flipper = page.locator('.stack .flipper')
  const isTurning = () => flipper.evaluate(el => el.getAnimations().some(a => a instanceof CSSTransition && a.transitionProperty === 'transform'))
  await page.getByRole('button', { name: /Japan.*Flip card/ }).click()
  await checkTurn(flipper, -1)
  await page.getByRole('button', { name: 'Next card' }).click()
  await expect(page.getByRole('button', { name: /France.*Flip card/ })).toBeVisible()
  expect(await isTurning()).toBe(false)

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.keyboard.press('Space')
  await expect(page.getByRole('button', { name: 'Paris. Flip card' })).toBeVisible()
  expect(await isTurning()).toBe(false)
})
