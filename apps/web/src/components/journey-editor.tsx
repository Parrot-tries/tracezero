'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowDown,
  ArrowUp,
  Camera,
  Check,
  ChevronDown,
  Circle,
  Clock,
  Copy,
  Eye,
  EyeOff,
  Globe,
  GripVertical,
  Hash,
  Link as LinkIcon,
  ListChecks,
  Lock,
  MousePointerClick,
  Play,
  Plus,
  Save,
  TriangleAlert,
  Type,
  Unlock,
} from 'lucide-react';
import {
  ACTION_FIELDS,
  ACTION_LABELS,
  JOURNEY_ACTIONS,
  JOURNEY_SCHEMA_VERSION,
  createEmptyJourney,
  nextStepId,
  validateJourney,
  type JourneyAction,
  type JourneyDefinition,
  type JourneyStep,
  type ValidationIssue,
} from '@tracezero/journey-schema/journey';
import { JOURNEY_TEMPLATES } from '@tracezero/journey-schema/templates';
import { apiFetch, errorDetails, errorMessage } from '@/lib/api-client';
import { cn, formatRelative } from '@/lib/utils';
import type { JourneyDetailDTO, UserDTO } from '@/lib/types';
import { PageShell } from './page-shell';
import { IntentionalFailureBadge, StatusBadge } from './status-badge';
import { useToast } from './toast';
import { Button, Field, Input, Select, Textarea } from './ui';

const ACTION_ICONS: Record<JourneyAction, typeof Globe> = {
  navigate: Globe,
  click: MousePointerClick,
  fill: Type,
  select: ChevronDown,
  check: Check,
  uncheck: Circle,
  wait: Clock,
  assertVisible: Eye,
  assertHidden: EyeOff,
  assertText: Type,
  assertUrl: LinkIcon,
  screenshot: Camera,
  assertCount: Hash,
  assertEnabled: Unlock,
  assertDisabled: Lock,
};

const COMMON_FIELDS = new Set(['id', 'action', 'label', 'timeoutMs', 'retries']);

function stepIssueKey(index: number, field: string): string {
  return `${index}.${field}`;
}

/** Order-independent serialisation for dirty-state comparison (object key order must not matter). */
function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    return `{${Object.keys(obj)
      .filter((key) => obj[key] !== undefined)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(obj[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

function issuesByStep(errors: ValidationIssue[]): Record<string, string> {
  const map: Record<string, string> = {};
  for (const error of errors) {
    const match = /^steps\[(\d+)\](?:\.([A-Za-z0-9_]+))?$/.exec(error.path);
    if (!match) continue;
    const key = stepIssueKey(Number(match[1]), match[2] ?? '_');
    map[key] = map[key] ? `${map[key]} ${error.message}` : error.message;
  }
  return map;
}

interface JourneyResponse {
  journey: JourneyDetailDTO;
}

interface ExecuteResponse {
  execution: { id: string; message?: string };
}

interface ValidateResponse {
  valid: boolean;
  errors: ValidationIssue[];
  warnings: string[];
  baseUrl: string;
  stepCount?: number;
}

function toEditorStep(step: JourneyStep): JourneyStep {
  return { ...step };
}

export function JourneyEditor({ user, journey }: { user: UserDTO; journey: JourneyDetailDTO }) {
  const router = useRouter();
  const { toast } = useToast();

  const initialDefinition = useMemo<JourneyDefinition>(() => {
    if (journey.definition) return journey.definition;
    const fallback = createEmptyJourney(journey.name);
    return { ...fallback, description: journey.description };
  }, [journey]);

  const [name, setName] = useState(initialDefinition.name);
  const [description, setDescription] = useState(initialDefinition.description ?? '');
  const [baseUrl, setBaseUrl] = useState(initialDefinition.baseUrl ?? '');
  const [status, setStatus] = useState(journey.status);
  const [steps, setSteps] = useState<JourneyStep[]>(initialDefinition.steps.map(toEditorStep));
  const [savedSnapshot, setSavedSnapshot] = useState(() => stableStringify(initialDefinition));
  const [savedStatus, setSavedStatus] = useState(journey.status);
  const [saving, setSaving] = useState(false);
  const [validating, setValidating] = useState(false);
  const [running, setRunning] = useState(false);
  const [serverErrors, setServerErrors] = useState<ValidationIssue[]>(journey.validationErrors);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [serverChecked, setServerChecked] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionDetails, setActionDetails] = useState<string[]>([]);
  const [recent, setRecent] = useState(journey.recentExecutions);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const stepRefs = useRef<Array<HTMLLIElement | null>>([]);

  const definition = useMemo<JourneyDefinition>(
    () => ({
      version: JOURNEY_SCHEMA_VERSION,
      name,
      description,
      ...(baseUrl.trim() ? { baseUrl: baseUrl.trim() } : {}),
      steps,
    }),
    [name, description, baseUrl, steps],
  );

  const snapshot = useMemo(() => stableStringify(definition), [definition]);
  const dirty = snapshot !== savedSnapshot;
  const clientValidation = useMemo(() => validateJourney(definition), [definition]);

  // Server-side errors (URL policy, etc.) are stale as soon as the user edits.
  useEffect(() => {
    if (serverErrors.length > 0) {
      setServerChecked(false);
      setServerErrors([]);
      setWarnings([]);
    }
    // Only react to edits of the definition snapshot.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapshot]);

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  const allErrors: ValidationIssue[] = useMemo(
    () => (clientValidation.ok ? serverErrors : [...clientValidation.errors, ...serverErrors]),
    [clientValidation, serverErrors],
  );
  const stepErrors = useMemo(() => issuesByStep(allErrors), [allErrors]);
  const generalErrors = useMemo(() => allErrors.filter((error) => !error.path.startsWith('steps[')), [allErrors]);

  const markChanged = () => setActionError(null);

  const updateStep = (index: number, patch: Partial<JourneyStep>) => {
    markChanged();
    setSteps((current) => current.map((step, i) => (i === index ? { ...step, ...patch } : step)));
  };

  const changeAction = (index: number, action: JourneyAction) => {
    markChanged();
    setSteps((current) =>
      current.map((step, i) => {
        if (i !== index) return step;
        const allowed = new Set<string>([...COMMON_FIELDS, ...ACTION_FIELDS[action]]);
        const next: Record<string, unknown> = { id: step.id, action };
        const source = step as unknown as Record<string, unknown>;
        for (const key of allowed) {
          if (key === 'id' || key === 'action') continue;
          if (source[key] !== undefined) next[key] = source[key];
        }
        return next as unknown as JourneyStep;
      }),
    );
  };

  const addStep = () => {
    markChanged();
    setSteps((current) => [...current, { id: nextStepId(current), action: 'navigate', url: '/' }]);
    setAnnouncement('Step added');
  };

  const removeStep = (index: number) => {
    markChanged();
    const removed = steps[index];
    setSteps((current) => current.filter((_, i) => i !== index));
    setAnnouncement(`Step ${index + 1} (${removed ? ACTION_LABELS[removed.action] : ''}) removed`);
  };

  const duplicateStep = (index: number) => {
    markChanged();
    setSteps((current) => {
      const source = current[index];
      if (!source) return current;
      const copy: JourneyStep = { ...source, id: nextStepId(current), label: source.label ? `${source.label} (copy)` : undefined };
      const next = [...current];
      next.splice(index + 1, 0, copy);
      return next;
    });
    setAnnouncement(`Step ${index + 1} duplicated`);
  };

  const moveStep = useCallback((from: number, to: number) => {
    setSteps((current) => {
      if (from === to || from < 0 || to < 0 || from >= current.length || to >= current.length) return current;
      const next = [...current];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item);
      return next;
    });
    markChanged();
    setAnnouncement(`Step moved from position ${from + 1} to ${to + 1}`);
  }, []);

  const applyTemplate = (templateId: string) => {
    const template = JOURNEY_TEMPLATES.find((item) => item.id === templateId);
    if (!template) return;
    markChanged();
    setSteps(template.steps.map((step) => ({ ...step })));
    setAnnouncement(`Template "${template.name}" applied`);
    toast({ title: 'Template applied', description: 'This replaced the step list. Save to keep it.', variant: 'info' });
  };

  const buildPayload = (overrides: { status?: string } = {}): JourneyDefinition => {
    const cleanSteps = steps.map((step) => {
      const allowed = new Set<string>([...COMMON_FIELDS, ...ACTION_FIELDS[step.action]]);
      const out: Record<string, unknown> = {};
      const source = step as unknown as Record<string, unknown>;
      for (const [key, value] of Object.entries(source)) {
        if (allowed.has(key) && value !== undefined && value !== '') out[key] = value;
      }
      out.id = step.id;
      out.action = step.action;
      return out as unknown as JourneyStep;
    });
    const payload: JourneyDefinition = {
      version: JOURNEY_SCHEMA_VERSION,
      name: name.trim(),
      description: description.trim(),
      ...(baseUrl.trim() ? { baseUrl: baseUrl.trim() } : {}),
      steps: cleanSteps,
    };
    void overrides;
    return payload;
  };

  const save = async (silent = false): Promise<JourneyDetailDTO | null> => {
    setActionError(null);
    setActionDetails([]);
    setSaving(true);
    try {
      const payload = buildPayload();
      const result = await apiFetch<JourneyResponse>(`/api/journeys/${journey.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ definition: payload, status }),
      });
      const saved = result.journey;
      if (saved.definition) {
        setSavedSnapshot(stableStringify(saved.definition));
      } else {
        setSavedSnapshot(stableStringify(payload));
      }
      setServerErrors([]);
      setWarnings([]);
      setServerChecked(false);
      setSavedAt(new Date());
      setSavedStatus(saved.status);
      if (saved.recentExecutions) setRecent(saved.recentExecutions);
      if (!silent) toast({ title: 'Journey saved', description: 'The draft is stored and ready to validate or run.', variant: 'success' });
      router.refresh();
      return saved;
    } catch (error) {
      setActionError(errorMessage(error));
      setActionDetails(errorDetails(error));
      toast({ title: 'Could not save journey', description: errorMessage(error), variant: 'error' });
      return null;
    } finally {
      setSaving(false);
    }
  };

  const validateOnServer = async (): Promise<boolean> => {
    setActionError(null);
    setActionDetails([]);
    if (!clientValidation.ok) {
      setServerChecked(true);
      setServerErrors([]);
      return false;
    }
    setValidating(true);
    try {
      const result = await apiFetch<ValidateResponse>(`/api/journeys/${journey.id}/validate`, {
        method: 'POST',
        body: JSON.stringify({ definition: buildPayload() }),
      });
      setServerErrors(result.errors);
      setWarnings(result.warnings);
      setServerChecked(true);
      return result.valid;
    } catch (error) {
      setActionError(errorMessage(error));
      return false;
    } finally {
      setValidating(false);
    }
  };

  const run = async (startAtStepId?: string) => {
    setActionError(null);
    setActionDetails([]);
    const clientOk = clientValidation.ok;
    if (!clientOk) {
      setActionError('Fix the validation errors before running this journey.');
      return;
    }
    const saved = dirty ? await save(true) : null;
    if (dirty && !saved) return;
    setRunning(true);
    try {
      const result = await apiFetch<ExecuteResponse>(`/api/journeys/${journey.id}/execute`, {
        method: 'POST',
        body: JSON.stringify({ triggerType: 'MANUAL', ...(startAtStepId ? { startAtStepId } : {}) }),
      });
      toast({ title: 'Execution queued', description: result.execution.message ?? 'The worker will pick it up when it polls the queue.', variant: 'success' });
      const refreshed = await apiFetch<JourneyResponse>(`/api/journeys/${journey.id}`).catch(() => null);
      if (refreshed) setRecent(refreshed.journey.recentExecutions);
      router.push(`/executions/${result.execution.id}`);
    } catch (error) {
      setActionError(errorMessage(error));
      setActionDetails(errorDetails(error));
      toast({ title: 'Execution was not queued', description: errorMessage(error), variant: 'error' });
      setRunning(false);
    }
  };

  const saveStateLabel = saving ? 'Saving…' : dirty ? 'Unsaved changes' : savedAt ? 'All changes saved' : 'Saved';
  const showValid = clientValidation.ok && serverChecked && allErrors.length === 0;

  return (
    <PageShell
      user={user}
      projects={[{ id: journey.projectId, name: journey.projectName, isDemo: journey.projectIsDemo }]}
      breadcrumbs={[
        { label: 'Projects', href: '/projects' },
        { label: journey.projectName, href: `/projects/${journey.projectId}` },
        { label: journey.name },
      ]}
      title={
        <span className="flex flex-wrap items-center gap-2">
          {journey.name}
          <StatusBadge status={savedStatus} />
          {journey.isIntentionalFailure ? <IntentionalFailureBadge /> : null}
        </span>
      }
      description={
        <>
          Project base URL <code className="font-mono text-fg">{journey.projectBaseUrl}</code> · {steps.length} step(s) · allowed origins:{' '}
          <code className="font-mono text-fg">{journey.allowedOrigins.join(', ') || 'none'}</code>
        </>
      }
      actions={
        <>
          <span
            aria-live="polite"
            data-testid="save-state"
            className={cn('mr-1 hidden text-xs font-medium sm:inline', dirty ? 'text-warning' : 'text-muted')}
          >
            {saveStateLabel}
          </span>
          <Button variant="secondary" onClick={() => void validateOnServer()} loading={validating} disabled={saving || running} data-testid="validate-journey">
            <ListChecks aria-hidden="true" className="h-4 w-4" />
            Validate
          </Button>
          <Button variant="secondary" onClick={() => void save()} loading={saving} disabled={!dirty || running} data-testid="save-journey">
            <Save aria-hidden="true" className="h-4 w-4" />
            Save
          </Button>
          <Button variant="primary" onClick={() => void run()} loading={running} disabled={saving || validating} data-testid="run-journey">
            {!running ? <Play aria-hidden="true" className="h-4 w-4" /> : null}
            Run journey
          </Button>
        </>
      }
    >
      {actionError ? (
        <div role="alert" className="mb-4 rounded-lg border border-failure/30 bg-failure/10 px-4 py-3 text-sm text-failure">
          <p>{actionError}</p>
          {actionDetails.length > 0 ? (
            <ul className="mt-1 list-inside list-disc font-mono text-xs">
              {actionDetails.map((detail, index) => (
                <li key={index}>{detail}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-[1.55fr_0.85fr]">
        <div className="min-w-0">
          {/* Steps toolbar */}
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold">Steps</h2>
              <span className="font-mono text-[11px] text-muted">drag the handle or use the arrow buttons</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="editor-template" className="sr-only">
                Apply template
              </label>
              <Select
                id="editor-template"
                className="h-8 w-44 text-xs"
                value=""
                onChange={(event) => {
                  if (event.target.value) applyTemplate(event.target.value);
                }}
              >
                <option value="">Apply template…</option>
                {JOURNEY_TEMPLATES.map((template) => (
                  <option key={template.id} value={template.id}>
                    {template.name}
                  </option>
                ))}
              </Select>
              <Button variant="secondary" size="sm" onClick={addStep} data-testid="add-step">
                <Plus aria-hidden="true" className="h-3.5 w-3.5" />
                Add step
              </Button>
            </div>
          </div>

          <p className="sr-only" aria-live="polite">
            {announcement}
          </p>

          {steps.length === 0 ? (
            <div className="rounded-xl border border-dashed border-line bg-surface p-10 text-center text-sm text-muted">
              This journey has no steps. Add at least one step.
              <div className="mt-4">
                <Button variant="primary" onClick={addStep}>
                  <Plus aria-hidden="true" className="h-4 w-4" />
                  Add the first step
                </Button>
              </div>
            </div>
          ) : (
            <ol className="space-y-3">
              {steps.map((step, index) => {
                const Icon = ACTION_ICONS[step.action] ?? Globe;
                const cardError = stepErrors[stepIssueKey(index, '_')];
                const isOver = overIndex === index && dragIndex !== null && dragIndex !== index;
                const errorFor = (field: string) => stepErrors[stepIssueKey(index, field)];
                return (
                  <li
                    key={step.id}
                    ref={(element) => {
                      stepRefs.current[index] = element;
                    }}
                    onDragOver={(event) => {
                      if (dragIndex === null) return;
                      event.preventDefault();
                      event.dataTransfer.dropEffect = 'move';
                      if (overIndex !== index) setOverIndex(index);
                    }}
                    onDrop={(event) => {
                      event.preventDefault();
                      const raw = event.dataTransfer.getData('text/plain');
                      const from = dragIndex !== null ? dragIndex : Number(raw);
                      if (Number.isInteger(from)) moveStep(from, index);
                      setDragIndex(null);
                      setOverIndex(null);
                    }}
                    className={cn(
                      'rounded-lg border bg-surface transition-colors',
                      cardError || Object.keys(stepErrors).some((key) => key.startsWith(`${index}.`)) ? 'border-failure/40' : 'border-line',
                      isOver && 'border-accent ring-2 ring-accent/30',
                      dragIndex === index && 'opacity-60',
                    )}
                    data-testid={`step-card-${index}`}
                  >
                    <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2.5">
                      <span
                        draggable
                        onDragStart={(event) => {
                          setDragIndex(index);
                          event.dataTransfer.effectAllowed = 'move';
                          event.dataTransfer.setData('text/plain', String(index));
                        }}
                        onDragEnd={() => {
                          setDragIndex(null);
                          setOverIndex(null);
                        }}
                        role="button"
                        tabIndex={-1}
                        aria-label={`Drag step ${index + 1} to reorder`}
                        title="Drag to reorder. Keyboard users: use the move up and move down buttons."
                        className="cursor-grab rounded p-1 text-muted hover:bg-elevated hover:text-fg active:cursor-grabbing"
                        data-testid={`step-drag-${index}`}
                      >
                        <GripVertical aria-hidden="true" className="h-4 w-4" />
                      </span>
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-line bg-elevated font-mono text-[11px] text-muted">
                        {index + 1}
                      </span>
                      <Icon aria-hidden="true" className="h-4 w-4 shrink-0 text-accent" />
                      <label htmlFor={`step-action-${index}`} className="sr-only">
                        Action for step {index + 1}
                      </label>
                      <Select
                        id={`step-action-${index}`}
                        value={step.action}
                        onChange={(event) => changeAction(index, event.target.value as JourneyAction)}
                        className="h-8 w-48 text-xs"
                        data-testid={`step-action-${index}`}
                      >
                        {JOURNEY_ACTIONS.map((action) => (
                          <option key={action} value={action}>
                            {ACTION_LABELS[action]}
                          </option>
                        ))}
                      </Select>
                      <span className="ml-auto font-mono text-[10.5px] text-muted">{step.id}</span>
                      <div className="flex items-center gap-0.5">
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Move step ${index + 1} up`}
                          title="Move up"
                          disabled={index === 0}
                          onClick={() => {
                            moveStep(index, index - 1);
                            stepRefs.current[index - 1]?.querySelector<HTMLElement>('select')?.focus();
                          }}
                          data-testid={`step-up-${index}`}
                        >
                          <ArrowUp aria-hidden="true" className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Move step ${index + 1} down`}
                          title="Move down"
                          disabled={index === steps.length - 1}
                          onClick={() => {
                            moveStep(index, index + 1);
                            stepRefs.current[index + 1]?.querySelector<HTMLElement>('select')?.focus();
                          }}
                          data-testid={`step-down-${index}`}
                        >
                          <ArrowDown aria-hidden="true" className="h-3.5 w-3.5" />
                        </Button>
                        <Button variant="ghost" size="icon" aria-label={`Duplicate step ${index + 1}`} title="Duplicate step" onClick={() => duplicateStep(index)} data-testid={`step-duplicate-${index}`}>
                          <Copy aria-hidden="true" className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Delete step ${index + 1}`}
                          title={steps.length === 1 ? 'A journey needs at least one step' : 'Delete step'}
                          disabled={steps.length === 1}
                          onClick={() => removeStep(index)}
                          data-testid={`step-delete-${index}`}
                        >
                          <span aria-hidden="true" className="text-failure">
                            ✕
                          </span>
                        </Button>
                      </div>
                    </div>

                    <div className="space-y-3 px-3 py-3">
                      {cardError ? (
                        <p role="alert" className="font-mono text-[11px] text-failure">
                          {cardError}
                        </p>
                      ) : null}

                      <div className="grid gap-3 sm:grid-cols-2">
                        <Field label="Label (optional)" htmlFor={`step-label-${index}`} error={errorFor('label')}>
                          <Input
                            id={`step-label-${index}`}
                            value={step.label ?? ''}
                            onChange={(event) => updateStep(index, { label: event.target.value || undefined })}
                            maxLength={120}
                            placeholder="Short description shown in reports"
                            className="h-8 text-xs"
                          />
                        </Field>
                        <Field label="Timeout (ms, optional)" htmlFor={`step-timeout-${index}`} error={errorFor('timeoutMs')} hint={`Blank uses project default (${journey.executionConfig.stepTimeoutMs} ms)`}>
                          <Input
                            id={`step-timeout-${index}`}
                            type="number"
                            min={100}
                            max={60000}
                            value={step.timeoutMs ?? ''}
                            onChange={(event) => updateStep(index, { timeoutMs: event.target.value === '' ? undefined : Number(event.target.value) })}
                            placeholder={String(journey.executionConfig.stepTimeoutMs)}
                            className="h-8 font-mono text-xs"
                          />
                        </Field>
                      </div>

                      {step.action === 'navigate' ? (
                        <Field label="URL" htmlFor={`step-url-${index}`} error={errorFor('url')} hint="Relative paths resolve against the journey base URL. Only allowed origins can be visited.">
                          <Input
                            id={`step-url-${index}`}
                            value={step.url ?? ''}
                            onChange={(event) => updateStep(index, { url: event.target.value })}
                            placeholder="/products"
                            className="h-8 font-mono text-xs"
                            data-testid={`step-url-${index}`}
                          />
                        </Field>
                      ) : null}

                      {ACTION_FIELDS[step.action].includes('selector') ? (
                        <Field label="Selector" htmlFor={`step-selector-${index}`} error={errorFor('selector')} hint="CSS selector, for example [data-testid='add-to-cart']">
                          <Input
                            id={`step-selector-${index}`}
                            value={step.selector ?? ''}
                            onChange={(event) => updateStep(index, { selector: event.target.value || undefined })}
                            placeholder="[data-testid='product-title']"
                            className="h-8 font-mono text-xs"
                            data-testid={`step-selector-${index}`}
                          />
                        </Field>
                      ) : null}

                      {step.action === 'fill' || step.action === 'select' ? (
                        <Field
                          label={step.action === 'fill' ? 'Text to enter' : 'Option value or label'}
                          htmlFor={`step-value-${index}`}
                          error={errorFor('value')}
                        >
                          <Input
                            id={`step-value-${index}`}
                            value={step.value ?? ''}
                            onChange={(event) => updateStep(index, { value: event.target.value })}
                            placeholder={step.action === 'fill' ? 'Text' : 'Option value'}
                            className="h-8 font-mono text-xs"
                            data-testid={`step-value-${index}`}
                          />
                        </Field>
                      ) : null}

                      {step.action === 'assertText' ? (
                        <div className="grid gap-3 sm:grid-cols-[1.5fr_0.7fr]">
                          <Field label="Expected text" htmlFor={`step-expected-text-${index}`} error={errorFor('expectedText')}>
                            <Input
                              id={`step-expected-text-${index}`}
                              value={step.expectedText ?? ''}
                              onChange={(event) => updateStep(index, { expectedText: event.target.value })}
                              placeholder="$149.00"
                              className="h-8 font-mono text-xs"
                              data-testid={`step-expected-text-${index}`}
                            />
                          </Field>
                          <Field label="Match mode" htmlFor={`step-match-mode-${index}`} error={errorFor('matchMode')}>
                            <Select
                              id={`step-match-mode-${index}`}
                              value={step.matchMode ?? 'contains'}
                              onChange={(event) => updateStep(index, { matchMode: event.target.value as 'contains' | 'exact' })}
                              className="h-8 text-xs"
                            >
                              <option value="contains">Contains</option>
                              <option value="exact">Equals exactly</option>
                            </Select>
                          </Field>
                        </div>
                      ) : null}

                      {step.action === 'assertUrl' ? (
                        <div className="grid gap-3 sm:grid-cols-[1.5fr_0.7fr]">
                          <Field
                            label="Expected URL"
                            htmlFor={`step-expected-url-${index}`}
                            error={errorFor('expectedUrl')}
                            hint='Exact mode compares path + query for relative values. Pattern supports * wildcards.'
                          >
                            <Input
                              id={`step-expected-url-${index}`}
                              value={step.expectedUrl ?? ''}
                              onChange={(event) => updateStep(index, { expectedUrl: event.target.value })}
                              placeholder="/checkout or /orders/*"
                              className="h-8 font-mono text-xs"
                              data-testid={`step-expected-url-${index}`}
                            />
                          </Field>
                          <Field label="URL match mode" htmlFor={`step-url-match-${index}`} error={errorFor('urlMatch')}>
                            <Select
                              id={`step-url-match-${index}`}
                              value={step.urlMatch ?? 'contains'}
                              onChange={(event) => updateStep(index, { urlMatch: event.target.value as 'contains' | 'exact' | 'pattern' })}
                              className="h-8 text-xs"
                            >
                              <option value="contains">Contains</option>
                              <option value="exact">Exact</option>
                              <option value="pattern">Pattern (*)</option>
                            </Select>
                          </Field>
                        </div>
                      ) : null}

                      {step.action === 'assertCount' ? (
                        <Field label="Expected number of matching elements" htmlFor={`step-expected-count-${index}`} error={errorFor('expectedCount')}>
                          <Input
                            id={`step-expected-count-${index}`}
                            type="number"
                            min={0}
                            max={1000}
                            value={step.expectedCount ?? ''}
                            onChange={(event) =>
                              updateStep(index, { expectedCount: event.target.value === '' ? undefined : Number(event.target.value) })
                            }
                            placeholder="8"
                            className="h-8 w-32 font-mono text-xs"
                            data-testid={`step-expected-count-${index}`}
                          />
                        </Field>
                      ) : null}

                      {step.action === 'screenshot' ? (
                        <label htmlFor={`step-fullpage-${index}`} className="flex items-center gap-2 text-xs">
                          <input
                            id={`step-fullpage-${index}`}
                            type="checkbox"
                            checked={step.fullPage === true}
                            onChange={(event) => updateStep(index, { fullPage: event.target.checked || undefined })}
                            className="h-3.5 w-3.5 accent-[var(--tz-accent)]"
                          />
                          Capture the full scrollable page instead of the viewport
                        </label>
                      ) : null}

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
                        <div className="flex items-center gap-2">
                          <label htmlFor={`step-retries-${index}`} className="text-[11px] text-muted">
                            Retries
                          </label>
                          <Input
                            id={`step-retries-${index}`}
                            type="number"
                            min={0}
                            max={3}
                            value={step.retries ?? ''}
                            onChange={(event) => updateStep(index, { retries: event.target.value === '' ? undefined : Number(event.target.value) })}
                            placeholder={String(journey.executionConfig.retries)}
                            className="h-7 w-16 font-mono text-[11px]"
                            title="Extra attempts for non-assertion actions. Assertions are never retried."
                          />
                          {errorFor('retries') ? <span className="font-mono text-[11px] text-failure">{errorFor('retries')}</span> : null}
                        </div>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => void run(step.id)}
                          disabled={running || saving || index === 0}
                          title={index === 0 ? 'Runs from the first step' : 'Run from this step. Earlier steps are recorded as SKIPPED.'}
                          data-testid={`step-run-${index}`}
                        >
                          <Play aria-hidden="true" className="h-3 w-3" />
                          Run from here
                        </Button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}

          <div className="mt-4">
            <Button variant="secondary" onClick={addStep} className="w-full border-dashed">
              <Plus aria-hidden="true" className="h-4 w-4" />
              Add step
            </Button>
          </div>
        </div>

        <aside className="space-y-4">
          {/* Validation status */}
          <section className="rounded-lg border border-line bg-surface p-4" aria-live="polite" data-testid="validation-panel">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">Validation</h2>
              {allErrors.length === 0 && (showValid || (clientValidation.ok && !serverChecked)) ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-success/30 bg-success/10 px-2 py-0.5 text-[11px] font-semibold text-success">
                  <Check aria-hidden="true" className="h-3 w-3" />
                  Schema valid
                </span>
              ) : allErrors.length > 0 ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-failure/30 bg-failure/10 px-2 py-0.5 text-[11px] font-semibold text-failure">
                  <TriangleAlert aria-hidden="true" className="h-3 w-3" />
                  {allErrors.length} error{allErrors.length === 1 ? '' : 's'}
                </span>
              ) : (
                <span className="font-mono text-[11px] text-muted">not checked on server</span>
              )}
            </div>
            {showValid ? (
              <p className="mt-2 text-xs text-muted">Schema and URL policy checks passed on the server. {warnings.length === 0 ? 'Ready to save and run.' : ''}</p>
            ) : (
              <p className="mt-2 text-xs text-muted">
                Inline checks run as you type. Click <strong className="font-medium text-fg">Validate</strong> to also check URLs against this project&apos;s
                allowed origins (offline DNS).
              </p>
            )}
            {generalErrors.length > 0 ? (
              <ul className="mt-3 space-y-1.5">
                {generalErrors.map((error, index) => (
                  <li key={index} className="rounded-md border border-failure/25 bg-failure/10 px-2.5 py-1.5 font-mono text-[11px] text-failure">
                    {error.path}: {error.message}
                  </li>
                ))}
              </ul>
            ) : null}
            {allErrors.some((error) => error.path.startsWith('steps[')) ? (
              <p className="mt-3 text-[11px] text-failure">Step errors are shown inline on the affected step cards.</p>
            ) : null}
            {warnings.length > 0 ? (
              <ul className="mt-3 space-y-1.5">
                {warnings.map((warning, index) => (
                  <li key={index} className="rounded-md border border-warning/25 bg-warning/10 px-2.5 py-1.5 text-[11px] text-warning">
                    {warning}
                  </li>
                ))}
              </ul>
            ) : null}
          </section>

          {/* Journey metadata */}
          <section className="rounded-lg border border-line bg-surface p-4">
            <h2 className="text-sm font-semibold">Journey settings</h2>
            <div className="mt-3 space-y-3">
              <Field label="Name" htmlFor="editor-name" error={generalErrors.find((error) => error.path === 'name')?.message}>
                <Input id="editor-name" value={name} onChange={(event) => { markChanged(); setName(event.target.value); }} maxLength={120} className="h-8 text-xs" />
              </Field>
              <Field label="Description" htmlFor="editor-description" error={generalErrors.find((error) => error.path === 'description')?.message}>
                <Textarea id="editor-description" value={description} onChange={(event) => { markChanged(); setDescription(event.target.value); }} rows={3} maxLength={1000} className="text-xs" />
              </Field>
              <Field
                label="Base URL override (optional)"
                htmlFor="editor-base-url"
                error={generalErrors.find((error) => error.path === 'baseUrl')?.message}
                hint="Must still be an allowed origin for this project."
              >
                <Input
                  id="editor-base-url"
                  value={baseUrl}
                  onChange={(event) => { markChanged(); setBaseUrl(event.target.value); }}
                  placeholder={journey.projectBaseUrl}
                  className="h-8 font-mono text-xs"
                />
              </Field>
              <Field label="Status" htmlFor="editor-status" hint="Status is stored with the journey. The worker runs drafts too if they are valid.">
                <Select id="editor-status" value={status} onChange={(event) => { setStatus(event.target.value); }} className="h-8 text-xs">
                  <option value="DRAFT">Draft</option>
                  <option value="ACTIVE">Active</option>
                  <option value="ARCHIVED">Archived</option>
                </Select>
              </Field>
            </div>
          </section>

          <section className="rounded-lg border border-line bg-surface p-4 text-xs text-muted">
            <h2 className="text-sm font-semibold text-fg">This project&apos;s run configuration</h2>
            <dl className="mt-2 grid grid-cols-2 gap-y-1.5 font-mono text-[11px]">
              <dt className="text-muted">viewport</dt>
              <dd>{journey.executionConfig.viewport.width}×{journey.executionConfig.viewport.height}</dd>
              <dt className="text-muted">global timeout</dt>
              <dd>{journey.executionConfig.globalTimeoutMs} ms</dd>
              <dt className="text-muted">step timeout</dt>
              <dd>{journey.executionConfig.stepTimeoutMs} ms</dd>
              <dt className="text-muted">failure policy</dt>
              <dd>{journey.executionConfig.failurePolicy}</dd>
              <dt className="text-muted">screenshots</dt>
              <dd>{journey.executionConfig.screenshotPolicy}</dd>
              <dt className="text-muted">visual threshold</dt>
              <dd>{journey.executionConfig.visualThreshold}%</dd>
            </dl>
            <Link href={`/projects/${journey.projectId}`} className="mt-3 inline-block font-medium text-accent hover:underline">
              Change project settings
            </Link>
          </section>

          <section className="rounded-lg border border-line bg-surface p-4">
            <h2 className="text-sm font-semibold">Recent executions</h2>
            {recent.length === 0 ? (
              <p className="mt-2 text-xs text-muted">Not run yet. Use “Run journey” to create a real execution.</p>
            ) : (
              <ul className="mt-2.5 space-y-2">
                {recent.map((execution) => (
                  <li key={execution.id} className="flex items-center justify-between gap-2">
                    <Link href={`/executions/${execution.id}`} className="min-w-0 flex-1 text-xs hover:underline">
                      <StatusBadge status={execution.status} />
                      <span className="ml-2 font-mono text-[10.5px] text-muted">{formatRelative(execution.createdAt)}</span>
                    </Link>
                    <Link href={`/executions/${execution.id}`} className="text-[11px] font-semibold text-accent hover:underline">
                      Report
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <button
            type="button"
            className="w-full rounded-lg border border-dashed border-line px-3 py-2 text-left text-xs text-muted hover:border-failure/40 hover:text-failure"
            onClick={async () => {
              if (!window.confirm('Delete this journey and all of its executions, baselines and stored screenshots?')) return;
              try {
                await apiFetch(`/api/journeys/${journey.id}`, { method: 'DELETE' });
                toast({ title: 'Journey deleted', variant: 'success' });
                router.push(`/projects/${journey.projectId}`);
                router.refresh();
              } catch (error) {
                toast({ title: 'Could not delete journey', description: errorMessage(error), variant: 'error' });
              }
            }}
          >
            Delete this journey…
          </button>
        </aside>
      </div>
    </PageShell>
  );
}
