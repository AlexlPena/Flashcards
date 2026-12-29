import { expect, reloadSaved, test } from './fixture'

for (const touch of [false, true]) {
  test.describe(touch ? 'Phone touch' : 'Mouse', () => {
    test.use(touch ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : {})

    test('the card tracks the pointer, previews both directions and snaps back after a short pull', async ({ page }) => {
      await page.goto('/')
      const face = page.locator('.stack .face')
      const dragging = page.locator('.stack .dragging')
      const preview = page.locator('.stack .under-card')
      await expect(face).toHaveAccessibleName(/Japan.*Flip card/)
      const box = (await face.boundingBox())!
      const x = box.x + box.width / 2
      const y = box.y + box.height / 2
      const session = touch ? await page.context().newCDPSession(page) : null

      async function pull(distance: number, before: string, after: string) {
        if (session) {
          await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
        } else {
          await page.mouse.move(x, y)
          await page.mouse.down()
        }

        // Observe two positions before release. A swipe detected only on release would fail.
        for (const dx of [distance / 2, distance]) {
          if (session) {
            await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx, y }] })
          } else {
            await page.mouse.move(x + dx, y, { steps: 3 })
          }
          await expect.poll(async () => {
            const rect = await dragging.boundingBox()
            return rect ? Math.abs(rect.x + rect.width / 2 - (x + dx)) : Infinity
          }).toBeLessThan(12)
        }
        await expect(face).toHaveAccessibleName(new RegExp(before))
        await expect(preview).toContainText(after)
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)

        if (session) await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
        else await page.mouse.up()
        await expect(dragging).toHaveCount(0)
        await expect(preview).toHaveCount(0)
        await expect(page.locator('.departing')).toHaveCount(0)
      }

      await pull(-box.width * .35, 'Japan', 'France')
      await expect(face).toHaveAccessibleName(/France.*Flip card/)
      await pull(box.width * .35, 'France', 'Japan')
      await expect(face).toHaveAccessibleName(/Japan.*Flip card/)
      await pull(-35, 'Japan', 'France')
      await expect(face).toHaveAccessibleName(/Japan.*Flip card/)
      if (touch) await face.tap()
      else await face.click()
      await expect(face).toHaveAccessibleName('Tokyo. Flip card')
    })
  })
}

test('changing direction updates the preview and Escape cancels without flipping', async ({ page }) => {
  await page.goto('/')
  const face = page.locator('.face')
  const box = (await face.boundingBox())!
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x - 200, y + 48, { steps: 5 })
  await expect(page.locator('.under-card')).toContainText('France')
  await page.mouse.move(x + 175, y - 25, { steps: 5 })
  await expect(page.locator('.under-card')).toContainText('Morocco')
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(page.locator('.dragging')).toHaveCount(0)
  await expect(face).toHaveAccessibleName(/Japan.*Flip card/)
  await reloadSaved(page)
  await expect(face).toHaveAccessibleName(/Japan.*Flip card/)
})

test.describe('Phone scrolling and cancellation', () => {
  test.use({ viewport: { width: 375, height: 580 }, hasTouch: true, isMobile: true })

  test('interrupted swipes and vertical scrolling keep the same card', async ({ page }) => {
    await page.goto('/')
    const face = page.locator('.face')
    await expect(face).toBeVisible()
    const session = await page.context().newCDPSession(page)
    const send = (type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel', x?: number, y?: number) =>
      session.send('Input.dispatchTouchEvent', { type, touchPoints: x && y ? [{ x, y }] : [] })

    await send('touchStart', 220, 435)
    await send('touchMove', 100, 430)
    await expect(page.locator('.dragging')).toBeVisible()
    await send('touchCancel')
    await expect(page.locator('.dragging')).toHaveCount(0)
    await expect(face).toHaveAccessibleName(/Japan.*Flip card/)

    await send('touchStart', 200, 465)
    for (const y of [440, 400, 360, 310]) await send('touchMove', 205, y)
    await send('touchEnd')
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(20)
    await expect(page.locator('.dragging, .departing')).toHaveCount(0)
    await expect(face).toHaveAccessibleName(/Japan.*Flip card/)
  })
})
