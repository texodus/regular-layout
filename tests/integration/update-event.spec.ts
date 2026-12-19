// ░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░
// ░░░░░░░░▄▀░█▀▄░█▀▀░█▀▀░█░█░█░░░█▀█░█▀▄░░░░░█░░░█▀█░█░█░█▀█░█░█░▀█▀░▀▄░░░░░░░░
// ░░░░░░░▀▄░░█▀▄░█▀▀░█░█░█░█░█░░░█▀█░█▀▄░▀▀▀░█░░░█▀█░░█░░█░█░█░█░░█░░░▄▀░░░░░░░
// ░░░░░░░░░▀░▀░▀░▀▀▀░▀▀▀░▀▀▀░▀▀▀░▀░▀░▀░▀░░░░░▀▀▀░▀░▀░░▀░░▀▀▀░▀▀▀░░▀░░▀░░░░░░░░░
// ░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░
// ┏━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┓
// ┃  *  Copyright (c) 2026, the Regular Layout Authors. This file is part  *  ┃
// ┃  *  of the Regular Layout library, distributed under the terms of the  *  ┃
// ┃  *  [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0). *  ┃
// ┗━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┛

import { expect, test } from "../helpers/coverage.ts";
import type { Page } from "@playwright/test";
import type { Layout } from "../../dist/index.js";
import { LAYOUTS } from "../helpers/fixtures.ts";
import { saveLayout, setupLayout } from "../helpers/integration.ts";

type Update = { source: string | null; layout: Layout; saved: Layout };

/**
 * Records every `regular-layout-update` onto `window.__updates`, with what
 * `save()` returned at the moment it fired.
 */
async function setup(page: Page, layout: Layout) {
	await setupLayout(page, layout);
	await page.evaluate(() => {
		const log: unknown[] = [];
		(window as unknown as { __updates: unknown[] }).__updates = log;
		const root = document.querySelector("regular-layout");
		root?.addEventListener("regular-layout-update", (e) => {
			log.push({
				source: e.detail.source,
				layout: structuredClone(e.detail.layout),
				saved: root.save(),
			});
		});
	});
}

const updates = (page: Page) =>
	page.evaluate(
		() => (window as unknown as { __updates: Update[] }).__updates,
	) as Promise<Update[]>;

const sources = async (page: Page) =>
	(await updates(page)).map((u) => u.source);

async function dividerAfter(page: Page, name: string) {
	const point = await page.evaluate((name) => {
		const r = document
			.querySelector(`regular-layout-frame[name="${name}"]`)
			?.getBoundingClientRect();
		return r ? { x: r.right, y: r.y + r.height / 2 } : null;
	}, name);

	expect(point).not.toBeNull();
	return point as { x: number; y: number };
}

/** The path of `AAA`'s frame and a drop point at the layout's right edge. */
async function dragTarget(page: Page) {
	const target = await page.evaluate(() => {
		const root = document.querySelector("regular-layout");
		const r = document
			.querySelector('regular-layout-frame[name="AAA"]')
			?.getBoundingClientRect();
		const box = root?.getBoundingClientRect();
		if (!root || !r || !box) return null;
		const path = root.calculateIntersect({
			clientX: r.x + 5,
			clientY: r.y + 50,
		});

		const drop = { clientX: box.right - 20, clientY: box.y + 100 };
		return path ? { path, drop } : null;
	});

	expect(target).not.toBeNull();
	return target as NonNullable<typeof target>;
}

test("api calls fire one api update each, with the applied tree", async ({
	page,
}) => {
	await setup(page, LAYOUTS.SINGLE_AAA);
	const steps = await page.evaluate(
		async ({ restored, synced }) => {
			const root = document.querySelector("regular-layout");
			const log = (window as unknown as { __updates: unknown[] }).__updates;
			const counts: number[] = [];
			await root?.restore(restored as Layout);
			counts.push(log.length);
			root?.restoreSync(synced as Layout);
			counts.push(log.length);
			await root?.insertPanel("CCC", [1]);
			counts.push(log.length);
			await root?.removePanel("CCC");
			counts.push(log.length);
			await root?.clear();
			counts.push(log.length);
			return counts;
		},
		{ restored: LAYOUTS.TWO_HORIZONTAL, synced: LAYOUTS.SINGLE_BBB },
	);

	expect(steps).toEqual([1, 2, 3, 4, 5]);
	for (const update of await updates(page)) {
		expect(update.source).toBe("api");
		expect(update.layout).toEqual(update.saved);
	}
});

test("a drop fires one user update, only once a cancelled before-resize resumes", async ({
	page,
}) => {
	await setup(page, LAYOUTS.THREE_HORIZONTAL);
	const { path, drop } = await dragTarget(page);
	const while_suspended = await page.evaluate(
		async ({ path, drop }) => {
			const root = document.querySelector("regular-layout");
			const log = (window as unknown as { __updates: unknown[] }).__updates;
			await root?.setOverlayState(drop, path);
			let gate = true;
			root?.addEventListener("regular-layout-before-resize", (e) => {
				if (gate) {
					gate = false;
					e.preventDefault();
				}
			});

			const done = root?.clearOverlayState(drop, path);
			await new Promise((r) => setTimeout(r, 20));
			const count = log.length;
			root?.resumeResize();
			await done;
			return count;
		},
		{ path, drop },
	);

	expect(while_suspended).toBe(0);
	const all = await updates(page);
	expect(all.map((u) => u.source)).toEqual(["user"]);
	expect(all[0].layout).toEqual(all[0].saved);
	expect(all[0].layout).toEqual(await saveLayout(page));
});

test("a cancelled drag fires a null-source update with the unchanged tree", async ({
	page,
}) => {
	await setup(page, LAYOUTS.THREE_HORIZONTAL);
	const before = await saveLayout(page);
	const { path, drop } = await dragTarget(page);
	await page.evaluate(
		async ({ path, drop }) => {
			const root = document.querySelector("regular-layout");
			await root?.setOverlayState(drop, path);
			await root?.clearOverlayState(null, path);
		},
		{ path, drop },
	);

	const all = await updates(page);
	expect(all.map((u) => u.source)).toEqual([null]);
	expect(all[0].layout).toEqual(before);
});

test("a divider drag fires no update while moving and one user update on pointerup", async ({
	page,
}) => {
	await setup(page, LAYOUTS.THREE_HORIZONTAL);
	const from = await dividerAfter(page, "AAA");
	await page.mouse.move(from.x, from.y);
	await page.mouse.down();
	await page.mouse.move(from.x + 100, from.y, { steps: 5 });
	expect(await updates(page)).toEqual([]);

	await page.mouse.up();
	await expect.poll(() => sources(page)).toEqual(["user"]);
	const [update] = await updates(page);
	expect(update.layout).toEqual(update.saved);
});

test("a cancelled divider drag fires a null-source update", async ({
	page,
}) => {
	await setup(page, LAYOUTS.THREE_HORIZONTAL);
	const before = await saveLayout(page);
	const from = await dividerAfter(page, "AAA");
	await page.mouse.move(from.x, from.y);
	await page.mouse.down();
	await page.mouse.move(from.x + 100, from.y, { steps: 5 });
	await page.evaluate(() => {
		const root = document.querySelector("regular-layout");
		for (const id of [1, 2, 3]) {
			root?.dispatchEvent(
				new PointerEvent("pointercancel", { pointerId: id, bubbles: true }),
			);
		}
	});

	await page.mouse.up();
	await expect.poll(() => sources(page)).toEqual([null]);
	expect((await updates(page))[0].layout).toEqual(before);
});

test("a divider click without movement fires a null-source update", async ({
	page,
}) => {
	await setup(page, LAYOUTS.THREE_HORIZONTAL);
	const at = await dividerAfter(page, "AAA");
	await page.mouse.move(at.x, at.y);
	await page.mouse.down();
	await page.mouse.up();
	await expect.poll(() => sources(page)).toEqual([null]);
});

test("a divider double-click fires a user update", async ({ page }) => {
	await setup(page, LAYOUTS.TWO_HORIZONTAL);
	const at = await dividerAfter(page, "AAA");
	await page.mouse.dblclick(at.x, at.y);
	await expect
		.poll(async () => (await sources(page)).includes("user"))
		.toBe(true);

	// The two clicks of the double-click each re-apply without a change.
	expect(await sources(page)).toEqual([null, null, "user"]);
});

test("tab clicks and closes fire user updates, the selected tab none", async ({
	page,
}) => {
	await setup(page, LAYOUTS.TWO_HORIZONTAL_WITH_TABS);
	const press = (name: string, close: boolean) =>
		page.evaluate(
			({ name, close }) => {
				const tab = document
					.querySelector(`regular-layout-frame[name="${name}"]`)
					?.shadowRoot?.querySelector("regular-layout-tab");
				const target = close ? tab?.children[1] : tab;
				target?.dispatchEvent(new PointerEvent("pointerdown", { button: 0 }));
			},
			{ name, close },
		);

	await press("BBB", false);
	await expect.poll(() => sources(page)).toEqual(["user"]);
	expect((await updates(page))[0].layout).toMatchObject({
		children: [{ tabs: ["AAA", "BBB"], selected: 1 }, { tabs: ["CCC"] }],
	});

	await press("BBB", false);
	await page.waitForTimeout(50);
	expect(await sources(page)).toEqual(["user"]);

	await press("BBB", true);
	await expect.poll(() => sources(page)).toEqual(["user", "user"]);
	expect(JSON.stringify((await updates(page))[1].layout)).not.toContain(
		'"BBB"',
	);
});

test("updates discarded by restoreSync while suspended fire none", async ({
	page,
}) => {
	await setup(page, LAYOUTS.SINGLE_AAA);
	await page.evaluate(async (replacement) => {
		const root = document.querySelector("regular-layout");
		root?.addEventListener("regular-layout-before-resize", (e) => {
			e.preventDefault();
		});

		const parked = root?.insertPanel("BBB", [1]);
		const queued = root?.insertPanel("CCC", [2]);
		await new Promise((r) => setTimeout(r, 20));
		root?.restoreSync(replacement as Layout);
		root?.resumeResize();
		await Promise.all([parked, queued]);
	}, LAYOUTS.SINGLE_DDD);

	const all = await updates(page);
	expect(all.map((u) => u.source)).toEqual(["api"]);
	expect(all[0].layout).toMatchObject(LAYOUTS.SINGLE_DDD);
});

test("a batch of queued updates fires one per entry, in order, with its source", async ({
	page,
}) => {
	await setup(page, LAYOUTS.TWO_HORIZONTAL_WITH_TABS);
	await page.evaluate(async () => {
		const root = document.querySelector("regular-layout");
		let gate = true;
		root?.addEventListener("regular-layout-before-resize", (e) => {
			if (gate) {
				gate = false;
				e.preventDefault();
			}
		});

		const parked = root?.select("BBB", { source: "user" });
		const queued = [
			root?.insertPanel("DDD", [2]),
			root?.removePanel("CCC", { source: "user" }),
		];

		await new Promise((r) => setTimeout(r, 20));
		root?.resumeResize();
		await Promise.all([parked, ...queued]);
	});

	const all = await updates(page);
	expect(all.map((u) => u.source)).toEqual(["user", "api", "user"]);
	for (const update of all) {
		expect(update.layout).toEqual(update.saved);
	}

	expect(JSON.stringify(all[0].layout)).not.toContain('"DDD"');
	expect(JSON.stringify(all[1].layout)).toContain('"CCC"');
	expect(JSON.stringify(all[2].layout)).not.toContain('"CCC"');
});

test("maximize and minimize fire no update", async ({ page }) => {
	await setup(page, LAYOUTS.TWO_HORIZONTAL);
	await page.evaluate(async () => {
		const root = document.querySelector("regular-layout");
		await root?.maximize("AAA");
		await root?.minimize();
	});

	expect(await updates(page)).toEqual([]);
});
