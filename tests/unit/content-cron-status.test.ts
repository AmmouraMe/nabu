import { describe, expect, it, vi } from 'vitest';
import worker, { probeWebsite, CRON_STATUS_CHECK } from '../../workers/content-cron/src/index';

const env = { NABU_CRON_URL: 'https://nabu.example/api/cron/content', CRON_SECRET: 's' };

describe('content-cron status probe', () => {
	it('reports ok with latency and http status, probing the ping route on the same origin', async () => {
		const fetcher = vi.fn(async (..._a: unknown[]) => new Response('ok', { status: 200 }));
		const query = await probeWebsite(env, fetcher as unknown as typeof fetch);
		expect(query).toMatch(/^\?web=ok&ms=\d+&http=200$/);
		expect(fetcher.mock.calls[0][0]).toBe('https://nabu.example/api/status/ping');
	});

	it('reports fail on a non-2xx answer and on a thrown fetch', async () => {
		const bad = vi.fn(async () => new Response('no', { status: 503 }));
		expect(await probeWebsite(env, bad as unknown as typeof fetch)).toMatch(
			/^\?web=fail&.*http=503$/
		);
		const boom = vi.fn(async () => {
			throw new Error('down');
		});
		expect(await probeWebsite(env, boom as unknown as typeof fetch)).toBe('?web=fail');
	});

	it('sends the every-minute trigger to the status check, not the content calendar', async () => {
		const calls: string[] = [];
		vi.stubGlobal(
			'fetch',
			vi.fn(async (url: string, init?: RequestInit) => {
				calls.push(`${init?.method ?? 'GET'} ${url}`);
				return new Response('{}', { status: 200 });
			})
		);
		const waits: Promise<unknown>[] = [];
		await worker.scheduled({ cron: CRON_STATUS_CHECK }, env, { waitUntil: (p) => waits.push(p) });
		await Promise.all(waits);
		vi.unstubAllGlobals();
		expect(calls[0]).toBe('GET https://nabu.example/api/status/ping');
		expect(calls[1]).toMatch(/^POST https:\/\/nabu\.example\/api\/cron\/status-check\?web=ok/);
		expect(calls.some((c) => c.includes('/api/cron/content'))).toBe(false);
	});
});
