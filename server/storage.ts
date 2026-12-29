import { BlobError, BlobPreconditionFailedError, get, put } from '@vercel/blob'
import { setTimeout as delay } from 'node:timers/promises'
import { parseBackup, starterLibrary, type Library } from '../src/model.ts'

export type LibraryStore = {
  read(): Promise<{ library: Library, version: string | null }>
  write(library: Library, version: string | null): Promise<string | null>
}

export function privateStore(token: string, owner: string): LibraryStore {
  const path = 'libraries/' + owner + '.json'
  const options = { token, access: 'private' as const }
  return {
    async read() {
      // Two devices can open the same blob within its uncached read limit.
      for (let attempt = 0; ; attempt++) {
        try {
          const blob = await get(path, { ...options, useCache: false })
          if (!blob) return { library: starterLibrary(), version: null }
          if (blob.statusCode !== 200) throw new Error('Unexpected storage response')
          const library = parseBackup(await new Response(blob.stream).text())
          // Compressed GETs can prefix the storage ETag with W/. The write
          // endpoint requires the original tag returned by put().
          return { library, version: blob.blob.etag.replace(/^W\//, '') }
        } catch (error) {
          if (attempt >= 2 || !(error instanceof BlobError && /429|rate limit/i.test(error.message))) throw error
          await delay(1100 * (attempt + 1))
        }
      }
    },

    async write(library, version) {
      try {
        // A missing version is create-only. Existing libraries need a matching ETag.
        const result = await put(path, JSON.stringify(library), {
          ...options, contentType: 'application/json', addRandomSuffix: false,
          ...(version === null ? { allowOverwrite: false } : { allowOverwrite: true, ifMatch: version }),
        })
        return result.etag
      } catch (error) {
        if (error instanceof BlobPreconditionFailedError ||
          (error instanceof BlobError && /already exists/i.test(error.message))) return null
        throw error
      }
    },
  }
}
