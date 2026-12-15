import { describe, expect, it } from 'vitest';
import { normalizeProfileUrl } from '../../shared/types.js';
import {
  assertSafeHttpsUrl,
  InvalidUrlError,
  normalizeAndValidateProfileUrl,
} from '../security/urlValidator.js';

describe('SSRF-Safe HTTPS URL Validator & Profile Shorthand Normalization', () => {
  const blockedUrls = [
    'http://github.com/maya-chen',
    'javascript:alert(1)',
    'file:///etc/passwd',
    'data:text/html,<h1>hi</h1>',
    'https://user:pass@github.com/maya-chen',
    'https://user@github.com/maya-chen',
    'https://localhost/admin',
    'https://sub.localhost/api',
    'https://service.internal/secret',
    'https://printer.local/',
    'https://intranet/',
    'https://127.0.0.1/admin',
    'https://127.12.34.56/',
    'https://0.0.0.0/',
    'https://10.0.0.1/internal',
    'https://100.64.0.1/',
    'https://172.16.0.1/status',
    'https://172.31.255.254/',
    'https://192.168.1.1/router',
    'https://169.254.169.254/latest/meta-data/',
    'https://[::1]/',
    'https://[::]/',
    'https://[fc00::1]/',
    'https://[fd12:3456::1]/',
    'https://[fe80::1]/',
    'https://[::ffff:127.0.0.1]/',
    'https://[::ffff:169.254.169.254]/',
    'https://2130706433/',
    'https://0x7f000001/',
    'https://0177.0.0.1/',
  ];

  for (const url of blockedUrls) {
    it(`rejects unsafe URL: ${url}`, () => {
      expect(() => assertSafeHttpsUrl(url)).toThrow(InvalidUrlError);
    });
  }

  it('accepts valid public HTTPS URLs', () => {
    expect(assertSafeHttpsUrl('https://github.com/maya-chen')).toBe(
      'https://github.com/maya-chen'
    );
    expect(assertSafeHttpsUrl('https://builders.mozilla.org/grants/open-ai-tooling')).toBe(
      'https://builders.mozilla.org/grants/open-ai-tooling'
    );
  });

  it('normalizes bare github.com/handle shorthand to https:// without auto-upgrading http://', () => {
    expect(normalizeProfileUrl('github.com/maya-chen')).toBe('https://github.com/maya-chen');
    expect(normalizeAndValidateProfileUrl('  github.com/maya-chen  ')).toBe(
      'https://github.com/maya-chen'
    );

    // Explicit http:// must NOT be auto-upgraded and must fail validation
    expect(normalizeProfileUrl('http://github.com/maya-chen')).toBe('http://github.com/maya-chen');
    expect(() => normalizeAndValidateProfileUrl('http://github.com/maya-chen')).toThrow(
      InvalidUrlError
    );
  });
});
