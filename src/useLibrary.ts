import { useEffect, useRef, useState } from 'react'
import { loadLibrary, saveLibrary, starterLibrary, STORAGE_KEY, type Library } from './model'

// Do not replace malformed data just because someone opened the app.
function read() {
  try {
    return { library: loadLibrary(), blocked: false }
  } catch {
    return { library: starterLibrary(), blocked: true }
  }
}

export function useLibrary() {
  const [initial] = useState(read)
  const [library, setLibrary] = useState(initial.library)
  const [problem, setProblem] = useState<'read' | 'write' | 'conflict' | null>(initial.blocked ? 'read' : null)
  const ref = useRef(library)
  const locked = useRef(initial.blocked)
  const unsaved = useRef(false)

  useEffect(() => {
    function changed(e: StorageEvent) {
      if (e.key !== STORAGE_KEY && e.key !== null) return
      locked.current = true
      setProblem('conflict')
    }
    function warn(e: BeforeUnloadEvent) {
      if (unsaved.current) e.preventDefault()
    }
    window.addEventListener('storage', changed)
    window.addEventListener('beforeunload', warn)
    return () => {
      window.removeEventListener('storage', changed)
      window.removeEventListener('beforeunload', warn)
    }
  }, [])

  function update(change: (current: Library) => Library, replace = false) {
    const next = change(ref.current)
    ref.current = next
    setLibrary(next)
    unsaved.current = true
    if (locked.current && !replace) return
    try {
      saveLibrary(next)
      unsaved.current = false
      locked.current = false
      setProblem(null)
    } catch {
      setProblem('write')
    }
  }
  return { library, update, problem }
}
