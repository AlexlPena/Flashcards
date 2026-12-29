import { test as base, expect, type Page } from '@playwright/test'
import { parseBackup, starterLibrary, type Library } from '../src/model'

export { expect, type Locator, type Page } from '@playwright/test'
export type Cloud = { library: Library, version: string | null }

// Isolate each test's account. Reloads and tabs share the same in-memory library.
// A page-specific route can override this context fixture for error cases.
export const test = base.extend<{ cloud: Cloud }>({
  cloud: [async ({ context }, use) => {
    const cloud: Cloud = { library: starterLibrary(), version: null }
    let revision = 0
    let signedIn = true
    await context.route('**/api/**', async route => {
      const request = route.request()
      const path = new URL(request.url()).pathname
      const method = request.method()
      if (path === '/api/session') {
        if (method === 'DELETE') signedIn = false
        else if (method !== 'GET') return route.fulfill({ status: 405 })
        return route.fulfill({ json: signedIn
          ? { authenticated: true, email: 'owner@example.com' }
          : { authenticated: false, clientId: 'test-client', nonce: 'test-nonce' } })
      }
      if (path !== '/api/library') return route.fulfill({ status: 404 })
      if (!signedIn) return route.fulfill({ status: 401 })
      if (method === 'GET') return route.fulfill({ json: cloud })
      if (method !== 'PUT') return route.fulfill({ status: 405 })
      const body = request.postDataJSON() as Cloud
      if (body.version !== cloud.version) return route.fulfill({ status: 409 })
      cloud.library = parseBackup(JSON.stringify(body.library))
      cloud.version = '"v' + ++revision + '"'
      return route.fulfill({ json: { version: cloud.version } })
    })
    await use(cloud)
  }, { auto: true }],
})

export async function reloadSaved(page: Page) {
  if (await page.locator('header[data-sync="queued"]').count()) {
    await page.getByRole('button', { name: 'Save now' }).click()
  }
  await expect(page.locator('header[data-sync="saved"]')).toBeVisible()
  await page.reload()
  await expect(page.locator('header[data-sync="saved"]')).toBeVisible()
}
