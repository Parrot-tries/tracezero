'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, ExternalLink, Plus, Route, Save, Trash2, TriangleAlert } from 'lucide-react';
import { apiFetch, errorDetails, errorMessage } from '@/lib/api-client';
import { formatDateTime, formatDuration, formatPercent } from '@/lib/utils';
import type {
  ExecutionSummaryDTO,
  JourneySummaryDTO,
  ProjectSummaryDTO,
  UserDTO,
} from '@/lib/types';
import { ConfirmDialog } from './dialog';
import { PageShell } from './page-shell';
import { DemoBadge, IntentionalFailureBadge, StatusBadge } from './status-badge';
import { useToast } from './toast';
import { Button, Field, Input, SectionTitle, Select, Textarea } from './ui';

interface Props {
  user: UserDTO;
  project: ProjectSummaryDTO;
  journeys: JourneySummaryDTO[];
  recentExecutions: ExecutionSummaryDTO[];
}

interface ProjectResponse {
  project: ProjectSummaryDTO;
}

function parseMaskRegions(text: string): { ok: true; regions: Array<{ x: number; y: number; width: number; height: number }> } | { ok: false; error: string } {
  const regions: Array<{ x: number; y: number; width: number; height: number }> = [];
  const lines = text.split('\n').map((line) => line.trim()).filter(Boolean);
  for (let i = 0; i < lines.length; i += 1) {
    const parts = lines[i].split(',').map((part) => Number(part.trim()));
    if (parts.length !== 4 || parts.some((value) => !Number.isInteger(value) || value < 0) || parts[2] <= 0 || parts[3] <= 0) {
      return { ok: false, error: `Mask line ${i + 1} must be "x,y,width,height" with whole non-negative numbers.` };
    }
    regions.push({ x: parts[0], y: parts[1], width: parts[2], height: parts[3] });
  }
  if (regions.length > 50) return { ok: false, error: 'At most 50 mask regions are allowed.' };
  return { ok: true, regions };
}

export function ProjectDetailClient({ user, project: initialProject, journeys, recentExecutions }: Props) {
  const router = useRouter();
  const { toast } = useToast();
  const [project, setProject] = useState(initialProject);
  const [name, setName] = useState(project.name);
  const [description, setDescription] = useState(project.description);
  const [baseUrl, setBaseUrl] = useState(project.baseUrl);
  const [originsText, setOriginsText] = useState(project.settings.allowedOrigins.join('\n'));
  const [width, setWidth] = useState(String(project.settings.viewport.width));
  const [height, setHeight] = useState(String(project.settings.viewport.height));
  const [globalTimeout, setGlobalTimeout] = useState(String(project.settings.globalTimeoutMs));
  const [stepTimeout, setStepTimeout] = useState(String(project.settings.stepTimeoutMs));
  const [retries, setRetries] = useState(String(project.settings.retries));
  const [failurePolicy, setFailurePolicy] = useState(project.settings.failurePolicy);
  const [screenshotPolicy, setScreenshotPolicy] = useState(project.settings.screenshotPolicy);
  const [threshold, setThreshold] = useState(String(project.settings.visualThreshold));
  const [masksText, setMasksText] = useState(
    project.settings.maskRegions.map((region) => `${region.x},${region.y},${region.width},${region.height}`).join('\n'),
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [detailErrors, setDetailErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const shellProjects = [{ id: project.id, name: project.name, isDemo: project.isDemo }];

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    setDetailErrors([]);
    const masks = parseMaskRegions(masksText);
    if (!masks.ok) {
      setFormError(masks.error);
      return;
    }
    const origins = originsText.split('\n').map((line) => line.trim()).filter(Boolean);
    setSaving(true);
    try {
      const result = await apiFetch<ProjectResponse>(`/api/projects/${project.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim(),
          baseUrl: baseUrl.trim(),
          settings: {
            allowedOrigins: origins,
            viewport: { width: Number(width), height: Number(height) },
            globalTimeoutMs: Number(globalTimeout),
            stepTimeoutMs: Number(stepTimeout),
            retries: Number(retries),
            failurePolicy,
            screenshotPolicy,
            visualThreshold: Number(threshold),
            maskRegions: masks.regions,
          },
        }),
      });
      setProject(result.project);
      setOriginsText(result.project.settings.allowedOrigins.join('\n'));
      toast({ title: 'Project settings saved', description: 'Future executions use the new configuration.', variant: 'success' });
      router.refresh();
    } catch (error) {
      setFormError(errorMessage(error));
      setDetailErrors(errorDetails(error));
    } finally {
      setSaving(false);
    }
  };

  const removeProject = async () => {
    setDeleting(true);
    try {
      await apiFetch(`/api/projects/${project.id}`, { method: 'DELETE' });
      toast({ title: 'Project deleted', variant: 'success' });
      router.push('/projects');
      router.refresh();
    } catch (error) {
      toast({ title: 'Could not delete project', description: errorMessage(error), variant: 'error' });
      setDeleting(false);
      setDeleteOpen(false);
    }
  };

  return (
    <PageShell
      user={user}
      projects={shellProjects}
      breadcrumbs={[{ label: 'Projects', href: '/projects' }, { label: project.name }]}
      title={
        <span className="flex flex-wrap items-center gap-2">
          {project.name}
          {project.isDemo ? <DemoBadge /> : null}
        </span>
      }
      description={project.description || 'No description.'}
      meta={
        <>
          <span className="font-mono text-xs text-muted">{project.baseUrl}</span>
          <span className="font-mono text-[11px] text-muted">created {formatDateTime(project.createdAt)}</span>
        </>
      }
      actions={
        <>
          <Link
            href={`/journeys/new?project=${project.id}`}
            className="inline-flex h-9 items-center gap-2 rounded-md bg-fg px-3.5 text-sm font-semibold text-bg hover:bg-fg/85"
          >
            <Plus aria-hidden="true" className="h-4 w-4" />
            New journey
          </Link>
          <Button variant="danger" onClick={() => setDeleteOpen(true)}>
            <Trash2 aria-hidden="true" className="h-4 w-4" />
            Delete
          </Button>
        </>
      }
    >
      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: 'Journeys', value: project.journeyCount },
          { label: 'Executions', value: project.executionCount },
          { label: 'Success rate', value: project.successRate === null ? '—' : formatPercent(project.successRate) },
          { label: 'Passed / failed tests', value: `${project.passedCount} / ${project.failedCount}` },
        ].map((item) => (
          <div key={item.label} className="rounded-lg border border-line bg-surface p-4">
            <p className="text-[11px] font-medium uppercase tracking-wide text-muted">{item.label}</p>
            <p className="mt-1.5 text-2xl font-semibold tabular-nums">{item.value}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.15fr_1fr]">
        <div className="space-y-6">
          <section className="overflow-hidden rounded-lg border border-line bg-surface">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <h2 className="text-sm font-semibold">Journeys</h2>
              <Link href={`/journeys/new?project=${project.id}`} className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline">
                <Plus aria-hidden="true" className="h-3 w-3" />
                Add journey
              </Link>
            </div>
            {journeys.length === 0 ? (
              <div className="px-4 py-10 text-center text-sm text-muted">
                <Route aria-hidden="true" className="mx-auto mb-2 h-5 w-5" />
                No journeys yet. Create one to define what should be verified.
              </div>
            ) : (
              <ul className="divide-y divide-line">
                {journeys.map((journey) => (
                  <li key={journey.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Link href={`/journeys/${journey.id}`} className="text-sm font-medium hover:text-accent hover:underline">
                          {journey.name}
                        </Link>
                        {journey.isIntentionalFailure ? <IntentionalFailureBadge /> : null}
                        <StatusBadge status={journey.status} />
                      </div>
                      <p className="mt-1 font-mono text-[11px] text-muted">
                        {journey.stepCount} steps · updated {formatDateTime(journey.updatedAt)}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      {journey.lastExecution ? <StatusBadge status={journey.lastExecution.status} /> : <span className="text-[11px] text-muted">Not run</span>}
                      <Link href={`/journeys/${journey.id}`} className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline">
                        Open editor
                        <ArrowRight aria-hidden="true" className="h-3 w-3" />
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="overflow-hidden rounded-lg border border-line bg-surface">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <h2 className="text-sm font-semibold">Recent executions</h2>
              <Link href={`/executions?projectId=${project.id}`} className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline">
                All executions
                <ArrowRight aria-hidden="true" className="h-3 w-3" />
              </Link>
            </div>
            {recentExecutions.length === 0 ? (
              <p className="px-4 py-10 text-center text-sm text-muted">No executions for this project yet. Open a journey and run it.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-line text-[10.5px] uppercase tracking-wide text-muted">
                    <tr>
                      <th className="px-4 py-2.5 font-medium">Journey</th>
                      <th className="px-4 py-2.5 font-medium">Status</th>
                      <th className="px-4 py-2.5 font-medium">Trigger</th>
                      <th className="px-4 py-2.5 text-right font-medium">Duration</th>
                      <th className="px-4 py-2.5 font-medium">Started</th>
                      <th className="px-4 py-2.5" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {recentExecutions.map((execution) => (
                      <tr key={execution.id} className="hover:bg-elevated/40">
                        <td className="max-w-56 px-4 py-2.5">
                          <Link href={`/executions/${execution.id}`} className="block truncate font-medium hover:text-accent hover:underline">
                            {execution.journeyName}
                          </Link>
                          <span className="font-mono text-[10.5px] text-muted">{execution.id.slice(0, 12)}</span>
                        </td>
                        <td className="px-4 py-2.5"><StatusBadge status={execution.status} /></td>
                        <td className="px-4 py-2.5 font-mono text-[11px] text-muted">{execution.triggerType}</td>
                        <td className="px-4 py-2.5 text-right font-mono text-muted">{formatDuration(execution.duration)}</td>
                        <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[11px] text-muted">{formatDateTime(execution.createdAt)}</td>
                        <td className="px-4 py-2.5">
                          <Link href={`/executions/${execution.id}`} className="inline-flex items-center gap-1 text-accent hover:underline">
                            Report
                            <ExternalLink aria-hidden="true" className="h-3 w-3" />
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        <section className="h-fit rounded-lg border border-line bg-surface">
          <div className="border-b border-line px-5 py-3">
            <h2 className="text-sm font-semibold">Project settings</h2>
            <p className="mt-0.5 text-xs text-muted">Applied to new executions and snapshotted into each execution record.</p>
          </div>
          <form onSubmit={save} className="space-y-5 p-5">
            {formError ? (
              <div role="alert" className="rounded-md border border-failure/30 bg-failure/10 px-3 py-2 text-sm text-failure">
                <p>{formError}</p>
                {detailErrors.length > 0 ? (
                  <ul className="mt-1 list-inside list-disc text-xs">
                    {detailErrors.map((detail, index) => (
                      <li key={index}>{detail}</li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Name" htmlFor="settings-name">
                <Input id="settings-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={100} />
              </Field>
              <Field label="Base URL" htmlFor="settings-base-url" hint="Its origin is always allowed.">
                <Input id="settings-base-url" value={baseUrl} onChange={(event) => setBaseUrl(event.target.value)} maxLength={500} className="font-mono text-xs" />
              </Field>
            </div>
            <Field label="Description" htmlFor="settings-description">
              <Textarea id="settings-description" value={description} onChange={(event) => setDescription(event.target.value)} rows={2} maxLength={1000} />
            </Field>

            <div className="border-t border-line pt-4">
              <SectionTitle>Execution</SectionTitle>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Viewport width" htmlFor="settings-width">
                  <Input id="settings-width" type="number" value={width} onChange={(event) => setWidth(event.target.value)} min={320} max={3840} />
                </Field>
                <Field label="Viewport height" htmlFor="settings-height">
                  <Input id="settings-height" type="number" value={height} onChange={(event) => setHeight(event.target.value)} min={240} max={2160} />
                </Field>
                <Field label="Global timeout (ms)" htmlFor="settings-global" hint="5000–180000">
                  <Input id="settings-global" type="number" value={globalTimeout} onChange={(event) => setGlobalTimeout(event.target.value)} min={5000} max={180000} />
                </Field>
                <Field label="Step timeout (ms)" htmlFor="settings-step" hint="500–30000. A step may override it.">
                  <Input id="settings-step" type="number" value={stepTimeout} onChange={(event) => setStepTimeout(event.target.value)} min={500} max={30000} />
                </Field>
                <Field label="Retries for actions" htmlFor="settings-retries" hint="0–2. Assertions are never retried.">
                  <Input id="settings-retries" type="number" value={retries} onChange={(event) => setRetries(event.target.value)} min={0} max={2} />
                </Field>
                <Field label="Failure policy" htmlFor="settings-failure-policy">
                  <Select id="settings-failure-policy" value={failurePolicy} onChange={(event) => setFailurePolicy(event.target.value as typeof failurePolicy)}>
                    <option value="stop">Stop after the first failed step</option>
                    <option value="continue">Continue after failures</option>
                  </Select>
                </Field>
                <Field label="Screenshot policy" htmlFor="settings-screenshot-policy" hint="Screenshot steps always capture evidence.">
                  <Select id="settings-screenshot-policy" value={screenshotPolicy} onChange={(event) => setScreenshotPolicy(event.target.value as typeof screenshotPolicy)}>
                    <option value="failure">On failure only</option>
                    <option value="every-step">Before failure capture, after every step</option>
                    <option value="none">None (except screenshot steps)</option>
                  </Select>
                </Field>
              </div>
            </div>

            <div className="border-t border-line pt-4">
              <SectionTitle>URL policy</SectionTitle>
              <Field
                label="Extra allowed origins"
                htmlFor="settings-origins"
                hint="One bare origin per line, for example https://staging.example.com. The base URL origin is added automatically. Loopback origins listed here are accepted only while TRACEZERO_ALLOW_LOCAL_ORIGINS is not false."
              >
                <Textarea
                  id="settings-origins"
                  value={originsText}
                  onChange={(event) => setOriginsText(event.target.value)}
                  rows={3}
                  placeholder="https://staging.example.com"
                  className="font-mono text-xs"
                />
              </Field>
              <p className="mt-2 flex gap-2 text-xs text-muted">
                <TriangleAlert aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" />
                Cloud metadata, private, link-local and reserved IP ranges are always blocked, even when an origin is allowlisted.
              </p>
            </div>

            <div className="border-t border-line pt-4">
              <SectionTitle>Visual comparison</SectionTitle>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Changed-pixel threshold (%)" htmlFor="settings-threshold" hint="0–100. Comparisons above this value are reported as CHANGED.">
                  <Input id="settings-threshold" type="number" step="0.01" value={threshold} onChange={(event) => setThreshold(event.target.value)} min={0} max={100} />
                </Field>
                <Field label="Mask regions" htmlFor="settings-masks" hint="One region per line: x,y,width,height. Masked pixels are ignored.">
                  <Textarea
                    id="settings-masks"
                    value={masksText}
                    onChange={(event) => setMasksText(event.target.value)}
                    rows={3}
                    placeholder="0,0,1280,60"
                    className="font-mono text-xs"
                  />
                </Field>
              </div>
            </div>

            <div className="flex items-center justify-end border-t border-line pt-4">
              <Button type="submit" variant="primary" loading={saving} data-testid="project-settings-save">
                <Save aria-hidden="true" className="h-4 w-4" />
                Save settings
              </Button>
            </div>
          </form>
        </section>
      </div>

      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={removeProject}
        loading={deleting}
        title={`Delete "${project.name}"?`}
        description="This permanently deletes the project, its journeys, executions, baselines, comparisons and stored evidence files."
        confirmLabel="Delete project"
      />
    </PageShell>
  );
}
