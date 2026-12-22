import { resolve } from 'node:path';
import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
	plugins: [tailwindcss(), sveltekit()],
	resolve: {
		alias: {
			$lib: resolve(import.meta.dirname, 'src/lib')
		}
	},
	test: {
		expect: { requireAssertions: true },
		environment: 'node',
		include: ['src/lib/features/**/*.{test,spec}.ts']
	}
});
