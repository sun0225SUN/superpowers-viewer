import path from 'node:path'

const SLUG_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,95}$/

export function isValidSlug(value: string): boolean {
  if (!value || value === '.' || value === '..') return false
  if (
    value.includes('..') ||
    value.includes('/') ||
    value.includes('\\') ||
    value.includes('\0')
  ) {
    return false
  }
  return SLUG_REGEX.test(value)
}

/**
 * Resolves a relative path strictly inside baseDir.
 * Blocks absolute paths, null bytes, ".." traversal, and sibling prefix bypasses.
 */
export function resolveSafePath(
  baseDir: string,
  relativePath: string,
): string | null {
  if (!relativePath || relativePath.includes('\0')) return null
  if (path.isAbsolute(relativePath)) return null
  // Normalize Windows-style separators as well
  const normalized = relativePath.replace(/\\/g, '/')
  const segments = normalized.split('/')
  if (segments.some((seg) => seg === '..' || seg === '')) {
    if (segments.some((seg) => seg === '..')) return null
  }

  const resolvedBase = path.resolve(baseDir)
  const resolvedTarget = path.resolve(resolvedBase, normalized)
  const rel = path.relative(resolvedBase, resolvedTarget)

  if (rel === '' || rel === '.') return resolvedBase
  if (rel.startsWith('..') || path.isAbsolute(rel)) return null
  return resolvedTarget
}
