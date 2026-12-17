'use client';

import { useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, Route } from 'lucide-react';
import { JOURNEY_TEMPLATES } from '@tracezero/journey-schema/templates';
import { apiFetch, errorDetails, errorMessage } from '@/lib/api-client';
import type { UserDTO } from '@/lib/types';
import { PageShell } from './page-shell';
import { useToast } from './toast';
import { Button, Field, Input, Select, Textarea } from './ui';

interface Props {
  user: UserDTO;
  projects: Array<{ id: string; name: string; baseUrl: string; isDemo: boolean }>;
  initialProjectId: string | null;
}

interface CreateResponse {
  journey: { id: string };
}

export function NewJourneyForm({ user, projects, initialProjectId }: Props) {
  const router = useRouter();
  const { toast } = useToast();
  const defaultProject = projects.find((project) => project.id === initialProjectId) ?? projects[0];
  const [projectId, setProjectId] = useState(defaultProject?.id ?? '');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [templateId, setTemplateId] = useState('blank');
  const [error, setError] = useState<string | null>(null);
  const [details, setDetails] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const template = useMemo(() => JOURNEY_TEMPLATES.find((item) => item.id === templateId) ?? JOURNEY_TEMPLATES[0], [templateId]);
  const shellProjects = projects.map((project) => ({ id: project.id, name: project.name, isDemo: project.isDemo }));

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setDetails([]);
    if (!projectId) return setError('Select a project.');
    if (!name.trim()) return setError('Journey name is required.');
    setSaving(true);
    try {
      const result = await apiFetch<CreateResponse>(`/api/projects/${projectId}/journeys`, {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim(),
          definition: {
            version: 1,
            name: name.trim(),
            description: description.trim(),
            steps: template.steps,
          },
        }),
      });
      toast({ title: 'Draft journey created', description: 'Add steps, validate, save and run it.', variant: 'success' });
      router.push(`/journeys/${result.journey.id}`);
      router.refresh();
    } catch (caught) {
      setError(errorMessage(caught));
      setDetails(errorDetails(caught));
    } finally {
      setSaving(false);
    }
  };

  return (
    <PageShell
      user={user}
      projects={shellProjects}
      breadcrumbs={[{ label: 'Journeys', href: '/journeys' }, { label: 'New journey' }]}
      title="New journey"
      description="A journey is saved as a draft first. Nothing runs until you validate it and click Run."
    >
      {projects.length === 0 ? (
        <div className="rounded-xl border border-line bg-surface p-10 text-center">
          <Route aria-hidden="true" className="mx-auto h-8 w-8 text-muted" />
          <h2 className="mt-4 text-lg font-semibold">You need a project first</h2>
          <p className="mt-2 text-sm text-muted">A journey always belongs to a project.</p>
          <Link href="/projects" className="mt-5 inline-flex h-9 items-center gap-2 rounded-md bg-fg px-3.5 text-sm font-semibold text-bg hover:bg-fg/85">
            Go to projects
            <ArrowRight aria-hidden="true" className="h-4 w-4" />
          </Link>
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="grid max-w-5xl gap-6 lg:grid-cols-[1.2fr_0.8fr]">
          <div className="space-y-4 rounded-lg border border-line bg-surface p-5">
            {error ? (
              <div role="alert" className="rounded-md border border-failure/30 bg-failure/10 px-3 py-2 text-sm text-failure">
                <p>{error}</p>
                {details.length > 0 ? (
                  <ul className="mt-1 list-inside list-disc text-xs">
                    {details.map((detail, index) => (
                      <li key={index}>{detail}</li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ) : null}
            <Field label="Project" htmlFor="new-journey-project" hint="The project provides the base URL and allowed origins.">
              <Select id="new-journey-project" value={projectId} onChange={(event) => setProjectId(event.target.value)}>
                {projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                    {project.isDemo ? ' (demo)' : ''} — {project.baseUrl}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Journey name" htmlFor="new-journey-name">
              <Input id="new-journey-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={120} placeholder="Add product to cart" data-testid="new-journey-name" />
            </Field>
            <Field label="Description" htmlFor="new-journey-description" hint="What user outcome does this journey prove?">
              <Textarea id="new-journey-description" value={description} onChange={(event) => setDescription(event.target.value)} rows={3} maxLength={1000} placeholder="Verify that a visitor can add a product and see the correct cart total." />
            </Field>
            <Field label="Starting template" htmlFor="new-journey-template">
              <Select id="new-journey-template" value={templateId} onChange={(event) => setTemplateId(event.target.value)}>
                {JOURNEY_TEMPLATES.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </Select>
            </Field>
            <div className="flex justify-end pt-2">
              <Button type="submit" variant="primary" loading={saving} data-testid="new-journey-submit">
                Create draft journey
                <ArrowRight aria-hidden="true" className="h-4 w-4" />
              </Button>
            </div>
          </div>

          <aside className="h-fit rounded-lg border border-line bg-surface p-5">
            <h2 className="text-sm font-semibold">{template?.name}</h2>
            <p className="mt-1 text-xs text-muted">{template?.description}</p>
            <ol className="mt-4 space-y-2">
              {(template?.steps ?? []).map((step, index) => (
                <li key={step.id} className="rounded-md border border-line bg-bg px-3 py-2">
                  <p className="font-mono text-[11px] text-muted">
                    {index + 1} · {step.action}
                  </p>
                  <p className="mt-0.5 break-all font-mono text-[11px] text-fg">{step.selector ?? step.url ?? step.expectedUrl ?? step.expectedText ?? '—'}</p>
                </li>
              ))}
            </ol>
            <p className="mt-4 text-xs text-muted">
              You can change everything in the editor. Templates are ordinary journeys; no hidden logic.
            </p>
          </aside>
        </form>
      )}
    </PageShell>
  );
}
