import { describe, expect, it } from 'vitest';
import {
  canTransitionExecution,
  canTransitionStep,
  isExecutionStatus,
  isTerminalExecutionStatus,
  EXECUTION_STATUSES,
} from './status';
import {
  defaultProjectSettings,
  parseExecutionConfig,
  parseProjectSettings,
  resolveExecutionConfig,
  serializeExecutionConfig,
} from './config';

describe('execution and step status machines', () => {
  it('allows only valid execution transitions', () => {
    expect(canTransitionExecution('QUEUED', 'RUNNING')).toBe(true);
    expect(canTransitionExecution('QUEUED', 'CANCELLED')).toBe(true);
    expect(canTransitionExecution('RUNNING', 'PASSED')).toBe(true);
    expect(canTransitionExecution('RUNNING', 'TIMED_OUT')).toBe(true);
    expect(canTransitionExecution('RUNNING', 'ERROR')).toBe(true);
    expect(canTransitionExecution('QUEUED', 'PASSED')).toBe(false);
    expect(canTransitionExecution('QUEUED', 'FAILED')).toBe(false);
    expect(canTransitionExecution('PASSED', 'FAILED')).toBe(false);
    expect(canTransitionExecution('FAILED', 'PASSED')).toBe(false);
  });

  it('treats finished states as terminal with no outgoing transitions', () => {
    for (const status of EXECUTION_STATUSES) {
      const terminal = ['PASSED', 'FAILED', 'CANCELLED', 'TIMED_OUT', 'ERROR'].includes(status);
      expect(isTerminalExecutionStatus(status)).toBe(terminal);
      if (terminal) {
        for (const next of EXECUTION_STATUSES) {
          expect(canTransitionExecution(status, next)).toBe(false);
        }
      }
    }
    expect(isExecutionStatus('RUNNING')).toBe(true);
    expect(isExecutionStatus('DONE')).toBe(false);
  });

  it('allows only valid step transitions', () => {
    expect(canTransitionStep('PENDING', 'RUNNING')).toBe(true);
    expect(canTransitionStep('PENDING', 'SKIPPED')).toBe(true);
    expect(canTransitionStep('RUNNING', 'PASSED')).toBe(true);
    expect(canTransitionStep('RUNNING', 'FAILED')).toBe(true);
    expect(canTransitionStep('PASSED', 'FAILED')).toBe(false);
    expect(canTransitionStep('FAILED', 'PASSED')).toBe(false);
    expect(canTransitionStep('SKIPPED', 'RUNNING')).toBe(false);
  });
});

describe('execution configuration', () => {
  it('returns defaults and always includes the project base origin in the allowlist', () => {
    const config = resolveExecutionConfig('https://shop.example.com/store', null);
    expect(config.browser).toBe('chromium');
    expect(config.viewport).toEqual({ width: 1280, height: 800 });
    expect(config.globalTimeoutMs).toBe(60_000);
    expect(config.stepTimeoutMs).toBe(10_000);
    expect(config.failurePolicy).toBe('stop');
    expect(config.screenshotPolicy).toBe('failure');
    expect(config.visualThreshold).toBe(0.5);
    expect(config.allowedOrigins).toEqual(['https://shop.example.com']);
  });

  it('merges extra allowed origins and de-duplicates them', () => {
    const settings = JSON.stringify({ allowedOrigins: ['https://cdn.example.com', 'https://shop.example.com', 'https://cdn.example.com'] });
    const config = resolveExecutionConfig('https://shop.example.com', settings);
    expect(config.allowedOrigins).toEqual(['https://shop.example.com', 'https://cdn.example.com']);
  });

  it('falls back to defaults for malformed or invalid stored settings (including an invalid stored origin)', () => {
    expect(parseProjectSettings('{not json')).toEqual(defaultProjectSettings());
    expect(parseProjectSettings(JSON.stringify({ viewport: { width: 10, height: 10 } }))).toEqual(defaultProjectSettings());
    expect(parseProjectSettings(JSON.stringify({ unknownKey: true }))).toEqual(defaultProjectSettings());
    expect(parseProjectSettings(JSON.stringify({ allowedOrigins: ['not a url'] }))).toEqual(defaultProjectSettings());
    const config = resolveExecutionConfig('https://shop.example.com', JSON.stringify({ allowedOrigins: ['not a url', 'https://ok.example.com'] }));
    expect(config.allowedOrigins).toEqual(['https://shop.example.com']);
  });

  it('round-trips a serialized execution snapshot and rejects corrupt snapshots', () => {
    const config = resolveExecutionConfig('https://shop.example.com', JSON.stringify({ retries: 1, screenshotPolicy: 'every-step', visualThreshold: 2.5 }));
    const restored = parseExecutionConfig(serializeExecutionConfig(config));
    expect(restored).toEqual(config);
    expect(parseExecutionConfig('{broken')).toBeNull();
    expect(parseExecutionConfig(JSON.stringify({ ...config, stepTimeoutMs: 1 }))).toBeNull();
    expect(parseExecutionConfig(null)).toBeNull();
  });
});
