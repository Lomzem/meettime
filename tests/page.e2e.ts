import { expect, test, type Page } from '@playwright/test';

const SELECTED_SUBJECTS_KEY = 'meettime-selected-subjects';

async function ready(page: Page) {
	const trigger = page.getByRole('button', { name: 'Subjects', exact: true });
	await expect(trigger).toBeVisible();
	await expect(trigger).toBeEnabled();
}

async function selectFirstSubject(page: Page) {
	await page.getByRole('button', { name: 'Subjects', exact: true }).click();
	const firstOption = page.getByRole('option').first();
	await expect(firstOption).toBeVisible();
	await firstOption.click();
	await page.keyboard.press('Escape');
}

async function pageWidths(page: Page) {
	return page.evaluate(() => ({
		document: document.documentElement.scrollWidth,
		table: document.querySelector('table')?.getBoundingClientRect().width ?? 0,
		viewport: innerWidth
	}));
}

interface RecordedLayoutShift {
	readonly value: number;
	readonly startTime: number;
	readonly sources: readonly string[];
}

interface LayoutShiftWindow extends Window {
	__cls: number;
	__unexpectedShifts: RecordedLayoutShift[];
	__clipboardShouldFail: boolean;
}

interface LayoutShiftEntry extends PerformanceEntry {
	readonly value: number;
	readonly hadRecentInput: boolean;
	readonly sources?: ReadonlyArray<{ readonly node?: Element | null }>;
}

async function readLayoutMetrics(page: Page) {
	return page.evaluate(() => {
		const rectOf = (selector: string) => {
			const rect = document.querySelector(selector)?.getBoundingClientRect();
			return rect ? { top: rect.top, height: rect.height } : null;
		};
		return {
			header: rectOf('header'),
			subjects: rectOf('section[aria-labelledby="subjects-label"]'),
			footer: rectOf('footer')
		};
	});
}

async function installClsObserver(page: Page) {
	await page.addInitScript(() => {
		const win = window as unknown as LayoutShiftWindow;
		win.__cls = 0;
		win.__unexpectedShifts = [];
		win.__clipboardShouldFail = false;

		const describeNode = (node: Element | null | undefined) => {
			if (!node) return '(null)';
			return `${node.tagName.toLowerCase()}${node.id ? `#${node.id}` : ''}`;
		};

		new PerformanceObserver((list) => {
			for (const entry of list.getEntries()) {
				const shift = entry as LayoutShiftEntry;
				if (shift.hadRecentInput) continue;
				win.__cls += shift.value;
				win.__unexpectedShifts.push({
					value: shift.value,
					startTime: shift.startTime,
					sources: (shift.sources ?? []).map((source) => describeNode(source.node))
				});
			}
		}).observe({ type: 'layout-shift', buffered: true });

		Object.defineProperty(navigator, 'clipboard', {
			configurable: true,
			value: {
				writeText: async () => {
					if (win.__clipboardShouldFail) {
						throw new Error('Clipboard denied');
					}
				}
			}
		});
	});
}

async function readClsReport(page: Page) {
	return page.evaluate(() => {
		const win = window as unknown as LayoutShiftWindow;
		return { cls: win.__cls, shifts: win.__unexpectedShifts };
	});
}

test.describe('initial document preload', () => {
	test('initial load fetches schedule.json exactly once with zero preload warnings', async ({
		page
	}) => {
		const scheduleRequests: string[] = [];
		const preloadWarnings: string[] = [];
		page.on('request', (request) => {
			if (request.url().includes('schedule.json')) {
				scheduleRequests.push(request.url());
			}
		});
		page.on('console', (message) => {
			if (message.type() === 'warning' && message.text().toLowerCase().includes('preload')) {
				preloadWarnings.push(message.text());
			}
		});

		await page.goto('./');
		await ready(page);
		await page.waitForTimeout(200);
		expect(scheduleRequests).toHaveLength(1);
		expect(preloadWarnings).toEqual([]);
	});

	test('custom Meettime SVG favicon loads cleanly without Svelte branding', async ({ page }) => {
		await page.goto('./');
		await ready(page);

		const iconLink = page.locator('link[rel="icon"]');
		await expect(iconLink).toHaveAttribute('type', 'image/svg+xml');
		const href = await iconLink.getAttribute('href');
		expect(href).toMatch(/favicon\.svg$/);

		const iconUrl = new URL(href!, page.url()).toString();
		const response = await page.request.get(iconUrl);
		expect(response.status()).toBe(200);
		expect(response.headers()['content-type']).toContain('image/svg+xml');

		const svg = await response.text();
		expect(svg).toContain('Chico State Meettime');
		expect(svg.toLowerCase()).not.toContain('svelte');
	});

	for (const viewport of [
		{ width: 1280, height: 800, label: 'desktop 1280x800' },
		{ width: 640, height: 800, label: 'narrow tablet 640x800' },
		{ width: 390, height: 844, label: 'mobile 390x844' }
	]) {
		test(`zero unexpected layout shift across load and interactions (${viewport.label})`, async ({
			page
		}) => {
			await page.setViewportSize({ width: viewport.width, height: viewport.height });
			await installClsObserver(page);

			await page.route('**/schedule.json', async (route) => {
				const response = await route.fetch();
				const payload = (await response.json()) as Record<string, unknown>;
				await new Promise((resolve) => setTimeout(resolve, 200));
				await route.fulfill({
					response,
					json: {
						...payload,
						generatedAt: '2026-12-21T20:00:00.000Z',
						term: { code: '2272', label: 'Spring 2027' }
					}
				});
			});

			let releaseCommandMenu = () => {};
			const commandMenuGate = new Promise<void>((resolve) => {
				releaseCommandMenu = resolve;
			});
			await page.route('**/assets/SubjectCommandMenu-*.js', async (route) => {
				await commandMenuGate;
				await route.continue();
			});

			await page.goto('./');
			const subjectTrigger = page.getByRole('button', { name: 'Subjects', exact: true });
			await expect(subjectTrigger).toBeDisabled();
			const loadingMetrics = await readLayoutMetrics(page);
			expect(loadingMetrics.header).not.toBeNull();
			expect(loadingMetrics.subjects).not.toBeNull();
			expect(loadingMetrics.footer).not.toBeNull();

			await ready(page);
			await page.evaluate(() => document.fonts.ready);
			await expect(page.locator('header')).toContainText('Spring 2027 · Updated Dec 21');

			const readyMetrics = await readLayoutMetrics(page);
			expect(readyMetrics).toEqual(loadingMetrics);
			expect(await readClsReport(page)).toEqual({ cls: 0, shifts: [] });

			await subjectTrigger.click();
			const popover = page.locator('[data-slot="popover-content"]');
			await expect(popover).toContainText('Loading…');
			await popover.evaluate((element) =>
				Promise.all(element.getAnimations().map((animation) => animation.finished))
			);
			const fallbackHeight = (await popover.boundingBox())?.height;
			expect(fallbackHeight).toBeDefined();

			releaseCommandMenu();
			const options = page.getByRole('option');
			await expect(options.first()).toBeVisible();
			const resolvedHeight = (await popover.boundingBox())?.height;
			expect(resolvedHeight).toBe(fallbackHeight);

			await options.nth(0).click();
			await options.nth(1).click();
			await page.keyboard.press('Escape');

			const chips = page.getByRole('group', { name: 'Selected subjects' });
			await chips.getByRole('button').first().click();

			const clearAll = page.getByRole('button', { name: 'Clear all' });
			const clearBefore = await clearAll.boundingBox();
			expect(clearBefore).not.toBeNull();

			await page.getByRole('button', { name: 'Copy link' }).click();
			await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible();
			const clearAfterCopied = await clearAll.boundingBox();
			expect(clearAfterCopied?.x).toBe(clearBefore?.x);

			await page.evaluate(() => {
				(window as unknown as LayoutShiftWindow).__clipboardShouldFail = true;
			});
			await page.getByRole('button', { name: 'Copied' }).click();
			await expect(page.getByRole('button', { name: 'Copy failed' })).toBeVisible();
			const clearAfterFailed = await clearAll.boundingBox();
			expect(clearAfterFailed?.x).toBe(clearBefore?.x);

			await page.getByRole('button', { name: 'Settings' }).click();
			await page.getByRole('switch', { name: 'Weekends' }).click();
			await page.getByRole('switch', { name: '24-hour time' }).click();
			await page.keyboard.press('Escape');

			await page.getByRole('button', { name: 'Help' }).click();
			await expect(page.getByRole('dialog')).toBeVisible();
			await page.keyboard.press('Escape');

			expect(await readClsReport(page)).toEqual({ cls: 0, shifts: [] });
		});
	}

	for (const routeCase of [
		{ url: './', label: 'empty initial load' },
		{ url: './?s=CSCI,MATH', label: 'share link load' }
	]) {
		test(`delayed web fonts and schedule data produce zero CLS (${routeCase.label})`, async ({
			browser
		}) => {
			const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
			const page = await context.newPage();
			await installClsObserver(page);

			await page.route('**/*.woff2', async (route) => {
				await new Promise((resolve) => setTimeout(resolve, 250));
				await route.continue();
			});
			await page.route('**/schedule.json', async (route) => {
				await new Promise((resolve) => setTimeout(resolve, 600));
				await route.continue();
			});

			await page.goto(routeCase.url);
			await ready(page);
			await page.evaluate(() => document.fonts.ready);

			const loadedFonts = await page.evaluate(() =>
				[...document.fonts]
					.filter((font) => font.status === 'loaded')
					.map((font) => font.family.replaceAll('"', ''))
			);
			expect(loadedFonts).toContain('Geist Variable');
			expect(loadedFonts).toContain('Rubik Variable');
			expect(await readClsReport(page)).toEqual({ cls: 0, shifts: [] });
			await context.close();
		});
	}
});

test.describe('meettime app', () => {
	test.beforeEach(async ({ page }) => {
		await page.goto('./');
		await page.evaluate(() => localStorage.clear());
		await page.reload();
		await ready(page);
	});

	test('Mod+K focuses search and remains disabled while a dialog is open', async ({ page }) => {
		const subjectPicker = page.getByRole('button', { name: 'Subjects', exact: true });
		await page.keyboard.press('Control+K');
		await expect(page.getByPlaceholder('Search subjects…')).toBeFocused();
		await page.keyboard.press('Escape');
		await expect(subjectPicker).toBeFocused();

		await page.getByRole('button', { name: 'Settings' }).click();
		await expect(page.getByRole('switch', { name: 'Keyboard shortcut' })).toHaveCount(0);
		await page.keyboard.press('Control+K');
		await expect(page.getByRole('dialog')).toContainText('Settings');
		await expect(page.getByPlaceholder('Search subjects…')).toBeHidden();
	});

	test('subject search exposes native scrolling and avoids iOS focus zoom', async ({ page }) => {
		const viewport = await page.locator('meta[name="viewport"]').getAttribute('content');
		expect(viewport).toContain('width=device-width');
		expect(viewport).not.toContain('user-scalable=no');
		expect(viewport).not.toContain('maximum-scale');

		const subjectPicker = page.getByRole('button', { name: 'Subjects', exact: true });
		for (const size of [
			{ width: 390, height: 844 },
			{ width: 844, height: 390 },
			{ width: 1280, height: 800 }
		]) {
			await page.setViewportSize(size);
			await subjectPicker.click();
			const input = page.getByPlaceholder('Search subjects…');
			await expect(input).toBeVisible();
			await input.focus();
			expect(
				await input.evaluate((element) => Number.parseFloat(getComputedStyle(element).fontSize))
			).toBeGreaterThanOrEqual(16);

			const list = page.getByRole('listbox', { name: 'Subjects' });
			const overflow = await list.evaluate((element) => ({
				overflowY: getComputedStyle(element).overflowY,
				scrollbarWidth: getComputedStyle(element).scrollbarWidth,
				scrollHeight: element.scrollHeight,
				clientHeight: element.clientHeight
			}));
			expect(overflow.overflowY).toBe('auto');
			expect(overflow.scrollbarWidth).not.toBe('none');
			expect(overflow.scrollHeight).toBeGreaterThan(overflow.clientHeight);

			await input.fill('computer');
			await expect(input).toHaveValue('computer');
			const clearSearch = page.getByRole('button', { name: 'Clear subject search' });
			await expect(clearSearch).toBeVisible();
			const inputBox = await input.boundingBox();
			const clearBox = await clearSearch.boundingBox();
			expect(inputBox).not.toBeNull();
			expect(clearBox).not.toBeNull();
			expect(inputBox!.x + inputBox!.width).toBeLessThanOrEqual(clearBox!.x);
			await clearSearch.click();
			await expect(input).toHaveValue('');
			await page.keyboard.press('Escape');
			await expect(input).toBeHidden();
		}
	});

	test('subject search clears by pointer and keyboard without changing selection', async ({
		page
	}) => {
		await selectFirstSubject(page);
		const subjectPicker = page.getByRole('button', { name: 'Subjects', exact: true });
		await subjectPicker.click();
		const input = page.getByPlaceholder('Search subjects…');
		const items = page.getByRole('option');
		await expect(items.first()).toBeVisible();
		const completeSubjectCount = await items.count();
		const clearSearch = page.getByRole('button', { name: 'Clear subject search' });
		await expect(clearSearch).toHaveCount(0);

		for (const activation of ['click', 'Enter', 'Space'] as const) {
			await input.fill('computer');
			await expect(clearSearch).toBeVisible();
			expect(await items.count()).toBeLessThan(completeSubjectCount);

			if (activation === 'click') {
				await clearSearch.click();
			} else {
				await clearSearch.focus();
				await page.keyboard.press(activation);
			}

			await expect(input).toHaveValue('');
			await expect(input).toBeFocused();
			await expect(clearSearch).toHaveCount(0);
			await expect(subjectPicker).toHaveAttribute('aria-expanded', 'true');
			await expect(items).toHaveCount(completeSubjectCount);
			await expect(subjectPicker).toContainText('1 selected');
		}
	});

	test('display preferences persist with 3-way theme and weekends default to off', async ({
		page
	}) => {
		const settingsTrigger = page.getByRole('button', { name: 'Settings' });
		await settingsTrigger.click();
		const dialog = page.getByRole('dialog');
		await expect(dialog).toBeVisible();

		const settingLabels = await dialog
			.locator('label, #theme-label')
			.evaluateAll((elements) => elements.map((element) => element.textContent?.trim()));
		expect(settingLabels).toEqual(['Weekends', '24-hour time', 'Theme', 'Animations']);

		const weekends = page.getByRole('switch', { name: 'Weekends' });
		await expect(weekends).not.toBeChecked();
		await expect(page.getByRole('button', { name: 'System' })).toHaveAttribute(
			'aria-pressed',
			'true'
		);

		await page.getByRole('button', { name: 'Dark' }).click();
		await expect(page.locator('html')).toHaveClass(/dark/);
		await page.getByRole('switch', { name: 'Animations' }).click();
		await page.getByRole('switch', { name: '24-hour time' }).click();
		await weekends.click();
		await page.keyboard.press('Escape');
		await expect(settingsTrigger).toBeFocused();
		await page.reload();

		await expect(page.locator('html')).toHaveClass(/dark/);
		await settingsTrigger.click();
		await expect(page.getByRole('button', { name: 'Dark' })).toHaveAttribute(
			'aria-pressed',
			'true'
		);
		await expect(page.getByRole('switch', { name: 'Animations' })).not.toBeChecked();
		await expect(page.getByRole('switch', { name: '24-hour time' })).toBeChecked();
		await expect(page.getByRole('switch', { name: 'Weekends' })).toBeChecked();
		await page.keyboard.press('Escape');
		await page.keyboard.press('Control+K');
		await expect(page.getByPlaceholder('Search subjects…')).toBeFocused();
	});

	test('invalid preference values fall back to defaults', async ({ page }) => {
		await page.evaluate(() => {
			localStorage.setItem('meettime-time-format', 'invalid');
			localStorage.setItem('meettime-animations', 'invalid');
			localStorage.setItem('meettime-weekends', 'invalid');
			localStorage.setItem('mode-watcher-mode', 'invalid');
		});
		await page.reload();

		await page.getByRole('button', { name: 'Settings' }).click();
		await expect(page.getByRole('switch', { name: 'Animations' })).toBeChecked();
		await expect(page.getByRole('switch', { name: '24-hour time' })).not.toBeChecked();
		await expect(page.getByRole('switch', { name: 'Weekends' })).not.toBeChecked();
		await expect(page.getByRole('button', { name: 'System' })).toHaveAttribute(
			'aria-pressed',
			'true'
		);
	});

	test('selected subjects persist without pruning unknown codes and clear with focus restored', async ({
		page
	}) => {
		const subjectPicker = page.getByRole('button', { name: 'Subjects', exact: true });
		const heatmap = page.getByRole('region', { name: 'Enrollment by day and time' });
		await expect(heatmap).toBeHidden();
		await selectFirstSubject(page);
		await expect(heatmap).toBeVisible();

		const legend = page.getByRole('img', { name: 'Relative enrollment: lower to higher.' });
		await expect(legend).toBeVisible();
		await expect(legend).toContainText('Lower enrollment');
		await expect(legend).toContainText('Higher enrollment');
		await expect(page.getByRole('table')).toHaveAttribute('aria-describedby', 'enrollment-legend');
		const legendGap = await legend.evaluate((element) => {
			const legendRect = element.getBoundingClientRect();
			const tableRect = document.querySelector('table')!.getBoundingClientRect();
			return tableRect.top - legendRect.bottom;
		});
		expect(legendGap).toBeGreaterThanOrEqual(0);
		expect(legendGap).toBeLessThanOrEqual(8);
		await expect(page.getByRole('rowheader', { name: '7:00 am' })).toBeVisible();
		await expect(page.getByRole('rowheader', { name: '7:00 pm' })).toBeVisible();

		const storedAfterSelect = await page.evaluate(
			(key) => localStorage.getItem(key),
			SELECTED_SUBJECTS_KEY
		);
		expect(storedAfterSelect).not.toBeNull();
		const selectedCode = (JSON.parse(storedAfterSelect!) as string[])[0];

		await page.evaluate(
			({ key, code }) => localStorage.setItem(key, JSON.stringify([code, 'UNKNOWN'])),
			{ key: SELECTED_SUBJECTS_KEY, code: selectedCode }
		);
		await page.reload();
		await ready(page);
		await expect(subjectPicker).toContainText('1 selected');
		expect(await page.evaluate((key) => localStorage.getItem(key), SELECTED_SUBJECTS_KEY)).toBe(
			JSON.stringify([selectedCode, 'UNKNOWN'])
		);

		const clearAll = page.getByRole('button', { name: 'Clear all' });
		await expect(clearAll).toHaveCSS('border-top-width', '1px');
		await clearAll.click();
		await expect(subjectPicker).toBeFocused();
		await expect(heatmap).toBeHidden();
		await expect
			.poll(() => page.evaluate((key) => localStorage.getItem(key), SELECTED_SUBJECTS_KEY))
			.toBe('[]');
		await page.reload();
		await expect(subjectPicker).toContainText('Select subjects');

		await page.evaluate((key) => localStorage.setItem(key, 'invalid JSON'), SELECTED_SUBJECTS_KEY);
		await page.reload();
		await expect(subjectPicker).toContainText('Select subjects');

		await page.goto('./?s=INST');
		await ready(page);
		await expect(heatmap).toBeVisible();
		await expect(legend).toHaveCount(0);
		await expect(page.getByRole('table')).not.toHaveAttribute(
			'aria-describedby',
			'enrollment-legend'
		);
	});

	test('share link hydrates selection, updates URL via replaceState, and never mutates localStorage', async ({
		page
	}) => {
		await page.evaluate(
			(key) => localStorage.setItem(key, JSON.stringify(['BIOL'])),
			SELECTED_SUBJECTS_KEY
		);

		await page.goto('./?s=CSCI,MATH');
		await ready(page);

		const subjectPicker = page.getByRole('button', { name: 'Subjects', exact: true });
		await expect(subjectPicker).toContainText('2 selected');
		await expect(page.getByRole('region', { name: 'Enrollment by day and time' })).toBeVisible();
		expect(await page.evaluate((key) => localStorage.getItem(key), SELECTED_SUBJECTS_KEY)).toBe(
			JSON.stringify(['BIOL'])
		);

		await page.getByRole('button', { name: 'Remove Mathematics' }).click();
		await expect(subjectPicker).toContainText('1 selected');
		expect(new URL(page.url()).searchParams.get('s')).toBe('CSCI');
		expect(await page.evaluate((key) => localStorage.getItem(key), SELECTED_SUBJECTS_KEY)).toBe(
			JSON.stringify(['BIOL'])
		);

		await page.getByRole('button', { name: 'Clear all' }).click();
		await expect(subjectPicker).toContainText('Select subjects');
		expect(new URL(page.url()).searchParams.get('s')).toBeNull();
		expect(await page.evaluate((key) => localStorage.getItem(key), SELECTED_SUBJECTS_KEY)).toBe(
			JSON.stringify(['BIOL'])
		);
	});

	test('copy link writes share URL and shows copied feedback on success', async ({ page }) => {
		await page.addInitScript(() => {
			const target = { text: '' };
			Object.defineProperty(window, '__copiedText', { value: target, writable: true });
			Object.defineProperty(navigator, 'clipboard', {
				configurable: true,
				value: {
					writeText: async (text: string) => {
						target.text = text;
					}
				}
			});
		});
		await page.goto('./?s=CSCI');
		await ready(page);

		await page.getByRole('button', { name: 'Copy link' }).click();
		await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible();
		const copiedText = await page.evaluate(
			() => (window as unknown as { __copiedText: { text: string } }).__copiedText.text
		);
		expect(copiedText).toContain('?s=CSCI');
	});

	test('best meeting times strip ranks 9 am to 5 pm windows and highlights matching cells', async ({
		page
	}) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto('./?s=CSCI');
		await ready(page);

		const bestSection = page.getByRole('region', {
			name: 'Best meeting times (9 am–5 pm, peak enrollment)'
		});
		await expect(bestSection).toBeVisible();

		const firstPill = bestSection.getByRole('button').first();
		await expect(firstPill).toHaveAttribute('aria-pressed', 'false');
		await expect(firstPill).toContainText('Friday');
		await expect(firstPill).toContainText('0 peak');

		const widths = await pageWidths(page);
		expect(widths.document).toBeLessThanOrEqual(widths.viewport);

		await firstPill.click();
		await expect(firstPill).toHaveAttribute('aria-pressed', 'true');
		const highlightedCells = page.locator('tbody td[data-highlighted="true"]');
		expect(await highlightedCells.count()).toBeGreaterThanOrEqual(2);

		await firstPill.click();
		await expect(firstPill).toHaveAttribute('aria-pressed', 'false');
		await expect(highlightedCells).toHaveCount(0);
	});

	test('load failure shows alert and Retry button recovers when network succeeds', async ({
		page
	}) => {
		let failNext = true;
		await page.route('**/schedule.json', async (route) => {
			if (failNext) {
				failNext = false;
				await route.fulfill({ status: 500, body: 'Internal Server Error' });
				return;
			}
			await route.continue();
		});

		await page.goto('./');
		const alert = page.getByRole('alert');
		await expect(alert).toBeVisible();
		await expect(alert).toContainText('HTTP 500');

		await alert.getByRole('button', { name: 'Retry' }).click();
		await ready(page);
		await expect(alert).toBeHidden();
		await expect(page.getByRole('button', { name: 'Subjects', exact: true })).toBeFocused();
	});

	test('aborted SubjectCommandMenu chunk shows inline recovery alert without blanking page', async ({
		page
	}) => {
		await page.route('**/assets/SubjectCommandMenu-*.js', (route) => route.abort());
		await page.getByRole('button', { name: 'Subjects', exact: true }).click();
		await expect(page.getByRole('heading', { level: 1 })).toContainText('Chico State Meettime');
		const alert = page.getByRole('alert');
		await expect(alert).toBeVisible();
		await expect(alert.getByRole('button', { name: 'Reload' })).toBeVisible();
	});

	test('aborted SettingsDialog chunk alerts above the fold and keeps Ctrl+K working', async ({
		page
	}) => {
		await page.setViewportSize({ width: 1280, height: 800 });
		await page.goto('./?s=CSCI,MATH');
		await ready(page);
		await expect(page.getByRole('region', { name: 'Enrollment by day and time' })).toBeVisible();

		await page.route('**/assets/SettingsDialog-*.js', (route) => route.abort());
		await page.getByRole('button', { name: 'Settings' }).click();

		const alert = page.getByRole('alert');
		await expect(alert).toBeVisible();
		await expect(alert.getByRole('button', { name: 'Reload' })).toBeVisible();
		const alertBox = await alert.boundingBox();
		expect(alertBox).not.toBeNull();
		expect(alertBox!.y).toBeLessThan(800);
		expect(alertBox!.y + alertBox!.height).toBeLessThan(800);

		await page.keyboard.press('Control+k');
		await expect(page.getByPlaceholder('Search subjects…')).toBeFocused();
	});

	test('share link normalizes lowercase subject codes to uppercase', async ({ page }) => {
		await page.goto('./?s=csci');
		await ready(page);
		await expect(page.getByRole('button', { name: 'Subjects', exact: true })).toContainText(
			'1 selected'
		);
		await expect(page.getByRole('button', { name: 'Remove Computer Science' })).toBeVisible();
	});

	test('blocked browser storage does not prevent loading, controls, or emit pageerror', async ({
		page
	}) => {
		const pageErrors: string[] = [];
		page.on('pageerror', (error) => pageErrors.push(error.message));

		await page.emulateMedia({ colorScheme: 'light' });
		await page.addInitScript(() => {
			Storage.prototype.getItem = () => {
				throw new DOMException('Storage blocked', 'SecurityError');
			};
			Storage.prototype.setItem = () => {
				throw new DOMException('Storage blocked', 'SecurityError');
			};
		});
		await page.reload();
		await ready(page);

		await selectFirstSubject(page);
		await expect(page.getByRole('region', { name: 'Enrollment by day and time' })).toBeVisible();
		await page.getByRole('button', { name: 'Settings' }).click();
		const darkButton = page.getByRole('button', { name: 'Dark' });
		await expect(darkButton).toHaveAttribute('aria-pressed', 'false');
		await darkButton.click();
		await expect(darkButton).toHaveAttribute('aria-pressed', 'true');
		await expect(page.locator('html')).toHaveClass(/dark/);
		expect(pageErrors).toEqual([]);
	});

	test('help dialog is modal, concise, and restores focus', async ({ page }) => {
		const help = page.getByRole('button', { name: 'Help' });
		await help.click();
		const dialog = page.getByRole('dialog');
		await expect(dialog).toContainText('Select subjects to see enrollment by day and time');
		await expect(dialog).toContainText('Chico State Student Center');
		await expect(dialog).toContainText('updates daily');

		const backdrop = page.locator('[data-slot="dialog-backdrop"]');
		const overlayStyle = await backdrop.evaluate((element) => ({
			backgroundColor: getComputedStyle(element).backgroundColor,
			backdropFilter: getComputedStyle(element).backdropFilter
		}));
		expect(overlayStyle.backgroundColor).toContain('0.5');
		expect(overlayStyle.backdropFilter).toBe('none');

		const colors = await dialog
			.locator('p')
			.first()
			.evaluate((paragraph) => ({
				body: getComputedStyle(paragraph).color,
				dialog: getComputedStyle(paragraph.closest('[role="dialog"]')!).color
			}));
		expect(colors.body).toBe(colors.dialog);
		await page.keyboard.press('Escape');
		await expect(help).toBeFocused();
	});

	test('source link is a same-tab link at the page bottom', async ({ page }) => {
		const footer = page.locator('footer');
		const source = page.getByRole('link', { name: 'View source on GitHub' });
		await expect(source).toHaveAttribute('href', 'https://github.com/Lomzem/meettime');
		await expect(source).not.toHaveAttribute('target', '_blank');

		const position = await footer.evaluate((element) => ({
			bottom: element.getBoundingClientRect().bottom,
			viewport: innerHeight
		}));
		expect(position.viewport - position.bottom).toBeLessThanOrEqual(32);
	});

	test('reduced motion suppresses feature animation', async ({ page }) => {
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await selectFirstSubject(page);
		const duration = await page
			.getByRole('region', { name: 'Enrollment by day and time' })
			.evaluate((element) => getComputedStyle(element).animationDuration);
		expect(Number.parseFloat(duration)).toBeLessThanOrEqual(0.001);
	});

	test('five and seven days fit at 390px with the expected typography', async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await selectFirstSubject(page);

		await expect(page.getByRole('heading', { level: 1 })).toHaveCSS(
			'font-family',
			/Rubik Variable/
		);
		await expect(page.locator('tbody td').first()).toHaveCSS('font-family', /Geist Variable/);
		await expect(page.locator('tbody td').first()).toHaveCSS(
			'font-variant-numeric',
			/tabular-nums/
		);

		for (const weekends of [false, true]) {
			if (weekends) {
				await page.getByRole('button', { name: 'Settings' }).click();
				await page.getByRole('switch', { name: 'Weekends' }).click();
				await page.keyboard.press('Escape');
				await expect(page.getByRole('columnheader', { name: 'Saturday' })).toBeVisible();
			} else {
				await expect(page.getByRole('columnheader', { name: 'Saturday' })).toBeHidden();
			}

			const widths = await pageWidths(page);
			expect(widths.document).toBeLessThanOrEqual(widths.viewport);
			expect(widths.table).toBeLessThanOrEqual(widths.viewport);
			const timeRows = await page.getByRole('rowheader').evaluateAll((headers) =>
				headers.map((header) => ({
					whiteSpace: getComputedStyle(header).whiteSpace,
					scrollWidth: header.scrollWidth,
					clientWidth: header.clientWidth
				}))
			);
			expect(timeRows.length).toBeGreaterThan(0);
			expect(timeRows.every(({ whiteSpace }) => whiteSpace === 'nowrap')).toBe(true);
			expect(timeRows.every(({ scrollWidth, clientWidth }) => scrollWidth <= clientWidth)).toBe(
				true
			);
		}
	});
});
