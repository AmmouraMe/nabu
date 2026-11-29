import { error, json } from '@sveltejs/kit';
import { bearerToken, secretsEqual } from '$lib/server/secret-compare';
import { recordStatus } from '$lib/server/status';
import type { WebsiteProbe } from '$lib/status/logic';
import type { RequestHandler } from './$types';

/**
 * What the cron Worker saw when it fetched `/api/status/ping` from outside, as query
 * parameters on its call: `?web=ok|fail&ms=120&http=200`. Absent (a manual run) means no
 * outside view this round, and the website counts as up because the check itself just ran
 * inside it.
 */
export function websiteProbeFrom(params: URLSearchParams): WebsiteProbe | null {
	const web = params.get('web');
	if (web !== 'ok' && web !== 'fail') return null;
	const number = (raw: string | null) => (raw && /^\d{1,7}$/.test(raw) ? Number(raw) : null);
	return { ok: web === 'ok', ms: number(params.get('ms')), httpStatus: number(params.get('http')) };
}

/**
 * One round of the public status page's checks, every minute. Called by the cron Worker with
 * `Authorization: Bearer <CRON_SECRET>`. Its absence is itself a signal: /status says "Status
 * checks are delayed" when the newest round is more than five minutes old.
 */
export const POST: RequestHandler = async ({ request, platform, url }) => {
	const secret = platform?.env?.CRON_SECRET;
	if (!secret) throw error(503, 'CRON_SECRET not configured');
	const token = bearerToken(request.headers.get('authorization'));
	if (!(await secretsEqual(token, secret))) throw error(401, 'Unauthorized');
	const db = platform?.env?.DB;
	if (!db) throw error(503, 'Database not available');

	const result = await recordStatus(db, { website: websiteProbeFrom(url.searchParams) });
	return json({
		components: Object.fromEntries(
			Object.entries(result.components).map(([id, c]) => [id, c.status])
		)
	});
};
