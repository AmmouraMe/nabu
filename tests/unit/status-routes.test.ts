import { describe, expect, it } from 'vitest';
import { GET as ping } from '../../src/routes/api/status/ping/+server';
import { POST as check } from '../../src/routes/api/cron/status-check/+server';
import { websiteProbeFrom } from '../../src/lib/status/probe';
import { createSqliteD1 } from '../helpers/sqlite-d1';

const call = async (
	env: Record<string, unknown>,
	auth?: string,
	query = ''
): Promise<number | undefined> => {
	try {
		return (
			await check({
				request: new Request(`https://x.test/api/cron/status-check${query}`, {
					method: 'POST',
					headers: auth ? { authorization: auth } : {}
				}),
				platform: { env },
				url: new URL(`https://x.test/api/cron/status-check${query}`)
			} as never)
		).status;
	} catch (e) {
		return (e as { status?: number }).status;
	}
};

describe('status routes', () => {
	it('answers the outside probe without touching the database', async () => {
		const response = await (ping as () => Response)();
		expect(response.status).toBe(200);
		expect(response.headers.get('cache-control')).toBe('no-store');
	});

	it('reads the probe from the query string', () => {
		expect(websiteProbeFrom(new URLSearchParams('web=ok&ms=120&http=200'))).toEqual({
			ok: true,
			ms: 120,
			httpStatus: 200
		});
		expect(websiteProbeFrom(new URLSearchParams('web=fail'))?.ok).toBe(false);
		expect(websiteProbeFrom(new URLSearchParams('web=maybe'))).toBeNull();
		expect(websiteProbeFrom(new URLSearchParams('ms=1'))).toBeNull();
	});

	it('refuses a check without the cron secret', async () => {
		expect(await call({ DB: {} })).toBe(503);
		expect(await call({ CRON_SECRET: 's', DB: {} })).toBe(401);
		expect(await call({ CRON_SECRET: 's', DB: {} }, 'Bearer wrong')).toBe(401);
	});

	it('records one round when the secret matches', async () => {
		const db = createSqliteD1();
		expect(await call({ CRON_SECRET: 's', DB: db }, 'Bearer s', '?web=ok&ms=50&http=200')).toBe(
			200
		);
		const row = await db
			.prepare('SELECT status FROM status_components WHERE id = ?')
			.bind('website')
			.first();
		expect(row).toBeTruthy();
	});
});
