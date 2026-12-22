import { plugin as shadcn } from '@shadcn/lint';
import tsParser from '@typescript-eslint/parser';
import svelteParser from 'svelte-eslint-parser';

const restrictedSyntax = [
	'error',
	{
		selector: 'TryStatement',
		message: 'Use Effect.try, Effect.tryPromise, or Effect.acquireUseRelease instead of try/catch.'
	},
	{
		selector: 'ThrowStatement',
		message: 'Return typed Effect errors via Effect.fail instead of throwing.'
	},
	{
		selector: "Identifier[name='$effect']",
		message: 'Do not use $effect; drive side effects from explicit transitions or onMount.'
	},
	{
		selector: 'TSAnyKeyword',
		message: 'Avoid any types.'
	}
];

const sharedSettings = {
	shadcn: {
		componentImports: ['^\\$lib/components/ui/', '^@ui-sdk/svelte/']
	}
};

export default [
	{
		ignores: [
			'.svelte-kit/**',
			'build/**',
			'dist/**',
			'node_modules/**',
			'playwright-report/**',
			'test-results/**'
		]
	},
	{
		files: ['src/**/*.svelte'],
		languageOptions: {
			parser: svelteParser,
			parserOptions: {
				parser: tsParser
			}
		},
		plugins: { shadcn },
		settings: sharedSettings,
		rules: {
			'max-depth': ['error', 2],
			'no-restricted-syntax': restrictedSyntax,
			'shadcn/no-restyle': ['error', { allow: ['layout'] }],
			'shadcn/no-raw-colors': 'error',
			'shadcn/no-arbitrary-values': 'error',
			'shadcn/no-inline-styles': 'error',
			'shadcn/require-static-classes': 'error',
			'shadcn/no-unknown-classes': 'error'
		}
	},
	{
		files: ['src/lib/components/ui/**/*.svelte'],
		rules: {
			'shadcn/no-restyle': 'off',
			'shadcn/no-arbitrary-values': 'off',
			'shadcn/require-static-classes': 'off'
		}
	},
	{
		files: ['src/lib/features/heatmap/heatmap.ts'],
		languageOptions: {
			parser: tsParser
		},
		plugins: { shadcn },
		settings: sharedSettings,
		rules: {
			'shadcn/no-raw-colors': ['error', { scanAllStrings: true }],
			'shadcn/no-arbitrary-values': ['error', { scanAllStrings: true }],
			'shadcn/no-unknown-classes': 'error'
		}
	}
];
