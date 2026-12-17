import { describe, expect, it } from 'vitest';
import { authorizeUrl, classifyAddress, isBlockedAddress, isLoopbackAddress, validateProjectBaseUrl } from './url-policy';

const publicResolve = async () => ['93.184.216.34'];

describe('address classification', () => {
  it('classifies loopback addresses', () => {
    for (const address of ['127.0.0.1', '127.255.255.254', '::1', '::ffff:127.0.0.1']) {
      expect(isLoopbackAddress(address), address).toBe(true);
    }
  });

  it('blocks private, link-local, metadata, CGNAT, multicast and reserved ranges', () => {
    const blocked = [
      '0.0.0.0',
      '10.0.0.1',
      '10.255.255.255',
      '100.64.0.1',
      '169.254.169.254',
      '172.16.0.1',
      '172.31.255.255',
      '192.168.0.1',
      '192.168.255.255',
      '224.0.0.1',
      '240.0.0.1',
      '255.255.255.255',
      '::',
      'fc00::1',
      'fd12:3456::1',
      'fe80::1',
      'ff02::1',
      '::ffff:10.0.0.5',
      '::ffff:169.254.169.254',
      'not-an-ip',
    ];
    for (const address of blocked) {
      expect(isBlockedAddress(address), address).toBe(true);
    }
  });

  it('treats public addresses as neither loopback nor blocked', () => {
    for (const address of ['8.8.8.8', '1.1.1.1', '93.184.216.34', '172.32.0.1', '2606:4700:4700::1111']) {
      const cls = classifyAddress(address);
      expect(cls.kind, address).toBe('public');
    }
  });
});

describe('project base URL validation', () => {
  it('accepts http and https URLs', () => {
    const result = validateProjectBaseUrl('https://shop.example.com/store');
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.url.origin).toBe('https://shop.example.com');
    expect(validateProjectBaseUrl('http://localhost:3001').ok).toBe(true);
  });

  it('rejects unsupported schemes, credentials and malformed values', () => {
    for (const raw of ['javascript:alert(1)', 'file:///etc/passwd', 'data:text/html,<h1>x</h1>', 'ftp://example.com', 'https://user:pass@example.com', 'not a url', '']) {
      const result = validateProjectBaseUrl(raw);
      expect(result.ok, raw).toBe(false);
    }
  });
});

describe('authorizeUrl', () => {
  const baseOptions = {
    baseUrl: 'https://app.example.com',
    allowedOrigins: ['https://cdn.example.com'],
    allowLocalOrigins: false,
    resolve: publicResolve,
  };

  it('allows the project origin and explicitly allowlisted origins, including relative URLs', async () => {
    expect((await authorizeUrl('https://app.example.com/checkout', baseOptions)).allowed).toBe(true);
    expect((await authorizeUrl('/orders/1', baseOptions, { base: 'https://app.example.com' })).allowed).toBe(true);
    expect((await authorizeUrl('https://cdn.example.com/assets/a.css', baseOptions)).allowed).toBe(true);
  });

  it('rejects origins that are not allowlisted', async () => {
    const decision = await authorizeUrl('https://evil.example.com/phish', baseOptions);
    expect(decision.allowed).toBe(false);
    expect(decision.code).toBe('ORIGIN_NOT_ALLOWED');
    // A lookalike host containing the allowed origin as a substring is also rejected.
    const lookalike = await authorizeUrl('https://app.example.com.evil.test/', baseOptions);
    expect(lookalike.allowed).toBe(false);
    expect(lookalike.code).toBe('ORIGIN_NOT_ALLOWED');
  });

  it('rejects unsupported schemes and embedded credentials even on allowlisted hosts', async () => {
    for (const raw of ['javascript:alert(1)', 'file:///etc/passwd', 'data:text/html,hi', 'ftp://app.example.com/']) {
      const decision = await authorizeUrl(raw, baseOptions);
      expect(decision.allowed, raw).toBe(false);
      expect(decision.code, raw).toBe('UNSUPPORTED_SCHEME');
    }
    const credentials = await authorizeUrl('https://user:pass@app.example.com/', baseOptions);
    expect(credentials.allowed).toBe(false);
    expect(credentials.code).toBe('CREDENTIALS_IN_URL');
  });

  it('blocks DNS answers that point to metadata, private or mixed private/public addresses', async () => {
    const metadata = await authorizeUrl('https://app.example.com/', {
      ...baseOptions,
      resolve: async () => ['169.254.169.254'],
    });
    expect(metadata.allowed).toBe(false);
    expect(metadata.code).toBe('DESTINATION_BLOCKED');
    expect(metadata.reason).toContain('169.254.169.254');

    const mixed = await authorizeUrl('https://app.example.com/', {
      ...baseOptions,
      resolve: async () => ['93.184.216.34', '10.1.2.3'],
    });
    expect(mixed.allowed).toBe(false);
    expect(mixed.code).toBe('DESTINATION_BLOCKED');

    const rebinding = await authorizeUrl('https://app.example.com/', {
      ...baseOptions,
      resolve: async () => ['192.168.1.20'],
    });
    expect(rebinding.allowed).toBe(false);
  });

  it('rejects loopback destinations when local origins are disabled', async () => {
    const options = { ...baseOptions, baseUrl: 'http://localhost:3001', resolve: async () => ['127.0.0.1'] };
    const denied = await authorizeUrl('http://localhost:3001/', options);
    expect(denied.allowed).toBe(false);
    expect(denied.code).toBe('DESTINATION_BLOCKED');

    const allowed = await authorizeUrl('http://localhost:3001/', { ...options, allowLocalOrigins: true });
    expect(allowed.allowed).toBe(true);
  });

  it('fails closed when DNS resolution fails or returns no address', async () => {
    const failed = await authorizeUrl('https://app.example.com/', {
      ...baseOptions,
      resolve: async () => {
        throw new Error('ENOTFOUND');
      },
    });
    expect(failed.allowed).toBe(false);
    expect(failed.code).toBe('DNS_FAILED');

    const empty = await authorizeUrl('https://app.example.com/', { ...baseOptions, resolve: async () => [] });
    expect(empty.allowed).toBe(false);
    expect(empty.code).toBe('DNS_FAILED');
  });

  it('offline mode skips DNS for public hostnames but still classifies literal IPs and localhost', async () => {
    const offline = await authorizeUrl('https://app.example.com/', baseOptions, { resolveDns: false });
    expect(offline.allowed).toBe(true);

    const literal = await authorizeUrl('https://127.0.0.1/', {
      ...baseOptions,
      baseUrl: 'https://127.0.0.1',
      resolve: async () => ['93.184.216.34'],
    }, { resolveDns: false });
    expect(literal.allowed).toBe(false);
    expect(literal.code).toBe('DESTINATION_BLOCKED');

    const offlineLocal = await authorizeUrl('http://localhost:3001/', { ...baseOptions, baseUrl: 'http://localhost:3001' }, { resolveDns: false });
    expect(offlineLocal.allowed).toBe(false);
    expect(offlineLocal.code).toBe('DESTINATION_BLOCKED');
  });
});
