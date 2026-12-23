'use client'

import { FolderPlus } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { type FormEvent, useState } from 'react'
import {
  createProjectRequest,
  type WorkspaceProject,
} from '@/entities/workflow'
import { Alert, AlertDescription } from '@/shared/ui/alert'
import { Button } from '@/shared/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/ui/dialog'
import { Field, FieldGroup, FieldLabel } from '@/shared/ui/field'
import { Input } from '@/shared/ui/input'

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
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
    >
      <DialogContent className='max-h-[90svh] overflow-y-auto sm:max-w-xl'>
        <DialogHeader>
          <DialogTitle className='flex items-center gap-2'>
            <FolderPlus size={17} />
            {t('title')}
          </DialogTitle>
          <DialogDescription>{t.raw('description')}</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className='flex flex-col gap-5'>
          <FieldGroup className='gap-4'>
            <div className='border-border bg-muted/40 text-muted-foreground rounded-md border px-2.5 py-1.5 font-mono text-[11px] break-all'>
              {workspaceDir}/projects/
            </div>

            <div className='grid grid-cols-1 gap-3 sm:grid-cols-2'>
              <Field>
                <FieldLabel htmlFor='project-slug'>
                  {t('slugLabel')} *
                </FieldLabel>
                <Input
                  id='project-slug'
                  required
                  value={slug}
                  onChange={(e) => setSlug(e.target.value)}
                  placeholder={t('slugPlaceholder')}
                  pattern='[a-zA-Z0-9][a-zA-Z0-9._\-]{0,95}'
                />
              </Field>
              <Field>
                <FieldLabel htmlFor='project-name'>{t('nameLabel')}</FieldLabel>
                <Input
                  id='project-name'
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={t('namePlaceholder')}
                />
              </Field>
            </div>

            <Field>
              <FieldLabel htmlFor='project-desc'>{t('descLabel')}</FieldLabel>
              <Input
                id='project-desc'
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={t('descPlaceholder')}
              />
            </Field>

            <div className='grid grid-cols-1 gap-3 sm:grid-cols-3'>
              <Field className='sm:col-span-2'>
                <FieldLabel htmlFor='project-repoPath'>
                  {t('repoPathLabel')}
                </FieldLabel>
                <Input
                  id='project-repoPath'
                  value={repoPath}
                  onChange={(e) => setRepoPath(e.target.value)}
                  placeholder={t('repoPathPlaceholder')}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor='project-branch'>
                  {t('branchLabel')}
                </FieldLabel>
                <Input
                  id='project-branch'
                  value={defaultBranch}
                  onChange={(e) => setDefaultBranch(e.target.value)}
                  placeholder={t('branchPlaceholder')}
                />
              </Field>
            </div>

            <Field>
              <FieldLabel htmlFor='project-stages'>
                {t('stagesLabel')}
              </FieldLabel>
              <Input
                id='project-stages'
                value={stagesInput}
                onChange={(e) => setStagesInput(e.target.value)}
                placeholder={t('stagesPlaceholder')}
              />
            </Field>
          </FieldGroup>
          {error && (
            <Alert variant='destructive'>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          <DialogFooter>
            {' '}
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
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
