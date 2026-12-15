import { describe, expect, it } from 'vitest';
import { evaluateDeadlineGate } from '../domain/deadlineGate.js';

describe('Strict Deadline & Status Verification Gate', () => {
  const fixedNow = new Date('2026-12-15T12:00:00.000Z');

  it('accepts a valid future UTC deadline', () => {
    const res = evaluateDeadlineGate(
      {
        officialUrl: 'https://grants.example.org/open-call',
        title: 'Open Builder Grant',
        status: 'open',
        deadlineIso: '2026-12-26',
        isRolling: false,
        rawText: 'Applications open until Dec 26.',
      },
      fixedNow
    );
    expect(res.passed).toBe(true);
  });

  it('accepts deadline equal to today UTC', () => {
    const res = evaluateDeadlineGate(
      {
        officialUrl: 'https://grants.example.org/closing-today',
        status: 'open',
        deadlineIso: '2026-12-15',
        isRolling: false,
      },
      fixedNow
    );
    expect(res.passed).toBe(true);
  });

  it('accepts rolling opportunity with null deadlineIso', () => {
    const res = evaluateDeadlineGate(
      {
        officialUrl: 'https://emergentventures.org/fellowships/indie',
        status: 'open',
        deadlineIso: null,
        isRolling: true,
        rawText: 'Rolling applications accepted year-round.',
      },
      fixedNow
    );
    expect(res.passed).toBe(true);
  });

  it('rejects expired date-only deadline (< todayUTC)', () => {
    const res = evaluateDeadlineGate(
      {
        officialUrl: 'https://grants.example.org/old',
        status: 'open',
        deadlineIso: '2026-12-14',
        isRolling: false,
      },
      fixedNow
    );
    expect(res.passed).toBe(false);
    if (!res.passed) expect(res.reason).toBe('expired_deadline');
  });

  it('rejects expired ISO timestamp deadline', () => {
    const res = evaluateDeadlineGate(
      {
        officialUrl: 'https://grants.example.org/old-ts',
        status: 'open',
        deadlineIso: '2026-12-15T11:59:59.000Z',
        isRolling: false,
      },
      fixedNow
    );
    expect(res.passed).toBe(false);
  });

  it('rejects closed / ended / winners_announced statuses even with future date', () => {
    for (const status of ['closed', 'ended', 'expired', 'winners_announced']) {
      const res = evaluateDeadlineGate(
        {
          officialUrl: 'https://hack.example.org/event',
          status,
          deadlineIso: '2027-01-15',
          isRolling: false,
        },
        fixedNow
      );
      expect(res.passed).toBe(false);
    }
  });

  it('rejects explicit closure phrases in scraped text', () => {
    const res = evaluateDeadlineGate(
      {
        officialUrl: 'https://hack.example.org/spring',
        status: 'open',
        deadlineIso: '2027-01-15',
        isRolling: false,
        rawText: 'Thank you for participating! Winners announced on our blog.',
      },
      fixedNow
    );
    expect(res.passed).toBe(false);
  });

  it('rejects candidates missing both deadlineIso and isRolling', () => {
    const res = evaluateDeadlineGate(
      {
        officialUrl: 'https://ambiguous.example.org/program',
        status: 'open',
        deadlineIso: null,
        isRolling: false,
      },
      fixedNow
    );
    expect(res.passed).toBe(false);
    if (!res.passed) expect(res.reason).toBe('missing_deadline_and_not_rolling');
  });

  it('rejects non-HTTPS or private officialUrl', () => {
    const res = evaluateDeadlineGate(
      {
        officialUrl: 'http://grants.example.org/insecure',
        status: 'open',
        deadlineIso: '2027-01-15',
        isRolling: false,
      },
      fixedNow
    );
    expect(res.passed).toBe(false);
    if (!res.passed) expect(res.reason).toBe('unsafe_or_invalid_url');
  });
});
