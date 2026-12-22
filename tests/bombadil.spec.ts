import { always } from '@antithesishq/bombadil';
import { extract } from '@antithesishq/bombadil/browser';

export * from '@antithesishq/bombadil/browser/defaults';

const hasHorizontalOverflow = extract(
	(state) => state.document.documentElement.scrollWidth > state.window.innerWidth
);

const headingText = extract((state) => state.document.querySelector('h1')?.textContent ?? '');

const openOverlayCount = extract((state) => {
	const dialogs = [
		...state.document.querySelectorAll('[role="dialog"]:not([data-slot="popover-content"])')
	].filter((el) => {
		if (el.hasAttribute('data-closed')) return false;
		const rect = el.getBoundingClientRect();
		return rect.width > 0 && rect.height > 0;
	});
	const listboxes = [...state.document.querySelectorAll('[role="listbox"]')].filter((el) => {
		if (el.closest('[data-closed]')) return false;
		const rect = el.getBoundingClientRect();
		return rect.width > 0 && rect.height > 0;
	});
	return dialogs.length + listboxes.length;
});

const heatmapVisible = extract((state) => {
	const region = state.document.querySelector('section[aria-label="Enrollment by day and time"]');
	if (!region) return false;
	const rect = region.getBoundingClientRect();
	return rect.width > 0 && rect.height > 0;
});

const hasSelectedChips = extract((state) => {
	const container = state.document.querySelector('[aria-label="Selected subjects"]');
	if (!container) return false;
	return container.querySelectorAll('[data-slot="badge"]').length > 0;
});

interface LayoutShiftEntry extends PerformanceEntry {
	readonly value: number;
	readonly hadRecentInput: boolean;
}

interface LayoutShiftTracker {
	total: number;
	readonly observer: PerformanceObserver;
}

interface WindowWithLayoutShiftTracker extends Window {
	readonly PerformanceObserver: typeof PerformanceObserver;
	__meettimeLayoutShiftTracker?: LayoutShiftTracker;
}

function recordLayoutShifts(tracker: LayoutShiftTracker, entries: readonly PerformanceEntry[]) {
	for (const entry of entries) {
		const shift = entry as LayoutShiftEntry;
		if (!shift.hadRecentInput) {
			tracker.total += shift.value;
		}
	}
}

const unexpectedLayoutShift = extract((state) => {
	const win = state.window as WindowWithLayoutShiftTracker;
	let tracker = win.__meettimeLayoutShiftTracker;
	if (!tracker) {
		const created: LayoutShiftTracker = {
			total: 0,
			observer: new win.PerformanceObserver((list) => {
				recordLayoutShifts(created, list.getEntries());
			})
		};
		created.observer.observe({ type: 'layout-shift', buffered: true });
		win.__meettimeLayoutShiftTracker = created;
		tracker = created;
	}
	recordLayoutShifts(tracker, tracker.observer.takeRecords());
	return tracker.total;
});

const openPopoverExceedsViewport = extract((state) => {
	const popovers = [
		...state.document.querySelectorAll('[data-slot="popover-content"][data-open]')
	].filter((el) => {
		if (el.hasAttribute('data-closed')) return false;
		const rect = el.getBoundingClientRect();
		return rect.width > 0 && rect.height > 0;
	});
	return popovers.some((el) => el.getBoundingClientRect().bottom > state.window.innerHeight + 1);
});

export const noHorizontalOverflow = always(() => !hasHorizontalOverflow.current);

export const headingPresent = always(() => headingText.current.includes('Chico State'));

export const overlayExclusivity = always(() => openOverlayCount.current <= 1);

export const heatmapMatchesSelection = always(
	() => heatmapVisible.current === hasSelectedChips.current
);

export const noUnexpectedLayoutShift = always(() => unexpectedLayoutShift.current === 0);

export const popoverFitsViewport = always(() => !openPopoverExceedsViewport.current);
