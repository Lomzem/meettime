import adapter from '@sveltejs/adapter-static';
import { Effect } from 'effect';

function normalizeBasePath(raw) {
	const trimmed = raw?.trim() ?? '';
	if (!trimmed || trimmed === '/') return '';
	const withLeading = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
	return withLeading.replace(/\/+$/, '');
}

const base = normalizeBasePath(process.env.BASE_PATH);

/** @type {import('@sveltejs/kit').Config} */
const config = {
	vitePlugin: {
		dynamicCompileOptions: ({ filename }) =>
			filename.includes('node_modules') || filename.includes('.svelte-kit')
				? undefined
				: { runes: true }
	},
	kit: {
		adapter: adapter({
			pages: 'build',
			assets: 'build',
			fallback: undefined,
			precompress: false,
			strict: true
		}),
		paths: {
			base
		},
		prerender: {
			handleHttpError: ({ status, path, message }) => {
				if (status === 404 && path === `${base}/schedule.json`) {
					return;
				}
				Effect.runSync(Effect.fail(new Error(message)));
			}
		}
	}
};

export default config;
