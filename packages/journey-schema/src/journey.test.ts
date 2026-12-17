import { describe, expect, it } from 'vitest';
import {
  JOURNEY_ACTIONS,
  JOURNEY_SCHEMA_VERSION,
  createEmptyJourney,
  nextStepId,
  validateJourney,
  type JourneyStep,
} from './journey';
import { JOURNEY_TEMPLATES } from './templates';

const validSteps: JourneyStep[] = [
  { id: 's1', action: 'navigate', url: '/' },
  { id: 's2', action: 'click', selector: '#open' },
  { id: 's3', action: 'fill', selector: '#email', value: 'demo@store.test' },
  { id: 's4', action: 'select', selector: '#country', value: 'DE' },
  { id: 's5', action: 'check', selector: '#terms' },
  { id: 's6', action: 'uncheck', selector: '#newsletter' },
  { id: 's7', action: 'wait', selector: '#panel' },
  { id: 's8', action: 'assertVisible', selector: '#panel' },
  { id: 's9', action: 'assertHidden', selector: '#spinner' },
  { id: 's10', action: 'assertText', selector: '#total', expectedText: '$149.00' },
  { id: 's11', action: 'assertUrl', expectedUrl: '/checkout' },
  { id: 's12', action: 'screenshot', fullPage: true },
  { id: 's13', action: 'assertCount', selector: '.row', expectedCount: 3 },
  { id: 's14', action: 'assertEnabled', selector: '#pay' },
  { id: 's15', action: 'assertDisabled', selector: '#submit' },
];

function journeyWith(steps: unknown) {
  return { version: 1, name: 'Test journey', description: 'desc', steps };
}

describe('journey schema', () => {
  it('supports exactly the 15 documented actions and accepts a journey that uses each one', () => {
    expect(JOURNEY_ACTIONS).toHaveLength(15);
    expect(new Set(validSteps.map((step) => step.action))).toEqual(new Set(JOURNEY_ACTIONS));
    const result = validateJourney(journeyWith(validSteps));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.journey.steps).toHaveLength(15);
      expect(result.journey.version).toBe(JOURNEY_SCHEMA_VERSION);
    }
  });

  it('rejects an empty step list', () => {
    const result = validateJourney(journeyWith([]));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors[0]).toMatchObject({ path: 'steps', message: expect.stringContaining('at least one step') });
  });

  it('rejects unknown action types with a readable message', () => {
    const result = validateJourney(journeyWith([{ id: 's1', action: 'evaluateScript', selector: 'body' }]));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      const error = result.errors.find((issue) => issue.path === 'steps[0].action');
      expect(error?.message).toContain('Unsupported action type "evaluateScript"');
    }
  });

  it('rejects arbitrary script fields on a step (strict object)', () => {
    const result = validateJourney(journeyWith([{ id: 's1', action: 'click', selector: '#a', script: 'alert(1)' }]));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.some((issue) => issue.path.startsWith('steps[0]'))).toBe(true);
    }
  });

  it('reports missing required fields per action with the step path', () => {
    const result = validateJourney(
      journeyWith([
        { id: 's1', action: 'fill', selector: '#email' },
        { id: 's2', action: 'assertText', selector: '#total' },
        { id: 's3', action: 'assertCount', selector: '.row' },
        { id: 's4', action: 'navigate' },
      ]),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      const paths = result.errors.map((issue) => issue.path);
      expect(paths).toContain('steps[0].value');
      expect(paths).toContain('steps[1].expectedText');
      expect(paths).toContain('steps[2].expectedCount');
      expect(paths).toContain('steps[3].url');
    }
  });

  it('rejects duplicate step ids and identifies both steps', () => {
    const result = validateJourney(
      journeyWith([
        { id: 'dup', action: 'navigate', url: '/' },
        { id: 'dup', action: 'assertVisible', selector: 'h1' },
      ]),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      const duplicate = result.errors.find((issue) => issue.path === 'steps[1].id');
      expect(duplicate?.message).toContain('Duplicate step id "dup"');
    }
  });

  it('rejects unsupported schema versions, missing names and non-object input', () => {
    expect(validateJourney({ version: 2, name: 'x', steps: [{ id: 's1', action: 'navigate', url: '/' }] }).ok).toBe(false);
    expect(validateJourney({ version: 1, name: '   ', steps: [{ id: 's1', action: 'navigate', url: '/' }] }).ok).toBe(false);
    const notObject = validateJourney('nope');
    expect(notObject.ok).toBe(false);
    if (!notObject.ok) expect(notObject.errors[0].message).toMatch(/object/i);
    expect(validateJourney(null).ok).toBe(false);
  });

  it('rejects invalid field values such as bad timeouts, empty selectors and non-http URLs in navigate', () => {
    const result = validateJourney(
      journeyWith([
        { id: 's1', action: 'click', selector: '' },
        { id: 's2', action: 'navigate', url: 'javascript:alert(1)' },
        { id: 's3', action: 'wait', selector: '#x', timeoutMs: 50 },
      ]),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      const paths = result.errors.map((issue) => issue.path);
      expect(paths).toContain('steps[1].url');
      expect(paths).toContain('steps[2].timeoutMs');
    }
  });

  it('builds valid journeys with createEmptyJourney and generates unused step ids', () => {
    const empty = createEmptyJourney('Fresh');
    expect(validateJourney(empty).ok).toBe(true);
    const id = nextStepId(empty.steps);
    expect(empty.steps.some((step) => step.id === id)).toBe(false);
    expect(id).toMatch(/^step-/);
  });

  it('ships templates that are all valid and uniquely identified', () => {
    const ids = JOURNEY_TEMPLATES.map((template) => template.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const template of JOURNEY_TEMPLATES) {
      const result = validateJourney({ ...journeyWith(template.steps), name: template.name, description: template.description });
      expect(result.ok, `template ${template.id} should be valid`).toBe(true);
    }
    expect(JOURNEY_TEMPLATES.some((template) => template.id === 'blank')).toBe(true);
  });
});
