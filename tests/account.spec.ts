import { expect, test, reloadSaved } from './fixture'
import { STORAGE_KEY, starterLibrary } from '../src/model'

test('a browser library stays local until imported, survives sign-out and syncs to a new tab', async ({ page, cloud, context }) => {
  await page.goto('/')
  const legacy = starterLibrary()
  legacy.decks[0].title = 'Old questions'
  legacy.results = [{ id: 'quiz-1', deckId: 'globe', deckTitle: 'Old questions', mode: 'quiz', total: 3, correct: 2, at: 123 }]
  const raw = JSON.stringify(legacy)
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [STORAGE_KEY, raw])
  await reloadSaved(page)
  await expect(page.getByText('Bring in your browser cards?')).toBeVisible()
  await page.getByRole('button', { name: 'Later' }).click()
  await reloadSaved(page)
  await expect(page.getByText('Bring in your browser cards?')).toBeHidden()
  expect(cloud.version).toBeNull()
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('button', { name: 'Import from browser' }).click()
  await expect(page.locator('header[data-sync="saved"]')).toBeVisible()
  expect(cloud.library).toEqual(legacy)
  const other = await context.newPage()
  await other.goto('/')
  await expect(other.getByRole('heading', { name: /Old questions/ })).toBeVisible()
  await context.route('https://accounts.google.com/**', route => route.abort())
  await other.getByRole('button', { name: 'Settings' }).click()
  await other.getByRole('button', { name: 'Sign out' }).click()
  for (const tab of [other, page]) {
    await expect(tab.getByText('Private library')).toBeVisible()
    await expect(tab.getByText('Old questions')).toHaveCount(0)
  }
  expect(await page.evaluate(key => localStorage.getItem(key), STORAGE_KEY)).toBe(raw)
})

test('failed saves can retry and a later conflict leaves both copies available', async ({ page, cloud }) => {
  await page.goto('/')
  await expect(page.locator('header[data-sync="saved"]')).toBeVisible()
  await page.route('**/api/library', route => route.fulfill({ status: 503 }), { times: 1 })
  await page.getByRole('button', { name: 'Star card', exact: true }).click()
  await page.getByRole('button', { name: 'Retry save' }).click()
  await expect(page.locator('header[data-sync="saved"]')).toBeVisible()
  expect(cloud.library.decks[0].cards[0].starred).toBe(true)
  cloud.version = '"from-phone"'
  await page.getByRole('button', { name: 'Unstar card', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Your library changed')
  await expect(page.getByRole('button', { name: 'Download a backup' })).toBeVisible()
  expect(cloud.library.decks[0].cards[0].starred).toBe(true)
  expect(await page.evaluate(key => localStorage.getItem(key), STORAGE_KEY)).toBeNull()
})

test('mobile login sends the Google credential to the server and waits for owner approval', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  let signedIn = false
  let denied = true
  let reads = 0
  await page.route('**/api/session', route => {
    if (route.request().method() === 'POST') {
      expect(route.request().postDataJSON()).toEqual({ credential: 'example' })
      if (denied) return route.fulfill({ status: 403 })
      signedIn = true
    }
    return route.fulfill({ json: signedIn ? { authenticated: true, email: 'owner@example.com' }
      : { authenticated: false, clientId: 'client', nonce: 'challenge' } })
  })
  await page.route('**/api/library', route => { reads++; return route.fallback() })
  await page.route('https://accounts.google.com/gsi/client', route => route.fulfill({
    contentType: 'application/javascript', body: `
    window.google = { accounts: { id: {
      initialize(options) {
        if (options.client_id !== 'client' || options.nonce !== 'challenge') throw Error('No challenge')
        this.options = options
      },
      renderButton(target) {
        const button = document.createElement('button')
        button.textContent = 'Test Google login'
        button.onclick = () => this.options.callback({credential:'example'})
        target.append(button)
      }
    } } }`,
  }))
  await page.goto('/')
  const button = page.getByRole('button', { name: 'Test Google login' })
  await button.click()
  await expect(page.getByRole('alert')).toContainText('doesn’t have access')
  expect(reads).toBe(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375)
  denied = false
  await button.click()
  await expect(page.getByRole('button', { name: 'Settings' })).toBeVisible()
  expect(reads).toBe(1)
})

test('a save interrupted by expiry can resume exactly, including removing a star', async ({ page, cloud }) => {
  cloud.library.decks[0].cards[0].starred = true
  await page.goto('/')
  const star = page.getByRole('button', { name: 'Unstar card', exact: true })
  await expect(star).toBeVisible()
  await page.route('**/api/library', route => route.fulfill({ status: 401 }), { times: 1 })
  await star.click()
  await page.getByRole('button', { name: 'Resume save' }).click()
  await expect(page.locator('header[data-sync="saved"]')).toBeVisible()
  expect(cloud.library.decks[0].cards[0].starred).toBe(false)
})

test('old local URL switches to localhost and only transfers its library on import', async ({ page, context, cloud, baseURL }) => {
  test.skip(baseURL !== 'http://localhost:5173', 'Development origin compatibility')
  const legacy = starterLibrary()
  legacy.decks[0].title = 'Saved on the IP address'
  const raw = JSON.stringify(legacy)
  await context.addInitScript(([key, text]) => {
    if (location.origin === 'http://127.0.0.1:5173' && location.pathname === '/') localStorage.setItem(key, text)
  }, [STORAGE_KEY, raw])
  await page.goto('http://127.0.0.1:5173/')
  await page.waitForURL('http://localhost:5173/')
  await expect(page.getByText('Bring in your browser cards?')).toBeVisible()
  expect(cloud.version).toBeNull()
  expect(await page.evaluate(key => localStorage.getItem(key), STORAGE_KEY)).toBeNull()
  await page.getByRole('button', { name: 'Import from browser' }).click()
  await expect(page.getByText('Browser library imported')).toBeVisible()
  expect(cloud.library).toEqual(legacy)
  const storage = await context.storageState()
  const ip = storage.origins.find(o => o.origin === 'http://127.0.0.1:5173')
  expect(ip?.localStorage.find(entry => entry.name === STORAGE_KEY)?.value).toBe(raw)
})
