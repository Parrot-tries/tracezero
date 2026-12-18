import { describe, expect, it } from 'vitest';
import { createEventBudget, DEFAULT_EVENT_LIMIT, MAX_EVENT_LIMIT, resolveEventLimit } from './event-limits';

describe('resolveEventLimit', () => {
  it('uses the default when unset or malformed', () => {
    expect(resolveEventLimit(undefined)).toBe(DEFAULT_EVENT_LIMIT);
    expect(resolveEventLimit('')).toBe(DEFAULT_EVENT_LIMIT);
    expect(resolveEventLimit('  ')).toBe(DEFAULT_EVENT_LIMIT);
    expect(resolveEventLimit('abc')).toBe(DEFAULT_EVENT_LIMIT);
    expect(resolveEventLimit('-1')).toBe(DEFAULT_EVENT_LIMIT);
    expect(resolveEventLimit('1.5')).toBe(DEFAULT_EVENT_LIMIT);
    expect(resolveEventLimit('12abc')).toBe(DEFAULT_EVENT_LIMIT);
  });

  it('accepts integer overrides within the supported range', () => {
    expect(resolveEventLimit('0')).toBe(0);
    expect(resolveEventLimit('250')).toBe(250);
    expect(resolveEventLimit(' 1000 ')).toBe(1000);
    expect(resolveEventLimit(String(MAX_EVENT_LIMIT))).toBe(MAX_EVENT_LIMIT);
  });

  it('falls back when the override exceeds the maximum', () => {
    expect(resolveEventLimit(String(MAX_EVENT_LIMIT + 1))).toBe(DEFAULT_EVENT_LIMIT);
    expect(resolveEventLimit('999999999999999999999')).toBe(DEFAULT_EVENT_LIMIT);
  });

  it('honours a custom fallback', () => {
    expect(resolveEventLimit(undefined, 42)).toBe(42);
    expect(resolveEventLimit('nope', 42)).toBe(42);
  });
});

describe('createEventBudget', () => {
  it('stores up to the limit and counts dropped events', () => {
    const budget = createEventBudget(3);
    expect(budget.tryStore()).toBe(true);
    expect(budget.tryStore()).toBe(true);
    expect(budget.tryStore()).toBe(true);
    expect(budget.stored).toBe(3);
    expect(budget.dropped).toBe(0);
    expect(budget.tryStore()).toBe(false);
    expect(budget.tryStore()).toBe(false);
    expect(budget.stored).toBe(3);
    expect(budget.dropped).toBe(2);
  });

  it('drops everything when the limit is zero', () => {
    const budget = createEventBudget(0);
    expect(budget.tryStore()).toBe(false);
    expect(budget.stored).toBe(0);
    expect(budget.dropped).toBe(1);
  });

  it('rejects negative or fractional limits', () => {
    expect(() => createEventBudget(-1)).toThrow(RangeError);
    expect(() => createEventBudget(1.5)).toThrow(RangeError);
  });
});
