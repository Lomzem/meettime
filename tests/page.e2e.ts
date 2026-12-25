import { expect, test, type Locator, type Page } from '@playwright/test';

const SELECTED_SUBJECTS_KEY = 'meettime-selected-subjects';
const SELECTED_LEVELS_KEY = 'meettime-selected-levels';

function subjectTrigger(page: Page) {
	return page.getByRole('button', { name: /^Subjects(?:\s+\d+)?$/ });
}

function levelGroup(page: Page) {
	return page.getByRole('group', { name: 'Course level' });
}

function heatmapRegion(page: Page) {
	return page.getByRole('region', { name: 'Enrollment by day and time' });
}

async function ready(page: Page) {
	const trigger = subjectTrigger(page);
	await expect(trigger).toBeVisible();
	await expect(trigger).toBeEnabled();
}

async function selectSubjects(page: Page, labels: readonly string[]) {
	await subjectTrigger(page).click();
	const options = page.getByRole('option');
	await expect(options.first()).toBeVisible();
	for (const label of labels) {
		await page.getByRole('option', { name: label }).click();
	}
	await page.keyboard.press('Escape');
}

async function selectFirstSubject(page: Page) {
	await subjectTrigger(page).click();
	const firstOption = page.getByRole('option').first();
	await expect(firstOption).toBeVisible();
	await firstOption.click();
	await page.keyboard.press('Escape');
}

async function seedStorage(
	page: Page,
	values: { readonly codes?: readonly string[]; readonly levels?: readonly string[] }
) {
	await page.evaluate(
		({ subjectsKey, levelsKey, codes, levels }) => {
			if (codes !== undefined) {
				localStorage.setItem(subjectsKey, JSON.stringify(codes));
			}
			if (levels !== undefined) {
				localStorage.setItem(levelsKey, JSON.stringify(levels));
			}
		},
		{
			subjectsKey: SELECTED_SUBJECTS_KEY,
			levelsKey: SELECTED_LEVELS_KEY,
			codes: values.codes,
			levels: values.levels
		}
	);
}

async function cellValue(page: Page, day: string, time: string): Promise<string> {
	const cell = page.locator('tbody td').filter({ hasText: `${day} at ${time}:` });
	await expect(cell).toHaveCount(1);
	const raw = (await cell.textContent()) ?? '';
	return raw.replace(`${day} at ${time}:`, '').trim();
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
}

interface LayoutShiftEntry extends PerformanceEntry {
	readonly value: number;
	readonly hadRecentInput: boolean;
	readonly sources?: ReadonlyArray<{ readonly node?: Element | null }>;
}

async function countTextLines(locator: Locator): Promise<number> {
	return locator.evaluate((element) => {
		const range = document.createRange();
		range.selectNodeContents(element);
		return new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size;
	});
}

async function readLayoutMetrics(page: Page) {
	return page.evaluate(() => {
		const rectOf = (selector: string) => {
			const rect = document.querySelector(selector)?.getBoundingClientRect();
			return rect
				? {
						left: Math.round(rect.left),
						top: Math.round(rect.top),
						width: Math.round(rect.width),
						height: Math.round(rect.height)
					}
				: null;
		};
		return {
			header: rectOf('header'),
			controls: rectOf('main > section:first-of-type'),
			footer: rectOf('footer')
		};
	});
}

async function installClsObserver(page: Page) {
	await page.addInitScript(() => {
		const win = window as unknown as LayoutShiftWindow;
		win.__cls = 0;
		win.__unexpectedShifts = [];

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
	});
}

async function readClsReport(page: Page) {
	return page.evaluate(() => {
		const win = window as unknown as LayoutShiftWindow;
		return { cls: win.__cls, shifts: win.__unexpectedShifts };
	});
}

test.describe('initial document preload and CLS', () => {
	test('initial load fetches schedule.json?v=2 exactly once with zero preload warnings', async ({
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
		expect(scheduleRequests[0]).toContain('schedule.json?v=2');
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
		{ width: 390, height: 844, label: 'mobile 390x844' },
		{ width: 360, height: 800, label: 'compact mobile 360x800' }
	]) {
		test(`zero unexpected layout shift across load and interactions (${viewport.label})`, async ({
			browser
		}) => {
			const context = await browser.newContext({
				viewport: { width: viewport.width, height: viewport.height }
			});
			const page = await context.newPage();
			await installClsObserver(page);

			let releaseSchedule!: () => void;
			const scheduleGate = new Promise<void>((resolve) => {
				releaseSchedule = resolve;
			});

			await page.route('**/schedule.json*', async (route) => {
				const response = await route.fetch();
				const payload = (await response.json()) as Record<string, unknown>;
				await scheduleGate;
				await route.fulfill({
					response,
					json: {
						...payload,
						generatedAt: '2026-12-21T20:00:00.000Z',
						term: { code: '2272', label: 'Spring 2027' }
					}
				});
			});

			await page.goto('./', { waitUntil: 'domcontentloaded' });
			const loadingButton = page.getByRole('button', { name: 'Loading…' });
			await expect(loadingButton).toBeDisabled();
			const loadingMetrics = await readLayoutMetrics(page);
			expect(loadingMetrics.header).not.toBeNull();
			expect(loadingMetrics.controls).not.toBeNull();
			expect(loadingMetrics.footer).not.toBeNull();

			releaseSchedule();
			await ready(page);
			await page.evaluate(() => document.fonts.ready);
			const footer = page.locator('footer');
			await expect(footer).toContainText('Spring 2027');
			const updated = footer.locator('time');
			await expect(updated).toHaveText('Updated Dec 21, 2026');
			await expect(updated).toHaveAttribute('datetime', '2026-12-21T20:00:00.000Z');
			expect(await countTextLines(updated)).toBe(1);

			const readyMetrics = await readLayoutMetrics(page);
			expect(readyMetrics).toEqual(loadingMetrics);
			expect(await readClsReport(page)).toEqual({ cls: 0, shifts: [] });

			await subjectTrigger(page).click();
			const options = page.getByRole('option');
			await expect(options.first()).toBeVisible();

			await page.getByRole('option', { name: /Computer Science/ }).click();
			await page.getByRole('option', { name: /Mathematics/ }).click();
			await page.keyboard.press('Escape');

			await levelGroup(page).getByRole('button', { name: '100s' }).click();
			await levelGroup(page).getByRole('button', { name: '300s' }).click();
			await levelGroup(page).getByRole('button', { name: 'All' }).click();

			const chips = page.getByRole('group', { name: 'Selected subjects' });
			await chips.getByRole('button').first().click();

			await page.getByRole('button', { name: 'Settings' }).click();
			await page.getByRole('switch', { name: 'Weekends' }).click();
			await page.getByRole('switch', { name: '24-hour time' }).click();
			await page.keyboard.press('Escape');

			expect(await readClsReport(page)).toEqual({ cls: 0, shifts: [] });
			await context.close();
		});
	}

	for (const seedCase of [
		{ seeded: false, label: 'empty initial load' },
		{ seeded: true, label: 'pre-seeded localStorage load' }
	]) {
		test(`delayed web fonts and schedule data produce zero CLS (${seedCase.label})`, async ({
			browser
		}) => {
			const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
			const page = await context.newPage();
			await installClsObserver(page);
			if (seedCase.seeded) {
				await page.addInitScript(
					({ subjectsKey, levelsKey }) => {
						localStorage.setItem(subjectsKey, JSON.stringify(['CSCI', 'MATH']));
						localStorage.setItem(levelsKey, JSON.stringify(['100']));
					},
					{ subjectsKey: SELECTED_SUBJECTS_KEY, levelsKey: SELECTED_LEVELS_KEY }
				);
			}

			await page.route('**/*.woff2', async (route) => {
				await new Promise((resolve) => setTimeout(resolve, 250));
				await route.continue();
			});
			await page.route('**/schedule.json*', async (route) => {
				await new Promise((resolve) => setTimeout(resolve, 600));
				await route.continue();
			});

			await page.goto('./');
			await ready(page);
			if (seedCase.seeded) {
				await expect(heatmapRegion(page)).toBeVisible();
			}

			await expect
				.poll(() =>
					page.evaluate(() =>
						[...document.fonts]
							.filter((font) => font.status === 'loaded')
							.map((font) => font.family.replaceAll('"', ''))
					)
				)
				.toEqual(expect.arrayContaining(['Geist Variable', 'Rubik Variable']));
			await page.evaluate(() => document.fonts.ready);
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

	test('zero-prose header, footer, legend, and equal-edge alignment at desktop and mobile', async ({
		page
	}) => {
		const header = page.locator('header');
		await expect(header.getByRole('heading', { level: 1 })).toHaveText('Chico State Meettime');
		await expect(header.getByRole('button')).toHaveCount(1);
		await expect(header.getByRole('button', { name: 'Settings' })).toBeVisible();
		await expect(header.getByRole('button', { name: 'Help' })).toHaveCount(0);
		await expect(header).toHaveText('Chico State Meettime');
		await expect(page.locator('label, h2')).toHaveCount(0);

		const footer = page.locator('footer');
		await expect(footer.locator('span').first()).toHaveText('Fall 2026');
		const updated = footer.locator('time');
		await expect(updated).toHaveText('Updated Sep 15, 2026');
		await expect(updated).toHaveAttribute('datetime', '2026-09-15T14:00:00.000Z');
		const github = footer.getByRole('link', { name: 'GitHub', exact: true });
		await expect(github).toHaveAttribute('href', 'https://github.com/Lomzem/meettime');
		await expect(github).not.toHaveAttribute('target', '_blank');

		await selectSubjects(page, ['Computer Science CSCI']);
		const legend = page.getByRole('img', { name: 'Enrollment: 0 to 90' });
		await expect(legend).toBeVisible();
		await expect(legend).toContainText('Enrollment');
		await expect(legend).toContainText('0');
		await expect(legend).toContainText('90');
		await expect(legend.locator('span > span')).toHaveCount(5);
		await expect(page.getByRole('table')).toHaveAttribute('aria-describedby', 'enrollment-legend');

		for (const size of [
			{ width: 1280, height: 800, shortcutVisible: true },
			{ width: 390, height: 844, shortcutVisible: false }
		]) {
			await page.setViewportSize({ width: size.width, height: size.height });
			const shortcutBadge = subjectTrigger(page).locator('kbd');
			await (size.shortcutVisible
				? expect(shortcutBadge).toBeVisible()
				: expect(shortcutBadge).toBeHidden());
			const boxes = await page.evaluate(() => {
				const measure = (selector: string) => {
					const rect = document.querySelector(selector)?.getBoundingClientRect();
					return rect ? { x: Math.round(rect.left), width: Math.round(rect.width) } : null;
				};
				return {
					header: measure('header'),
					controls: measure('main > section:first-of-type'),
					heatmap: measure('section[aria-label="Enrollment by day and time"]'),
					footer: measure('footer')
				};
			});
			expect(boxes.header).not.toBeNull();
			expect(boxes.controls).toEqual(boxes.header);
			expect(boxes.heatmap).toEqual(boxes.header);
			expect(boxes.footer).toEqual(boxes.header);
		}
	});

	test('course-level progressive disclosure, multi-level filtering, and stable table geometry', async ({
		page
	}) => {
		await expect(levelGroup(page)).toHaveCount(0);

		await selectSubjects(page, ['Agriculture AGRI']);
		await expect(levelGroup(page)).toHaveCount(0);
		await page.getByRole('button', { name: 'Clear selected subjects' }).click();

		await selectSubjects(page, ['Independent Study INST']);
		await expect(heatmapRegion(page)).toBeVisible();
		await expect(levelGroup(page)).toHaveCount(0);
		await expect(page.locator('#enrollment-legend')).toHaveCount(0);
		await expect(page.getByRole('table')).not.toHaveAttribute(
			'aria-describedby',
			'enrollment-legend'
		);
		await page.getByRole('button', { name: 'Clear selected subjects' }).click();

		await selectSubjects(page, ['Computer Science CSCI']);
		const levels = levelGroup(page);
		await expect(levels).toBeVisible();
		const pillNames = await levels.getByRole('button').allTextContents();
		expect(pillNames).toEqual(['All', '100s', '200s', '300s', '400s', '500s', '600s']);
		await expect(levels.getByRole('button', { name: 'All' })).toHaveAttribute(
			'aria-pressed',
			'true'
		);

		await levels.getByRole('button', { name: 'All' }).click();
		await expect(levels.getByRole('button', { name: 'All' })).toHaveAttribute(
			'aria-pressed',
			'true'
		);

		expect(await cellValue(page, 'Monday', '9:00 am')).toBe('90');
		expect(await cellValue(page, 'Monday', '11:00 am')).toBe('60');
		expect(await cellValue(page, 'Monday', '1:00 pm')).toBe('18');

		const table = page.getByRole('table');
		const unfilteredBox = await table.boundingBox();
		expect(unfilteredBox).not.toBeNull();

		await levels.getByRole('button', { name: '100s' }).click();
		await expect(levels.getByRole('button', { name: '100s' })).toHaveAttribute(
			'aria-pressed',
			'true'
		);
		await expect(levels.getByRole('button', { name: 'All' })).toHaveAttribute(
			'aria-pressed',
			'false'
		);
		expect(await cellValue(page, 'Monday', '9:00 am')).toBe('90');
		expect(await cellValue(page, 'Monday', '11:00 am')).toBe('0');
		expect(await cellValue(page, 'Monday', '1:00 pm')).toBe('0');

		await levels.getByRole('button', { name: '300s' }).click();
		expect(await cellValue(page, 'Monday', '9:00 am')).toBe('90');
		expect(await cellValue(page, 'Monday', '11:00 am')).toBe('60');
		expect(await cellValue(page, 'Monday', '1:00 pm')).toBe('0');

		await levels.getByRole('button', { name: 'All' }).click();
		await expect(levels.getByRole('button', { name: 'All' })).toHaveAttribute(
			'aria-pressed',
			'true'
		);
		await levels.getByRole('button', { name: 'All' }).click();
		await expect(levels.getByRole('button', { name: 'All' })).toHaveAttribute(
			'aria-pressed',
			'true'
		);
		expect(await cellValue(page, 'Monday', '1:00 pm')).toBe('18');
		expect(await cellValue(page, 'Tuesday', '10:00 am')).toBe('75');

		await levels.getByRole('button', { name: '600s' }).click();
		await expect(page.getByRole('img', { name: 'Enrollment: 0 to 18' })).toBeVisible();
		expect(await cellValue(page, 'Monday', '1:00 pm')).toBe('18');
		expect(await cellValue(page, 'Monday', '9:00 am')).toBe('0');
		expect(await table.boundingBox()).toEqual(unfilteredBox);
	});

	test('active-but-absent level pills keep geometry stable and restore focus on dismissal', async ({
		page
	}) => {
		await selectSubjects(page, ['Computer Science CSCI']);
		const levels = levelGroup(page);
		await levels.getByRole('button', { name: '600s' }).click();

		await selectSubjects(page, ['Mathematics MATH']);
		await page.getByRole('button', { name: 'Remove Computer Science' }).click();

		const absentPill = levels.getByRole('button', { name: '600s' });
		await expect(absentPill).toBeVisible();
		await expect(absentPill).toHaveAttribute('aria-pressed', 'true');
		await expect(absentPill).toHaveAttribute('data-absent', 'true');
		await expect(page.locator('#enrollment-legend')).toHaveCount(0);
		expect(await cellValue(page, 'Monday', '9:00 am')).toBe('0');

		const table = page.getByRole('table');
		const emptyLegendTableBox = await table.boundingBox();
		expect(emptyLegendTableBox).not.toBeNull();

		await absentPill.click();
		await expect(absentPill).toHaveCount(0);
		await expect(levels.getByRole('button', { name: 'All' })).toBeFocused();
		await expect(levels.getByRole('button', { name: 'All' })).toHaveAttribute(
			'aria-pressed',
			'true'
		);
		await expect(page.getByRole('img', { name: 'Enrollment: 0 to 110' })).toBeVisible();
		expect(await table.boundingBox()).toEqual(emptyLegendTableBox);

		await seedStorage(page, { codes: ['AGRI'], levels: ['600'] });
		await page.reload();
		await ready(page);
		const seededAbsentPill = levels.getByRole('button', { name: '600s' });
		await expect(seededAbsentPill).toBeVisible();
		await expect(seededAbsentPill).toHaveAttribute('data-absent', 'true');
		await seededAbsentPill.click();
		await expect(levels).toHaveCount(0);
		await expect(subjectTrigger(page)).toBeFocused();

		await seedStorage(page, { codes: ['AGRI'], levels: ['600'] });
		await page.reload();
		await ready(page);
		await levels.getByRole('button', { name: 'All' }).click();
		await expect(levels).toHaveCount(0);
		await expect(subjectTrigger(page)).toBeFocused();

		await seedStorage(page, { codes: ['AGRI'], levels: ['200'] });
		await page.reload();
		await ready(page);
		const seededPresentPill = levels.getByRole('button', { name: '200s' });
		await expect(seededPresentPill).toBeVisible();
		await expect(seededPresentPill).not.toHaveAttribute('data-absent');
		await seededPresentPill.click();
		await expect(levels).toHaveCount(0);
		await expect(subjectTrigger(page)).toBeFocused();
	});

	test('level persistence uses canonical order, tolerates invalid data, survives chip removal, and clears with Clear', async ({
		page
	}) => {
		await selectSubjects(page, ['Computer Science CSCI', 'Mathematics MATH']);
		const levels = levelGroup(page);
		await levels.getByRole('button', { name: '300s' }).click();
		await levels.getByRole('button', { name: '100s' }).click();

		await expect
			.poll(() => page.evaluate((key) => localStorage.getItem(key), SELECTED_LEVELS_KEY))
			.toBe(JSON.stringify(['100', '300']));

		await page.reload();
		await ready(page);
		await expect(levels.getByRole('button', { name: '100s' })).toHaveAttribute(
			'aria-pressed',
			'true'
		);
		await expect(levels.getByRole('button', { name: '300s' })).toHaveAttribute(
			'aria-pressed',
			'true'
		);

		await page.getByRole('button', { name: 'Remove Mathematics' }).click();
		expect(await page.evaluate((key) => localStorage.getItem(key), SELECTED_LEVELS_KEY)).toBe(
			JSON.stringify(['100', '300'])
		);
		await expect(levels.getByRole('button', { name: '100s' })).toHaveAttribute(
			'aria-pressed',
			'true'
		);

		const clearButton = page.getByRole('button', { name: 'Clear selected subjects' });
		await expect(clearButton).toHaveText('Clear');
		await clearButton.click();
		await expect(subjectTrigger(page)).toBeFocused();
		await expect(heatmapRegion(page)).toBeHidden();
		expect(await page.evaluate((key) => localStorage.getItem(key), SELECTED_SUBJECTS_KEY)).toBe(
			'[]'
		);
		expect(await page.evaluate((key) => localStorage.getItem(key), SELECTED_LEVELS_KEY)).toBe('[]');

		await page.evaluate(
			({ subjectsKey, levelsKey }) => {
				localStorage.setItem(subjectsKey, JSON.stringify(['CSCI']));
				localStorage.setItem(levelsKey, 'not valid json');
			},
			{ subjectsKey: SELECTED_SUBJECTS_KEY, levelsKey: SELECTED_LEVELS_KEY }
		);
		await page.reload();
		await ready(page);
		await expect(levels.getByRole('button', { name: 'All' })).toHaveAttribute(
			'aria-pressed',
			'true'
		);

		await page.evaluate(
			({ levelsKey }) => {
				localStorage.setItem(levelsKey, JSON.stringify(['999', 'bogus']));
			},
			{ levelsKey: SELECTED_LEVELS_KEY }
		);
		await page.reload();
		await ready(page);
		await expect(levels.getByRole('button', { name: 'All' })).toHaveAttribute(
			'aria-pressed',
			'true'
		);
	});

	test('Mod+K focuses search and remains disabled while a dialog is open', async ({ page }) => {
		const trigger = subjectTrigger(page);
		await page.keyboard.press('Control+K');
		await expect(page.getByPlaceholder('Search subjects…')).toBeFocused();
		await page.keyboard.press('Escape');
		await expect(trigger).toBeFocused();
		await expect(page.getByPlaceholder('Search subjects…')).toBeHidden();

		await page.getByRole('button', { name: 'Settings' }).click();
		await expect(page.getByRole('switch', { name: 'Keyboard shortcut' })).toHaveCount(0);
		await page.keyboard.press('Control+K');
		await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible();
		await expect(page.getByPlaceholder('Search subjects…')).toBeHidden();
	});

	test('subject search exposes native scrolling, empty state, and avoids iOS focus zoom', async ({
		page
	}) => {
		const viewport = await page.locator('meta[name="viewport"]').getAttribute('content');
		expect(viewport).toContain('width=device-width');
		expect(viewport).not.toContain('user-scalable=no');
		expect(viewport).not.toContain('maximum-scale');

		const trigger = subjectTrigger(page);
		for (const size of [
			{ width: 390, height: 844 },
			{ width: 844, height: 390 },
			{ width: 1280, height: 800 }
		]) {
			await page.setViewportSize(size);
			await trigger.click();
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

			await input.fill('zzzz-no-match');
			await expect(list).toContainText('No results');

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
		const trigger = subjectTrigger(page);
		await trigger.click();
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
			await expect(trigger).toHaveAttribute('aria-expanded', 'true');
			await expect(items).toHaveCount(completeSubjectCount);
			await expect(trigger).toHaveAccessibleName('Subjects 1');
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

	test('selected subjects persist without pruning unknown codes and recover from invalid JSON', async ({
		page
	}) => {
		const trigger = subjectTrigger(page);
		const heatmap = heatmapRegion(page);
		await expect(heatmap).toBeHidden();
		await selectFirstSubject(page);
		await expect(heatmap).toBeVisible();
		await expect(page.getByRole('rowheader', { name: '7:00 am' })).toBeVisible();
		await expect(page.getByRole('rowheader', { name: '7:00 pm' })).toBeVisible();

		const storedAfterSelect = await page.evaluate(
			(key) => localStorage.getItem(key),
			SELECTED_SUBJECTS_KEY
		);
		expect(storedAfterSelect).not.toBeNull();
		const selectedCode = (JSON.parse(storedAfterSelect!) as string[])[0];

		await seedStorage(page, { codes: [selectedCode, 'UNKNOWN'] });
		await page.reload();
		await ready(page);
		await expect(trigger).toHaveAccessibleName('Subjects 1');
		expect(await page.evaluate((key) => localStorage.getItem(key), SELECTED_SUBJECTS_KEY)).toBe(
			JSON.stringify([selectedCode, 'UNKNOWN'])
		);

		await page.getByRole('button', { name: 'Clear selected subjects' }).click();
		await expect(trigger).toBeFocused();
		await expect(heatmap).toBeHidden();
		await page.reload();
		await ready(page);
		await expect(trigger).toHaveAccessibleName('Subjects');

		await page.evaluate((key) => localStorage.setItem(key, 'invalid JSON'), SELECTED_SUBJECTS_KEY);
		await page.reload();
		await ready(page);
		await expect(trigger).toHaveAccessibleName('Subjects');
	});

	test('subject, level, and Clear changes sync live across tabs via storage events', async ({
		context,
		page
	}) => {
		const secondPage = await context.newPage();
		await secondPage.goto('./');
		await ready(secondPage);
		await expect(heatmapRegion(secondPage)).toBeHidden();

		await selectSubjects(page, ['Computer Science CSCI']);
		await expect(subjectTrigger(secondPage)).toHaveAccessibleName('Subjects 1');
		await expect(heatmapRegion(secondPage)).toBeVisible();
		await expect(levelGroup(secondPage)).toBeVisible();
		expect(await cellValue(secondPage, 'Monday', '11:00 am')).toBe('60');

		await levelGroup(page).getByRole('button', { name: '100s' }).click();
		await expect(levelGroup(secondPage).getByRole('button', { name: '100s' })).toHaveAttribute(
			'aria-pressed',
			'true'
		);
		await expect(levelGroup(secondPage).getByRole('button', { name: 'All' })).toHaveAttribute(
			'aria-pressed',
			'false'
		);
		expect(await cellValue(secondPage, 'Monday', '9:00 am')).toBe('90');
		expect(await cellValue(secondPage, 'Monday', '11:00 am')).toBe('0');

		await page.getByRole('button', { name: 'Clear selected subjects' }).click();
		await expect(subjectTrigger(secondPage)).toHaveAccessibleName('Subjects');
		await expect(heatmapRegion(secondPage)).toBeHidden();
		await expect(levelGroup(secondPage)).toHaveCount(0);

		await selectSubjects(secondPage, ['Computer Science CSCI']);
		await expect(subjectTrigger(page)).toHaveAccessibleName('Subjects 1');
		await expect(levelGroup(page).getByRole('button', { name: 'All' })).toHaveAttribute(
			'aria-pressed',
			'true'
		);

		await secondPage.close();
	});

	test('load failure shows Schedule unavailable alert and Retry recovers without layout shift', async ({
		page
	}) => {
		await installClsObserver(page);
		let releaseRetry!: () => void;
		const retryGate = new Promise<void>((resolve) => {
			releaseRetry = resolve;
		});
		let failNext = true;
		await page.route('**/schedule.json*', async (route) => {
			if (failNext) {
				failNext = false;
				await route.fulfill({ status: 500, body: 'Internal Server Error' });
				return;
			}
			const response = await route.fetch();
			const payload = (await response.json()) as Record<string, unknown>;
			await retryGate;
			await route.fulfill({
				response,
				json: { ...payload, generatedAt: '2026-12-21T20:00:00.000Z' }
			});
		});

		await page.goto('./');
		const alert = page.getByRole('alert');
		await expect(alert).toBeVisible();
		await expect(alert).toContainText('Schedule unavailable');
		const alertBox = await alert.boundingBox();
		expect(alertBox).not.toBeNull();
		expect(Math.round(alertBox!.height)).toBe(36);
		const footer = page.locator('footer');
		const updated = footer.locator('time');
		await expect(updated).toHaveCount(0);
		const failedFooterBox = await footer.boundingBox();
		expect(failedFooterBox).not.toBeNull();

		await alert.getByRole('button', { name: 'Retry' }).click();
		await expect(page.getByRole('button', { name: 'Loading…' })).toBeDisabled();
		// Chromium flags shifts within 500ms of input as hadRecentInput, which the observer ignores.
		await page.waitForTimeout(600);
		releaseRetry();
		await ready(page);
		await expect(updated).toHaveText('Updated Dec 21, 2026');
		await expect(updated).toHaveAttribute('datetime', '2026-12-21T20:00:00.000Z');
		expect(await footer.boundingBox()).toEqual(failedFooterBox);
		expect(await readClsReport(page)).toEqual({ cls: 0, shifts: [] });
		await expect(alert).toBeHidden();
		await expect(subjectTrigger(page)).toBeFocused();
	});

	test('blocked browser storage preserves subject and level edits in memory without pageerror', async ({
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

		await selectSubjects(page, ['Computer Science CSCI']);
		await expect(heatmapRegion(page)).toBeVisible();
		await levelGroup(page).getByRole('button', { name: '100s' }).click();
		await expect(levelGroup(page).getByRole('button', { name: '100s' })).toHaveAttribute(
			'aria-pressed',
			'true'
		);
		expect(await cellValue(page, 'Monday', '11:00 am')).toBe('0');

		await page.getByRole('button', { name: 'Settings' }).click();
		const darkButton = page.getByRole('button', { name: 'Dark' });
		await expect(darkButton).toHaveAttribute('aria-pressed', 'false');
		await darkButton.click();
		await expect(darkButton).toHaveAttribute('aria-pressed', 'true');
		await expect(page.locator('html')).toHaveClass(/dark/);
		expect(pageErrors).toEqual([]);
	});

	test('footer stays anchored near the bottom of the viewport', async ({ page }) => {
		const footer = page.locator('footer');
		const position = await footer.evaluate((element) => ({
			bottom: element.getBoundingClientRect().bottom,
			viewport: innerHeight
		}));
		expect(position.viewport - position.bottom).toBeLessThanOrEqual(32);
	});

	test('reduced motion suppresses feature animation', async ({ page }) => {
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await selectFirstSubject(page);
		const chip = page.locator('[aria-label="Selected subjects"] [data-slot="badge"]').first();
		await expect(chip).toBeVisible();
		const animation = await chip.evaluate((element) => ({
			name: getComputedStyle(element).animationName,
			duration: getComputedStyle(element).animationDuration
		}));
		expect(animation.name).toBe('chip-enter');
		expect(Number.parseFloat(animation.duration)).toBeLessThanOrEqual(0.001);
	});

	test('nine course levels fit on one row at 360px+ and wrap cleanly to two rows at 320px', async ({
		page
	}) => {
		const allLevels = ['<100', '100', '200', '300', '400', '500', '600', 'other'] as const;
		await page.route('**/schedule.json*', async (route) => {
			const response = await route.fetch();
			const payload = (await response.json()) as {
				subjects: Array<{
					code: string;
					label: string;
					levels: Record<string, number[][]>;
				}>;
			};
			const subjects = payload.subjects.map((subject) => {
				if (subject.code !== 'CSCI') return subject;
				const template = subject.levels['100'];
				const levels: Record<string, number[][]> = {};
				for (const level of allLevels) {
					levels[level] = subject.levels[level] ?? template;
				}
				return { ...subject, levels };
			});
			await route.fulfill({ response, json: { ...payload, subjects } });
		});

		await page.goto('./');
		await ready(page);
		await selectSubjects(page, ['Computer Science CSCI']);

		const levels = levelGroup(page);
		const buttons = levels.getByRole('button');
		await expect(buttons).toHaveCount(9);

		const measureRows = () =>
			buttons.evaluateAll((elements) => {
				const tops = elements.map((element) => element.getBoundingClientRect().top);
				const rows: number[] = [];
				for (const top of tops) {
					if (!rows.some((rowTop) => Math.abs(rowTop - top) <= 1)) {
						rows.push(top);
					}
				}
				return {
					rowCount: rows.length,
					topSpread: Math.max(...tops) - Math.min(...tops),
					scrollWidth: document.documentElement.scrollWidth,
					innerWidth: window.innerWidth
				};
			});

		for (const viewport of [
			{ width: 360, height: 800 },
			{ width: 390, height: 844 },
			{ width: 1024, height: 800 }
		]) {
			await page.setViewportSize(viewport);
			const layout = await measureRows();
			expect(layout.rowCount).toBe(1);
			expect(layout.topSpread).toBeLessThanOrEqual(1);
			expect(layout.scrollWidth).toBeLessThanOrEqual(layout.innerWidth);
		}

		await page.setViewportSize({ width: 320, height: 640 });
		const narrowLayout = await measureRows();
		expect(narrowLayout.rowCount).toBe(2);
		expect(narrowLayout.scrollWidth).toBeLessThanOrEqual(narrowLayout.innerWidth);
	});

	test('mobile picker touch scroll does not select subjects and reaches the final option inside the viewport', async ({
		browser
	}) => {
		for (const viewport of [
			{ width: 844, height: 390 },
			{ width: 390, height: 320 }
		]) {
			const context = await browser.newContext({ viewport, hasTouch: true });
			const page = await context.newPage();
			await page.goto('./');
			await ready(page);

			await subjectTrigger(page).click();
			const popover = page.locator('[data-slot="popover-content"]');
			const listbox = page.getByRole('listbox', { name: 'Subjects' });
			const options = page.getByRole('option');
			await expect(popover).toBeVisible();
			await expect(options.first()).toBeVisible();

			const popoverBox = await popover.boundingBox();
			const listBox = await listbox.boundingBox();
			expect(popoverBox).not.toBeNull();
			expect(listBox).not.toBeNull();
			expect(popoverBox!.y + popoverBox!.height).toBeLessThanOrEqual(viewport.height);

			const cdp = await context.newCDPSession(page);
			const touchX = Math.round(listBox!.x + listBox!.width / 2);
			const startY = Math.round(listBox!.y + listBox!.height * 0.8);
			const endY = Math.round(listBox!.y + listBox!.height * 0.2);

			await cdp.send('Input.dispatchTouchEvent', {
				type: 'touchStart',
				touchPoints: [{ x: touchX, y: startY, id: 1 }]
			});
			for (let step = 1; step <= 6; step += 1) {
				const y = Math.round(startY + ((endY - startY) * step) / 6);
				await cdp.send('Input.dispatchTouchEvent', {
					type: 'touchMove',
					touchPoints: [{ x: touchX, y, id: 1 }]
				});
			}
			await cdp.send('Input.dispatchTouchEvent', {
				type: 'touchEnd',
				touchPoints: []
			});

			const scrollTop = await listbox.evaluate((element) => element.scrollTop);
			expect(scrollTop).toBeGreaterThan(0);
			await expect(subjectTrigger(page)).toHaveAccessibleName('Subjects');
			await expect(page.locator('[aria-label="Selected subjects"]')).toHaveCount(0);

			await listbox.evaluate((element) => {
				element.scrollTop = element.scrollHeight;
			});
			const lastOptionBox = await options.last().boundingBox();
			expect(lastOptionBox).not.toBeNull();
			expect(lastOptionBox!.y + lastOptionBox!.height).toBeLessThanOrEqual(viewport.height);

			await context.close();
		}
	});

	test('open popover keeps anchor geometry stable, locks scroll with zero CLS, and dismisses on first outside tap', async ({
		browser
	}) => {
		const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
		const page = await context.newPage();
		await installClsObserver(page);
		await page.goto('./');
		await ready(page);

		await subjectTrigger(page).click();
		const popover = page.locator('[data-slot="popover-content"]');
		const options = page.getByRole('option');
		await expect(popover).toBeVisible();
		await expect(options.first()).toBeVisible();

		const initialBox = await popover.boundingBox();
		expect(initialBox).not.toBeNull();

		await options.nth(0).click();
		const afterFirstBox = await popover.boundingBox();
		expect(afterFirstBox).not.toBeNull();
		expect(afterFirstBox!.width).toBe(initialBox!.width);
		expect(afterFirstBox!.x).toBe(initialBox!.x);

		await options.nth(1).click();
		const afterSecondBox = await popover.boundingBox();
		expect(afterSecondBox).not.toBeNull();
		expect(afterSecondBox!.width).toBe(initialBox!.width);
		expect(afterSecondBox!.x).toBe(initialBox!.x);

		await page.mouse.move(10, 420);
		await page.mouse.wheel(0, 600);
		await page.waitForTimeout(100);
		expect(await page.evaluate(() => window.scrollY)).toBe(0);
		expect(await readClsReport(page)).toEqual({ cls: 0, shifts: [] });

		const clearButton = page.getByRole('button', { name: 'Clear selected subjects' });
		const clearBox = await clearButton.boundingBox();
		expect(clearBox).not.toBeNull();
		await page.mouse.click(clearBox!.x + clearBox!.width / 2, clearBox!.y + clearBox!.height / 2);
		await expect(popover).toBeHidden();
		await expect(subjectTrigger(page)).toHaveAccessibleName('Subjects 2');

		await clearButton.click();
		await expect(subjectTrigger(page)).toHaveAccessibleName('Subjects');
		await expect(heatmapRegion(page)).toBeHidden();
		expect(await readClsReport(page)).toEqual({ cls: 0, shifts: [] });

		await context.close();
	});

	test('removing subject chips moves focus to the next chip and then to the Subjects trigger', async ({
		page
	}) => {
		await selectSubjects(page, [
			'Agricultural Business ABUS',
			'Agriculture AGRI',
			'Biological Sciences BIOL'
		]);

		await page.getByRole('button', { name: 'Remove Agriculture' }).click();
		await expect(page.getByRole('button', { name: 'Remove Biological Sciences' })).toBeFocused();

		await page.getByRole('button', { name: 'Remove Biological Sciences' }).click();
		await expect(page.getByRole('button', { name: 'Remove Agricultural Business' })).toBeFocused();

		await page.getByRole('button', { name: 'Remove Agricultural Business' }).click();
		await expect(subjectTrigger(page)).toBeFocused();
	});

	test('search ranking and keyboard multi-select replace query after Enter', async ({ page }) => {
		await page.keyboard.press('Control+K');
		const input = page.getByPlaceholder('Search subjects…');
		await expect(input).toBeFocused();

		await page.keyboard.type('CSCI 101');
		const options = page.getByRole('option');
		await expect(options).toHaveCount(1);
		await expect(options.first()).toHaveAccessibleName('Computer Science CSCI');

		await page.keyboard.press('Enter');
		await expect(subjectTrigger(page)).toHaveAccessibleName('Subjects 1');
		const selection = await input.evaluate((element: HTMLInputElement) => ({
			start: element.selectionStart,
			end: element.selectionEnd,
			length: element.value.length
		}));
		expect(selection).toEqual({ start: 0, end: 8, length: 8 });

		await page.keyboard.type('math');
		await expect(input).toHaveValue('math');
		await expect(options.first()).toHaveAccessibleName('Mathematics MATH');

		await page.keyboard.press('Enter');
		await expect(subjectTrigger(page)).toHaveAccessibleName('Subjects 2');
		await page.keyboard.press('Escape');
		await expect(page.getByRole('button', { name: 'Remove Computer Science' })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Remove Mathematics' })).toBeVisible();
	});

	test('top-level landmarks and lazy Settings dialog restore focus on Escape', async ({ page }) => {
		await expect(page.getByRole('banner')).toHaveCount(1);
		await expect(page.getByRole('main')).toHaveCount(1);
		await expect(page.getByRole('contentinfo')).toHaveCount(1);
		await expect(page.getByRole('main').locator('header, footer')).toHaveCount(0);

		const settingsTrigger = page.getByRole('button', { name: 'Settings' });
		await expect(settingsTrigger).toHaveAttribute('aria-haspopup', 'dialog');
		await expect(page.getByRole('dialog')).toHaveCount(0);

		await settingsTrigger.click();
		const dialog = page.getByRole('dialog', { name: 'Settings' });
		await expect(dialog).toBeVisible();

		const timeSwitch = page.getByRole('switch', { name: '24-hour time' });
		await expect(timeSwitch).not.toBeChecked();
		await timeSwitch.click();
		await expect(timeSwitch).toBeChecked();

		await page.keyboard.press('Escape');
		await expect(dialog).toBeHidden();
		await expect(settingsTrigger).toBeFocused();
	});

	test('forced-colors mode distinguishes pressed pills and switch track vs thumb', async ({
		page
	}) => {
		await page.emulateMedia({ forcedColors: 'active' });
		await selectSubjects(page, ['Computer Science CSCI']);

		const levels = levelGroup(page);
		const pressedPill = levels.getByRole('button', { name: '100s' });
		const unpressedPill = levels.getByRole('button', { name: '200s' });
		await pressedPill.click();
		await expect(pressedPill).toHaveAttribute('aria-pressed', 'true');
		await expect(pressedPill).toHaveAttribute('data-slot', 'toggle');
		await expect(unpressedPill).toHaveAttribute('aria-pressed', 'false');

		const systemColors = await page.evaluate(() => {
			const probe = document.createElement('div');
			probe.style.forcedColorAdjust = 'none';
			document.body.append(probe);
			const resolve = (keyword: string) => {
				probe.style.backgroundColor = keyword;
				return getComputedStyle(probe).backgroundColor;
			};
			const colors = {
				highlight: resolve('Highlight'),
				highlightText: resolve('HighlightText'),
				canvas: resolve('Canvas'),
				canvasText: resolve('CanvasText')
			};
			probe.remove();
			return colors;
		});

		await expect(pressedPill).toHaveCSS('background-color', systemColors.highlight);
		await expect(pressedPill).toHaveCSS('color', systemColors.highlightText);
		const pressedBg = await pressedPill.evaluate((el) => getComputedStyle(el).backgroundColor);
		const unpressedBg = await unpressedPill.evaluate((el) => getComputedStyle(el).backgroundColor);
		expect(pressedBg).toBe(systemColors.highlight);
		expect(pressedBg).not.toBe(systemColors.canvas);
		expect(pressedBg).not.toBe(unpressedBg);

		await page.getByRole('button', { name: 'Settings' }).click();
		const dialog = page.getByRole('dialog', { name: 'Settings' });
		await expect(dialog).toBeVisible();

		const checkedTrack = dialog.locator('[data-slot="switch"][data-checked]').first();
		const checkedThumb = checkedTrack.locator('[data-slot="switch-thumb"]');
		const uncheckedTrack = dialog.locator('[data-slot="switch"]:not([data-checked])').first();
		const uncheckedThumb = uncheckedTrack.locator('[data-slot="switch-thumb"]');

		await expect(checkedTrack).toHaveCSS('background-color', systemColors.highlight);
		await expect(checkedThumb).toHaveCSS('background-color', systemColors.highlightText);
		await expect(uncheckedTrack).toHaveCSS('background-color', systemColors.canvas);
		await expect(uncheckedThumb).toHaveCSS('background-color', systemColors.canvasText);

		const switchColors = await dialog.evaluate((root) => {
			const ct = root.querySelector('[data-slot="switch"][data-checked]')!;
			const cth = ct.querySelector('[data-slot="switch-thumb"]')!;
			const ut = root.querySelector('[data-slot="switch"]:not([data-checked])')!;
			const uth = ut.querySelector('[data-slot="switch-thumb"]')!;
			return {
				checkedTrackBg: getComputedStyle(ct).backgroundColor,
				checkedThumbBg: getComputedStyle(cth).backgroundColor,
				uncheckedTrackBg: getComputedStyle(ut).backgroundColor,
				uncheckedThumbBg: getComputedStyle(uth).backgroundColor
			};
		});

		expect(switchColors.checkedTrackBg).not.toBe(switchColors.checkedThumbBg);
		expect(switchColors.uncheckedTrackBg).not.toBe(switchColors.uncheckedThumbBg);
	});

	test('failed lazy Settings chunk reloads cleanly preserving selection and opens on retry', async ({
		page
	}) => {
		await selectSubjects(page, ['Computer Science CSCI']);
		await expect(subjectTrigger(page)).toHaveAccessibleName('Subjects 1');

		await page.evaluate(() => {
			(window as unknown as { __beforeSettingsReload?: boolean }).__beforeSettingsReload = true;
		});

		let shouldAbortNextChunk = true;
		let abortedCount = 0;
		await page.route('**/_app/immutable/**/*.js', async (route) => {
			if (shouldAbortNextChunk) {
				shouldAbortNextChunk = false;
				abortedCount += 1;
				await route.abort();
				return;
			}
			await route.continue();
		});

		const settingsTrigger = page.getByRole('button', { name: 'Settings' });
		await Promise.all([page.waitForEvent('load'), settingsTrigger.click()]);
		await ready(page);

		expect(abortedCount).toBe(1);
		expect(
			await page.evaluate(
				() => (window as unknown as { __beforeSettingsReload?: boolean }).__beforeSettingsReload
			)
		).toBeUndefined();
		await expect(subjectTrigger(page)).toHaveAccessibleName('Subjects 1');
		await expect(page.getByRole('button', { name: 'Remove Computer Science' })).toBeVisible();

		await settingsTrigger.click();
		await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible();
	});

	test('Settings close button aligns with title and never overlaps Weekends row on touch', async ({
		browser
	}) => {
		const context = await browser.newContext({
			viewport: { width: 390, height: 844 },
			hasTouch: true
		});
		const page = await context.newPage();
		await page.goto('./');
		await ready(page);

		await page.getByRole('button', { name: 'Settings' }).click();
		const dialog = page.getByRole('dialog', { name: 'Settings' });
		await expect(dialog).toBeVisible();

		const geometry = await dialog.evaluate((element) => {
			const title = element.querySelector('h2')!.getBoundingClientRect();
			const close = element.querySelector('button[aria-label="Close"], button:has(.sr-only)')!;
			const closeRect = close.getBoundingClientRect();
			const weekendsRow = element.querySelector('label[for="weekends"]')!.parentElement!;
			const weekendsRect = weekendsRow.getBoundingClientRect();
			return {
				closeBottom: closeRect.bottom,
				weekendsTop: weekendsRect.top,
				closeCenterY: closeRect.top + closeRect.height / 2,
				titleCenterY: title.top + title.height / 2
			};
		});

		expect(geometry.closeBottom).toBeLessThanOrEqual(geometry.weekendsTop);
		expect(Math.abs(geometry.closeCenterY - geometry.titleCenterY)).toBeLessThanOrEqual(2);
		await context.close();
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
