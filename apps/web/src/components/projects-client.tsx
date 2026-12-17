'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ExternalLink, Folder, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { apiFetch, errorMessage } from '@/lib/api-client';
import { formatPercent, formatRelative } from '@/lib/utils';
import type { ProjectSummaryDTO, UserDTO } from '@/lib/types';
import { ConfirmDialog, Dialog } from './dialog';
import { PageShell } from './page-shell';
import { DemoBadge } from './status-badge';
import { useToast } from './toast';
import { Button, Field, Input, Select, Textarea } from './ui';

interface Props {
  user: UserDTO;
  projects: ProjectSummaryDTO[];
}

interface ProjectPayload {
  project: ProjectSummaryDTO;
}

export function ProjectsClient({ user, projects: initial }: Props) {
  const router = useRouter();
  const { toast } = useToast();
  const [projects, setProjects] = useState(initial);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'demo' | 'mine'>('all');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<ProjectSummaryDTO | null>(null);
  const [name, setName] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [description, setDescription] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<ProjectSummaryDTO | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  const shellProjects = projects.map((project) => ({ id: project.id, name: project.name, isDemo: project.isDemo }));

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return projects.filter((project) => {
      if (filter === 'demo' && !project.isDemo) return false;
      if (filter === 'mine' && project.isDemo) return false;
      if (!q) return true;
      return (
        project.name.toLowerCase().includes(q) ||
        project.description.toLowerCase().includes(q) ||
        project.baseUrl.toLowerCase().includes(q)
      );
    });
  }, [projects, query, filter]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setBaseUrl('');
    setDescription('');
    setFormError(null);
    setDialogOpen(true);
  };

  const openEdit = (project: ProjectSummaryDTO) => {
    setEditing(project);
    setName(project.name);
    setBaseUrl(project.baseUrl);
    setDescription(project.description);
    setFormError(null);
    setDialogOpen(true);
  };

  const submit = async () => {
    setFormError(null);
    if (!name.trim()) return setFormError('Project name is required.');
    if (!/^https?:\/\/[^\s]+$/i.test(baseUrl.trim())) return setFormError('Base URL must start with http:// or https://.');
    setSaving(true);
    try {
      if (editing) {
        const result = await apiFetch<ProjectPayload>(`/api/projects/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ name: name.trim(), baseUrl: baseUrl.trim(), description: description.trim() }),
        });
        setProjects((current) => current.map((item) => (item.id === editing.id ? result.project : item)));
        toast({ title: 'Project updated', variant: 'success' });
      } else {
        const result = await apiFetch<ProjectPayload>('/api/projects', {
          method: 'POST',
          body: JSON.stringify({ name: name.trim(), baseUrl: baseUrl.trim(), description: description.trim() }),
        });
        setProjects((current) => [result.project, ...current]);
        toast({ title: 'Project created', description: 'Add a journey to start verifying it.', variant: 'success' });
      }
      setDialogOpen(false);
      router.refresh();
    } catch (error) {
      setFormError(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    setDeleteLoading(true);
    try {
      await apiFetch(`/api/projects/${deleting.id}`, { method: 'DELETE' });
      setProjects((current) => current.filter((item) => item.id !== deleting.id));
      toast({ title: 'Project deleted', description: 'Its journeys, executions and stored evidence were removed.', variant: 'success' });
      setDeleting(null);
      router.refresh();
    } catch (error) {
      toast({ title: 'Could not delete project', description: errorMessage(error), variant: 'error' });
    } finally {
      setDeleteLoading(false);
    }
  };

  return (
    <PageShell
      user={user}
      projects={shellProjects}
      breadcrumbs={[{ label: 'Projects' }]}
      title="Projects"
      description="A project groups journeys that share a base URL and a set of allowed origins. Every project belongs to exactly one account."
      actions={
        <Button variant="primary" onClick={openCreate} data-testid="new-project-button">
          <Plus aria-hidden="true" className="h-4 w-4" />
          New project
        </Button>
      }
    >
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative max-w-sm flex-1">
          <Search aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
          <label htmlFor="project-search" className="sr-only">
            Search projects
          </label>
          <Input
            id="project-search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search by name, description or base URL"
            className="h-9 pl-8 text-sm"
          />
        </div>
        <div className="w-48">
          <label htmlFor="project-filter" className="sr-only">
            Filter projects
          </label>
          <Select id="project-filter" value={filter} onChange={(event) => setFilter(event.target.value as typeof filter)} className="h-9 text-sm">
            <option value="all">All projects</option>
            <option value="mine">My projects</option>
            <option value="demo">Demo data</option>
          </Select>
        </div>
      </div>

      {projects.length === 0 ? (
        <div className="rounded-xl border border-line bg-surface p-10 text-center">
          <Folder aria-hidden="true" className="mx-auto h-8 w-8 text-muted" />
          <h2 className="mt-4 text-lg font-semibold">Create your first project</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted">
            Point a project at the application you want to verify, for example <code className="font-mono">http://localhost:3000</code>. Then add a journey and
            run it with the worker.
          </p>
          <Button variant="primary" className="mt-5" onClick={openCreate}>
            <Plus aria-hidden="true" className="h-4 w-4" />
            New project
          </Button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-line bg-surface p-10 text-center text-sm text-muted">
          No projects match these filters.{' '}
          <button type="button" className="font-medium text-accent hover:underline" onClick={() => { setQuery(''); setFilter('all'); }}>
            Clear filters
          </button>
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg border border-line bg-surface">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line text-[11px] uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Project</th>
                  <th className="px-4 py-2.5 font-medium">Base URL</th>
                  <th className="px-4 py-2.5 text-right font-medium">Journeys</th>
                  <th className="px-4 py-2.5 text-right font-medium">Executions</th>
                  <th className="px-4 py-2.5 text-right font-medium">Success rate</th>
                  <th className="px-4 py-2.5 font-medium">Last run</th>
                  <th className="px-4 py-2.5 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filtered.map((project) => (
                  <tr key={project.id} className="align-top hover:bg-elevated/40">
                    <td className="px-4 py-3">
                      <Link href={`/projects/${project.id}`} className="flex items-center gap-1.5 font-medium text-fg hover:text-accent hover:underline">
                        {project.name}
                        <ExternalLink aria-hidden="true" className="h-3 w-3 opacity-60" />
                      </Link>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        {project.isDemo ? <DemoBadge /> : null}
                        <span className="max-w-md truncate text-xs text-muted">{project.description || 'No description'}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-muted">{project.baseUrl}</td>
                    <td className="px-4 py-3 text-right font-mono text-xs">{project.journeyCount}</td>
                    <td className="px-4 py-3 text-right font-mono text-xs">{project.executionCount}</td>
                    <td className="px-4 py-3 text-right font-mono text-xs">{project.successRate === null ? '—' : formatPercent(project.successRate)}</td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px] text-muted">
                      {project.lastExecutionAt ? formatRelative(project.lastExecutionAt) : 'Never'}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="icon" aria-label={`Edit ${project.name}`} title="Edit project" onClick={() => openEdit(project)}>
                          <Pencil aria-hidden="true" className="h-3.5 w-3.5" />
                        </Button>
                        <Button variant="ghost" size="icon" aria-label={`Delete ${project.name}`} title="Delete project" onClick={() => setDeleting(project)}>
                          <Trash2 aria-hidden="true" className="h-3.5 w-3.5 text-failure" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title={editing ? 'Edit project' : 'New project'}
        description={editing ? 'Changes apply to future executions. Existing execution records keep their configuration snapshot.' : 'A project needs a name and the base URL of the application to verify.'}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDialogOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button variant="primary" onClick={submit} loading={saving} data-testid="project-save">
              {editing ? 'Save changes' : 'Create project'}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {formError ? (
            <p role="alert" className="rounded-md border border-failure/30 bg-failure/10 px-3 py-2 text-sm text-failure">
              {formError}
            </p>
          ) : null}
          <Field label="Name" htmlFor="project-name">
            <Input id="project-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={100} placeholder="Checkout app" />
          </Field>
          <Field label="Base URL" htmlFor="project-base-url" hint="Absolute http(s) URL without credentials. Its origin is automatically allowed for this project.">
            <Input
              id="project-base-url"
              value={baseUrl}
              onChange={(event) => setBaseUrl(event.target.value)}
              maxLength={500}
              placeholder="http://localhost:3001"
              className="font-mono text-xs"
            />
          </Field>
          <Field label="Description" htmlFor="project-description">
            <Textarea
              id="project-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              maxLength={1000}
              rows={3}
              placeholder="What does this project cover?"
            />
          </Field>
        </div>
      </Dialog>

      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        onConfirm={confirmDelete}
        loading={deleteLoading}
        title={`Delete "${deleting?.name ?? ''}"?`}
        description="This permanently deletes the project, its journeys, executions, baselines, visual comparisons and stored evidence files. This cannot be undone."
        confirmLabel="Delete project"
      />
    </PageShell>
  );
}
