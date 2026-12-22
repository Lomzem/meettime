import { defineConfig } from '@playwright/test';

function normalizeBasePath(raw: string | undefined): string {
	const trimmed = raw?.trim() ?? '';
	if (!trimmed || trimmed === '/') return '/';
	const withLeading = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
	return withLeading.endsWith('/') ? withLeading : `${withLeading}/`;
}

const basePath = normalizeBasePath(process.env.BASE_PATH);
const port = Number(process.env.PORT ?? '4173');
const baseURL = `http://127.0.0.1:${port}${basePath}`;

export default defineConfig({
	fullyParallel: true,
	testMatch: '**/*.e2e.{ts,js}',
	use: {
		baseURL,
		channel: process.env.PLAYWRIGHT_CHANNEL || undefined
	},
	webServer: {
		command: 'bun scripts/serve-test-build.ts',
		url: baseURL,
		reuseExistingServer: !process.env.CI
	}
});
