'use client'

import { FolderPlus, X } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { type FormEvent, useState } from 'react'
import {
  createProjectRequest,
  type WorkspaceProject,
} from '@/entities/workflow'
import { Button } from '@/shared/ui/button'

interface NewProjectDialogProps {
  open: boolean
  workspaceDir: string
  onClose: () => void
  onCreated: (project: WorkspaceProject) => void
}

export function NewProjectDialog({
  open,
  workspaceDir,
  onClose,
  onCreated,
}: NewProjectDialogProps) {
  const t = useTranslations('newProject')
  const [slug, setSlug] = useState('')
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [repoPath, setRepoPath] = useState('')
  const [defaultBranch, setDefaultBranch] = useState('')
  const [stagesInput, setStagesInput] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!open) return null

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    setSubmitting(true)
    try {
      const stages = stagesInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((key, idx) => ({ key, label: key, order: idx + 1 }))

      const project = await createProjectRequest({
        id: slug.trim(),
        name: name.trim() || slug.trim(),
        description: description.trim() || undefined,
        repoPath: repoPath.trim() || undefined,
        defaultBranch: defaultBranch.trim() || undefined,
        stages: stages.length > 0 ? stages : undefined,
      })
      setSlug('')
      setName('')
      setDescription('')
      setRepoPath('')
      setDefaultBranch('')
      setStagesInput('')
      onCreated(project)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create project')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      className='fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs'
      role='dialog'
      aria-modal='true'
      aria-labelledby='new-project-title'
    >
      <div className='border-border bg-card w-full max-w-lg rounded-xl border shadow-2xl'>
        <div className='border-border flex items-center justify-between border-b px-5 py-3.5'>
          <div className='flex items-center gap-2'>
            <FolderPlus className='text-primary size-4' />
            <h2
              id='new-project-title'
              className='text-foreground text-sm font-semibold'
            >
              {t('title')}
            </h2>
          </div>
          <button
            type='button'
            onClick={onClose}
            className='text-muted-foreground hover:bg-muted hover:text-foreground rounded-md p-1 transition-colors'
            aria-label={t('cancel')}
          >
            <X className='size-4' />
          </button>
        </div>

        <form onSubmit={handleSubmit} className='space-y-3.5 px-5 py-4'>
          <p className='text-muted-foreground text-xs leading-relaxed'>
            {t('description')}
          </p>
          <div className='border-border bg-muted/40 text-muted-foreground rounded-md border px-2.5 py-1.5 font-mono text-[11px]'>
            {workspaceDir}/projects/
          </div>

          <div className='grid grid-cols-1 gap-3 sm:grid-cols-2'>
            <label className='block space-y-1'>
              <span className='text-foreground text-xs font-medium'>
                {t('slugLabel')} *
              </span>
              <input
                required
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                placeholder={t('slugPlaceholder')}
                pattern='[a-zA-Z0-9][a-zA-Z0-9._-]{0,95}'
                className='border-input bg-background focus:border-ring w-full rounded-md border px-2.5 py-1.5 font-mono text-xs outline-none'
              />
            </label>
            <label className='block space-y-1'>
              <span className='text-foreground text-xs font-medium'>
                {t('nameLabel')}
              </span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t('namePlaceholder')}
                className='border-input bg-background focus:border-ring w-full rounded-md border px-2.5 py-1.5 text-xs outline-none'
              />
            </label>
          </div>

          <label className='block space-y-1'>
            <span className='text-foreground text-xs font-medium'>
              {t('descLabel')}
            </span>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t('descPlaceholder')}
              className='border-input bg-background focus:border-ring w-full rounded-md border px-2.5 py-1.5 text-xs outline-none'
            />
          </label>

          <div className='grid grid-cols-1 gap-3 sm:grid-cols-3'>
            <label className='block space-y-1 sm:col-span-2'>
              <span className='text-foreground text-xs font-medium'>
                {t('repoPathLabel')}
              </span>
              <input
                value={repoPath}
                onChange={(e) => setRepoPath(e.target.value)}
                placeholder={t('repoPathPlaceholder')}
                className='border-input bg-background focus:border-ring w-full rounded-md border px-2.5 py-1.5 font-mono text-xs outline-none'
              />
            </label>
            <label className='block space-y-1'>
              <span className='text-foreground text-xs font-medium'>
                {t('branchLabel')}
              </span>
              <input
                value={defaultBranch}
                onChange={(e) => setDefaultBranch(e.target.value)}
                placeholder={t('branchPlaceholder')}
                className='border-input bg-background focus:border-ring w-full rounded-md border px-2.5 py-1.5 font-mono text-xs outline-none'
              />
            </label>
          </div>

          <label className='block space-y-1'>
            <span className='text-foreground text-xs font-medium'>
              {t('stagesLabel')}
            </span>
            <input
              value={stagesInput}
              onChange={(e) => setStagesInput(e.target.value)}
              placeholder={t('stagesPlaceholder')}
              className='border-input bg-background focus:border-ring w-full rounded-md border px-2.5 py-1.5 font-mono text-xs outline-none'
            />
          </label>

          {error ? (
            <div className='rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-600 dark:text-red-400'>
              {error}
            </div>
          ) : null}

          <div className='flex items-center justify-end gap-2 pt-2'>
            <Button type='button' variant='ghost' size='sm' onClick={onClose}>
              {t('cancel')}
            </Button>
            <Button
              type='submit'
              size='sm'
              disabled={submitting || !slug.trim()}
            >
              {submitting ? t('creating') : t('create')}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}
