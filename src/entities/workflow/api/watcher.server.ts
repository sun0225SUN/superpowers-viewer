import fs from 'node:fs'
import path from 'node:path'
import { getWorkspaceDir } from './workspace-store.server'

export type WatchEventListener = (event: {
  type: 'change'
  timestamp: string
  path?: string
}) => void

/**
 * Watches ONLY the local workspace/projects directory (never external repos).
 */
export function subscribeWorkspaceChanges(
  listener: WatchEventListener,
): () => void {
  const projectsDir = path.join(getWorkspaceDir(), 'projects')
  try {
    fs.mkdirSync(projectsDir, { recursive: true })
  } catch {
    // Ignore if workspace directory cannot be created
  }

  let debounceTimer: ReturnType<typeof setTimeout> | null = null
  let lastPath: string | undefined

  const emit = (changedPath?: string) => {
    lastPath = changedPath ?? lastPath
    if (debounceTimer) clearTimeout(debounceTimer)
    debounceTimer = setTimeout(() => {
      listener({
        type: 'change',
        timestamp: new Date().toISOString(),
        path: lastPath,
      })
      lastPath = undefined
    }, 250)
  }

  let watcher: fs.FSWatcher | null = null
  try {
    watcher = fs.watch(
      projectsDir,
      { recursive: true },
      (_eventType, filename) => {
        emit(typeof filename === 'string' ? filename : undefined)
      },
    )
    watcher.on('error', () => {
      // Swallow watcher errors gracefully; heartbeat keeps SSE alive
    })
  } catch {
    watcher = null
  }

  return () => {
    if (debounceTimer) clearTimeout(debounceTimer)
    if (watcher) {
      try {
        watcher.close()
      } catch {
        // ignore
      }
    }
  }
}
