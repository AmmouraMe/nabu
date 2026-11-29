import type { WebsiteProbe } from './logic';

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
