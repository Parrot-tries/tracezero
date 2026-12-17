import type { JourneyStep } from './journey';

/** Starter templates available in the journey editor. All are ordinary journeys. */
export interface JourneyTemplate {
  id: string;
  name: string;
  description: string;
  steps: JourneyStep[];
}

export const JOURNEY_TEMPLATES: JourneyTemplate[] = [
  {
    id: 'blank',
    name: 'Blank journey',
    description: 'One navigate step. Build the journey yourself.',
    steps: [{ id: 'step-1', action: 'navigate', url: '/', label: 'Open start page' }],
  },
  {
    id: 'page-check',
    name: 'Page loads',
    description: 'Navigate, wait for the main element, assert title text and URL.',
    steps: [
      { id: 'step-1', action: 'navigate', url: '/' },
      { id: 'step-2', action: 'assertVisible', selector: 'main' },
      { id: 'step-3', action: 'assertUrl', expectedUrl: '/', urlMatch: 'exact' },
      { id: 'step-4', action: 'screenshot', label: 'Capture final page' },
    ],
  },
  {
    id: 'form-submit',
    name: 'Form submission',
    description: 'Fill fields, submit, and verify the resulting state.',
    steps: [
      { id: 'step-1', action: 'navigate', url: '/' },
      { id: 'step-2', action: 'fill', selector: 'input[name="email"]', value: 'user@example.com' },
      { id: 'step-3', action: 'click', selector: 'button[type="submit"]' },
      { id: 'step-4', action: 'assertVisible', selector: '[data-testid="success"]' },
      { id: 'step-5', action: 'screenshot' },
    ],
  },
];

/** Rough selector sanity check used by the editor's inline hints. */
export function selectorLooksValid(selector: string): boolean {
  const trimmed = selector.trim();
  if (!trimmed) return false;
  if (!/^[[#.(a-zA-Z*_:]/.test(trimmed)) return false;
  let depth = 0;
  for (const ch of trimmed) {
    if (ch === '[' || ch === '(') depth += 1;
    if (ch === ']' || ch === ')') depth -= 1;
    if (depth < 0) return false;
  }
  return depth === 0;
}
