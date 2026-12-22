import { resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import type { HtmlTagDescriptor, Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

const LATIN_FONT_PATTERN = /(?:geist|rubik)-latin-wght-normal-[^/]+\.woff2$/;

function normalizeBasePath(raw: string | undefined): string {
	const trimmed = raw?.trim() ?? '';
	if (!trimmed || trimmed === '/') return '/';
	const withLeading = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
	return withLeading.endsWith('/') ? withLeading : `${withLeading}/`;
}

function preloadLatinFonts(base: string): Plugin {
	return {
		name: 'preload-latin-fonts',
		transformIndexHtml: {
			order: 'post',
			handler(_html, ctx) {
				if (!ctx.bundle) return [];
				const tags: HtmlTagDescriptor[] = [];
				for (const fileName of Object.keys(ctx.bundle)) {
					if (!LATIN_FONT_PATTERN.test(fileName)) continue;
					tags.push({
						tag: 'link',
						attrs: {
							rel: 'preload',
							href: `${base}${fileName}`,
							as: 'font',
							type: 'font/woff2',
							crossorigin: 'anonymous'
						},
						injectTo: 'head'
					});
				}
				return tags;
			}
		}
	};
}

const base = normalizeBasePath(process.env.BASE_PATH);

export default defineConfig({
	base,
	plugins: [react(), tailwindcss(), preloadLatinFonts(base)],
	resolve: {
		alias: {
			'@': resolve(import.meta.dirname, 'src')
		}
	},
	test: {
		expect: { requireAssertions: true },
		environment: 'node',
		include: ['src/**/*.{test,spec}.{ts,tsx}']
	}
});
