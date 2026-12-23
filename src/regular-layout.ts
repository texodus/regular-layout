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

/**
 * This module defines the `<regular-layout>` custom element for browser
 * environments.
 *
 * @packageDocumentation
 */

import { EMPTY_PANEL } from "./core/types.ts";
import {
	create_css_grid_layout,
	create_css_maximize_layout,
} from "./layout/generate_grid.ts";
import type {
	LayoutPath,
	Layout,
	LayoutDivider,
	TabLayout,
	OverlayMode,
	LayoutUpdateSource,
	LayoutUpdateDetail,
	Orientation,
	LayoutPathTraversal,
	LayoutMeasurement,
	ViewWindow,
} from "./core/types.ts";

import { calculate_intersection } from "./layout/calculate_intersect.ts";
import { remove_child } from "./layout/remove_child.ts";
import { insert_child } from "./layout/insert_child.ts";
import { redistribute_panel_sizes } from "./layout/redistribute_panel_sizes.ts";
import { viewWindowToLocalRect } from "./layout/generate_overlay.ts";
import { flatten } from "./layout/flatten.ts";
import { calculate_path } from "./layout/calculate_path.ts";
import { PresizeQueue } from "./model/presize_queue.ts";
import {
	OverlayController,
	type OverlayHost,
} from "./model/overlay_controller.ts";

import {
	DEFAULT_PHYSICS,
	type PhysicsUpdate,
	type Physics,
} from "./core/constants.ts";

/**
 * An interface which models the fields of `PointerEvent` that
 * `<regular-layour>` actually uses, making it easier to sub out with an
 * JavaScript object lieral when you don't have a `PointerEvent` handy.
 */
export interface PointerEventCoordinates {
	clientX: number;
	clientY: number;
}

/**
 * A Web Component that provides a resizable panel layout system.
 * Panels are arranged using CSS Grid and can be resized by dragging dividers.
 *
 * The component uses Shadow DOM and CSS Grid to manage layout.
 *
 * @example
 * ```html
 * <regular-layout>
 *   <div name="sidebar">Sidebar content</div>
 *   <div name="main">Main content</div>
 * </regular-layout>
 * ```
 *
 * @example
 * ```typescript
 * const layout = document.querySelector('regular-layout');
 *
 * // Insert panels into the grid layout
 * layout.insertPanel('main');
 * layout.insertPanel('sidebar');
 *
 * // Remove a panel (DOM child is still connected, but not slotted)
 * layout.removePanel('sidebar');
 *
 * // Save current layout
 * const state = layout.save();
 *
 * // Restore layout later
 * layout.restore(state);
 * ```
 *
 * @remarks
 *
 * Why does this implementation use a `<slot>` at all? We must use
 * `<slot>` and the Shadow DOM to scope the grid CSS rules to each
 * instance of `<regular-layout>` (without e.g. giving them unique
 * `"id"` and injecting into `document,head`), and we can only select
 * `::slotted` light DOM children from `adoptedStyleSheets` on the
 * `ShadowRoot`.
 *
 * Why does this implementation use a single `<slot>` and the child
 * `"name"` attribute, as opposed to a named `<slot name="my_slot">`
 * and the built-in `"slot"` child attribute? Children with a `"slot"`
 * attribute don't fallback to the un-named `<slot>`, so using the
 * latter implementation would require synchronizing the light DOM
 * and shadow DOM slots/slotted children continuously.
 *
 * Note that `::slotted()` only matches *directly* slotted nodes - it
 * does not pierce a slotted `<slot>`. A consumer that wants to forward
 * its own light-DOM content through `<regular-layout>` therefore cannot
 * place a bare `<slot name="X">` as a layout child and expect it to be
 * grid-positioned; instead, wrap the forwarding slot in a concrete
 * `<regular-layout-frame name="X">` (which *is* directly slotted and so
 * matched by the generated `::slotted([name="X"])` rules).
 *
 */
export class RegularLayout extends HTMLElement {
	private _shadowRoot: ShadowRoot;
	/** The committed layout tree - what is on screen. */
	private _panel: Layout;

	/**
	 * The latest layout tree requested by a committing mutation, which may
	 * still be suspended or queued behind a `before-resize`. Mutations build on
	 * this rather than `_panel` so concurrent updates compose instead of each
	 * clobbering the in-flight one.
	 */
	private _intended: Layout;
	private _stylesheet: CSSStyleSheet;
	private _cursor_stylesheet: CSSStyleSheet;
	private _drag_target?: [
		divider: LayoutDivider,
		col: number,
		row: number,
		pointer_id: number,
	];
	private _cursor_override: boolean;
	private _dimensions?: { box: DOMRect; style: CSSStyleDeclaration };
	private _physics: Physics;
	private _presizeQueue: PresizeQueue;
	private _overlayController: OverlayController;
	private _maximized?: string;
	private _resize_observer?: ResizeObserver;

	constructor() {
		super();
		this._physics = DEFAULT_PHYSICS;
		this._panel = structuredClone(EMPTY_PANEL);
		this._intended = this._panel;
		this._shadowRoot = this.attachShadow({ mode: "open" });
		this._shadowRoot.innerHTML = `<slot></slot>`;
		this._stylesheet = new CSSStyleSheet();
		this._cursor_stylesheet = new CSSStyleSheet();
		this._cursor_override = false;
		const event_name = `${this._physics.CUSTOM_EVENT_NAME_PREFIX}-before-resize`;
		this._presizeQueue = new PresizeQueue(this, event_name, () => {
			this._dimensions = undefined;
		});

		this._overlayController = new OverlayController(this.create_overlay_host());
		this._shadowRoot.adoptedStyleSheets = [
			this._stylesheet,
			this._cursor_stylesheet,
		];
	}

	connectedCallback() {
		this._resize_observer ??= new ResizeObserver(() => {
			this._dimensions = undefined;
		});

		this._resize_observer.observe(this);
		this.addEventListener("dblclick", this.onDblClick);
		this.addEventListener("pointerdown", this.onPointerDown);
		this.addEventListener("pointerup", this.onPointerUp);
		this.addEventListener("pointermove", this.onPointerMove);
		this.addEventListener("pointercancel", this.onPointerCancel);
		this.addEventListener("lostpointercapture", this.onPointerLost);
		this.addEventListener("pointerleave", this.onPointerLost);
		this.update_touch_listener();
	}

	disconnectedCallback() {
		this._resize_observer?.disconnect();
		this.removeEventListener("dblclick", this.onDblClick);
		this.removeEventListener("pointerdown", this.onPointerDown);
		this.removeEventListener("pointerup", this.onPointerUp);
		this.removeEventListener("pointermove", this.onPointerMove);
		this.removeEventListener("pointercancel", this.onPointerCancel);
		this.removeEventListener("lostpointercapture", this.onPointerLost);
		this.removeEventListener("pointerleave", this.onPointerLost);
		this.update_touch_listener();
	}

	/**
	 * Determines which panel is at a given screen coordinate.
	 *
	 * @param coordinates - `PointerEvent`, `MouseEvent`, or just X and Y
	 *     coordinates in screen pixels.
	 * @returns Panel information if a panel is at that position, null otherwise.
	 */
	calculateIntersect = (
		coordinates: PointerEventCoordinates,
	): LayoutPath | null => {
		const [col, row, _] = this.relativeCoordinates(coordinates, false);
		return calculate_intersection(col, row, this._panel);
	};

	/**
	 * Calculates the index path for a panel with the given name.
	 *
	 * @param name - The name of the panel to find.
	 * @returns The panel's index path if found, `null` otherwise.
	 */
	calculatePath = (name: string): number[] | null => {
		return calculate_path(name, this._panel);
	};

	/**
	 * Sets the visual overlay state during drag-and-drop operations.
	 * Displays a preview of where a panel would be placed at the given coordinates.
	 *
	 * @param event - `PointerEvent`, `MouseEvent`, or just X and Y
	 *     coordinates in screen pixels.
	 * @param dragTarget - A `LayoutPath` (presumably from `calculateIntersect`)
	 *     which points to the drag element in the current layout.
	 * @param className - The CSS class name to use for the overlay panel
	 *     (defaults to "overlay").
	 * @param mode - Overlay rendering mode: "grid" uses CSS grid to position
	 *     the target, "absolute" positions the panel absolutely. Defaults to
	 *     "absolute".
	 */
	setOverlayState = async (
		event: PointerEventCoordinates,
		target: LayoutPath,
		className?: string,
		mode?: OverlayMode,
	) => {
		await this._overlayController.set(event, target, className, mode);
	};

	/**
	 * Clears the overlay state and commits the panel placement.
	 *
	 * @param event - `PointerEvent`, `MouseEvent`, or just X and Y
	 *     coordinates in screen pixels, at which to drop the panel. Pass
	 *     `null` to cancel the drag instead, restoring the pre-drag layout.
	 * @param dragTarget - A `LayoutPath` (presumably from `calculateIntersect`)
	 *     which points to the drag element in the current layout.
	 * @param className - The CSS class name to use for the overlay panel
	 *     (defaults to "overlay").
	 * @param mode - Overlay rendering mode that was used, must match the mode
	 *     passed to `setOverlayState`. Defaults to "absolute".
	 */
	clearOverlayState = async (
		event: PointerEventCoordinates | null,
		target: LayoutPath,
		className?: string,
	) => {
		await this._overlayController.clear(event, target, className);
	};

	/**
	 * Inserts a new panel into the layout at a specified path.
	 *
	 * @param name - Unique identifier for the new panel.
	 * @param path - Index path defining where to insert.
	 * @param split - Force a split in the layout at the end of `path`
	 *     regardless if there is a leaf at this position or not. Optionally,
	 *.    `split` may be your preferred `Orientation`, which will be used by
	 *     the new `SplitPanel` _if_ there is an option of orientation (e.g. if
	 *     the layout had no pre-existing `SplitPanel`)
	 */
	insertPanel = async (
		name: string,
		path: LayoutPathTraversal = [],
		split?: boolean | Orientation,
	) => {
		let orientation: Orientation | undefined;
		if (typeof split === "boolean" && split) {
			orientation = "horizontal";
		} else if (typeof split === "string") {
			orientation = split;
		}

		await this.restore(insert_child(this._intended, name, path, orientation));
	};

	/**
	 * Removes a panel from the layout by name.
	 *
	 * @param name - Name of the panel to remove
	 * @param options.source - The origin reported by the `<prefix>-update`
	 *     event. Defaults to `"api"`; pass `"user"` when removing on behalf of
	 *     a user gesture (as `<regular-layout-tab>`'s close button does).
	 */
	removePanel = async (
		name: string,
		{ source = "api" }: { source?: LayoutUpdateSource } = {},
	) => {
		await this.commit(flatten(remove_child(this._intended, name)), source);
	};

	/**
	 * Selects a panel by `name`, making it the front-most tab within its
	 * containing stack, then dispatches a `<prefix>-select` event with
	 * `detail: { name }`.
	 *
	 * The event fires whenever a tab is selected - including re-selecting the
	 * already-active tab, or selecting the sole tab of a single-element stack -
	 * so consumers can always map a tab interaction to an "active panel". When
	 * the selection actually changes, a `<prefix>-update` event is also
	 * dispatched once the change is applied.
	 *
	 * @param name - The name of the panel to select.
	 * @param options.source - The origin reported by the `<prefix>-update`
	 *     event. Defaults to `"api"`; pass `"user"` when selecting on behalf of
	 *     a user gesture (as `<regular-layout-tab>` does).
	 */
	select = async (
		name: string,
		{ source = "api" }: { source?: LayoutUpdateSource } = {},
	) => {
		const layout = structuredClone(this._intended);
		const tab_panel = this.getPanel(name, layout);
		if (!tab_panel) {
			return;
		}

		const index = tab_panel.tabs.indexOf(name);
		if (index !== -1 && tab_panel.selected !== index) {
			tab_panel.selected = index;
			await this.commit(layout, source);
		}

		const event_name = `${this._physics.CUSTOM_EVENT_NAME_PREFIX}-select`;
		this.dispatchEvent(new CustomEvent(event_name, { detail: { name } }));
	};

	/**
	 * Retrieves a panel by name from the layout tree.
	 *
	 * @param name - Name of the panel to find.
	 * @param layout - Optional layout tree to search in (defaults to current layout).
	 * @returns The TabLayout containing the panel if found, null otherwise.
	 */
	getPanel = (name: string, layout: Layout = this._panel): TabLayout | null => {
		if (layout.type === "tab-layout") {
			if (layout.tabs.includes(name)) {
				return layout;
			}

			return null;
		}

		for (const child of layout.children) {
			const found = this.getPanel(name, child);
			if (found) {
				return found;
			}
		}

		return null;
	};

	/**
	 * Clears the entire layout, unslotting all panels.
	 */
	clear = async () => {
		await this.restore(EMPTY_PANEL);
	};

	/**
	 * Maximizes a panel by `name`, rendering it full-size and hiding every
	 * other panel. This is transient display state - it is **not** persisted by
	 * {@link save}, and any subsequent {@link restore} resets the layout to the
	 * minimized (normal, multi-panel) view.
	 *
	 * Before applying, dispatches a cancelable `regular-layout-before-resize`
	 * event (as {@link restore} does) whose paths describe the post-maximize
	 * geometry - a single full-window entry for `name`. If the event is
	 * cancelled via `preventDefault()`, the update is suspended until
	 * {@link resumeResize} is called.
	 *
	 * Has no effect if `name` is not present in the current layout.
	 *
	 * @param name - The name of the panel to maximize.
	 */
	maximize = async (name: string) => {
		if (!this.getPanel(name, this._intended)) {
			return;
		}

		// The post-maximize geometry as a `Layout`: `name` alone, full-window.
		// Panels hidden by the maximize are absent from the presize paths,
		// consistent with `calculate_presize_paths`' visible-panels-only
		// semantics.
		const layout: Layout = { type: "tab-layout", tabs: [name], selected: 0 };
		await this._presizeQueue.run(layout, () => {
			this._maximized = name;
			this._stylesheet.replaceSync(
				create_css_maximize_layout(name, this._physics),
			);
		});
	};

	/**
	 * Restores the normal multi-panel view after a {@link maximize}, without
	 * altering the layout tree. No-op if no panel is currently maximized.
	 *
	 * Before applying, dispatches a cancelable `regular-layout-before-resize`
	 * event (as {@link restore} does) with paths for the restored multi-panel
	 * geometry. If the event is cancelled via `preventDefault()`, the update
	 * is suspended until {@link resumeResize} is called.
	 */
	minimize = async () => {
		if (this._maximized === undefined) {
			return;
		}

		await this._presizeQueue.run(this._intended, () => {
			this._maximized = undefined;
			this._stylesheet.replaceSync(
				create_css_grid_layout(this._panel, undefined, this._physics),
			);
		});
	};

	/**
	 * Restores the layout from a saved state synchronously, without
	 * dispatching the `regular-layout-before-resize` event.
	 *
	 * Supersedes any update still suspended or queued behind a
	 * `regular-layout-before-resize`: those are discarded (their promises
	 * resolve without applying). A suspended transition must still be
	 * released via {@link resumeResize}.
	 *
	 * @param layout - The layout tree to restore
	 */
	restoreSync = (layout: Layout, _is_flattened: boolean = false) => {
		this._presizeQueue.cancelPending();
		const panel = !_is_flattened ? flatten(layout) : layout;
		this._intended = panel;
		this._dimensions = undefined;
		this._maximized = undefined;
		this._panel = panel;
		const css = create_css_grid_layout(this._panel, undefined, this._physics);
		this._stylesheet.replaceSync(css);
		this.dispatch_applied("api");
	};

	/**
	 * Restores the layout from a saved state.
	 *
	 * Before applying, dispatches a cancelable `regular-layout-before-resize`
	 * event. If the event is cancelled via `preventDefault()`, the layout
	 * update is suspended until {@link resumeResize} is called. Updates made
	 * while one is suspended are queued and applied in order once it lands,
	 * under a single further `regular-layout-before-resize`; the returned
	 * promise resolves when this update has been applied.
	 *
	 * @param layout - The layout tree to restore
	 *
	 * @example
	 * ```typescript
	 * const layout = document.querySelector('regular-layout');
	 * const savedState = JSON.parse(localStorage.getItem('layout'));
	 * await layout.restore(savedState);
	 * ```
	 */
	restore = async (layout: Layout, _is_flattened: boolean = false) => {
		const panel = !_is_flattened ? flatten(layout) : layout;
		await this.commit(panel, "api");
	};

	/**
	 * Makes `panel` the intended layout tree and applies it once any
	 * `before-resize` gate allows.
	 */
	private commit = async (
		panel: Layout,
		source: LayoutUpdateSource | null = null,
	) => {
		this._intended = panel;
		await this._presizeQueue.run(panel, () => {
			this._maximized = undefined;
			this._panel = panel;
			const css = create_css_grid_layout(this._panel, undefined, this._physics);
			this._stylesheet.replaceSync(css);
			this.dispatch_applied(source);
		});
	};

	/** Dispatches `<prefix>-update` for the just-applied `_panel`. */
	private dispatch_applied(source: LayoutUpdateSource | null) {
		const event_name = `${this._physics.CUSTOM_EVENT_NAME_PREFIX}-update`;
		const detail: LayoutUpdateDetail = { layout: this._panel, source };
		this.dispatchEvent(new CustomEvent(event_name, { detail }));
	}

	/**
	 * Resumes a layout update that was suspended by cancelling the
	 * `regular-layout-before-resize` event.
	 */
	resumeResize = () => {
		this._presizeQueue.resume();
	};

	/**
	 * Serializes the current layout state, which can be restored via `restore`.
	 * This is the committed (on-screen) tree; updates still suspended behind a
	 * `regular-layout-before-resize` are not included.
	 *
	 * @returns The current layout tree
	 *
	 * @example
	 * ```typescript
	 * const layout = document.querySelector('regular-layout');
	 * const state = layout.save();
	 * localStorage.setItem('layout', JSON.stringify(state));
	 * ```
	 */
	save = (): Layout => {
		return structuredClone(this._panel);
	};

	/**
	 * Override this instance's global constants.
	 *
	 * @param physics
	 */
	restorePhysics(physics: PhysicsUpdate) {
		this._physics = Object.freeze({
			...this._physics,
			...physics,
		});

		this.update_touch_listener();
	}

	/**
	 * Get this instance's constants.
	 *
	 * @returns The current constants
	 */
	savePhysics(): Physics {
		return this._physics;
	}

	/**
	 * Converts screen coordinates to relative layout coordinates.
	 *
	 * Transforms absolute pixel positions into normalized coordinates (0-1 range)
	 * relative to the layout's bounding box.
	 *
	 * @param coordinates - `PointerEvent`, `MouseEvent`, or just X and Y
	 *     coordinates in screen pixels.
	 * @returns A tuple containing:
	 *   - col: Normalized X coordinate (0 = left edge, 1 = right edge)
	 *   - row: Normalized Y coordinate (0 = top edge, 1 = bottom edge)
	 *   - box: The layout element's bounding rectangle
	 */
	relativeCoordinates = (
		event: PointerEventCoordinates,
		recalculate_bounds: boolean = true,
	): [number, number, DOMRect, CSSStyleDeclaration] => {
		if (recalculate_bounds || !this._dimensions) {
			this._dimensions = {
				box: this.getBoundingClientRect(),
				style: getComputedStyle(this),
			};
		}

		const box = this._dimensions.box;
		const style = this._dimensions.style;
		const paddingLeft = parseFloat(style.paddingLeft);
		const paddingTop = parseFloat(style.paddingTop);
		const contentWidth =
			box.width - paddingLeft - parseFloat(style.paddingRight);

		const contentHeight =
			box.height - paddingTop - parseFloat(style.paddingBottom);

		const localX = event.clientX - box.left - paddingLeft;
		const localY = event.clientY - box.top - paddingTop;
		const col = Math.max(0, Math.min(1, localX / contentWidth));
		const row = Math.max(0, Math.min(1, localY / contentHeight));
		return [col, row, box, style];
	};

	/**
	 * Converts a {@link ViewWindow} (normalized 0–1 coordinates) to a
	 * `DOMRect` in screen pixels, accounting for padding and optionally the
	 * `child`'s `margin`.
	 *
	 * Measures the host on every call, so the result is always current. To
	 * convert many windows while writing to the DOM in between (e.g. sizing
	 * each panel as it is measured), take one {@link measure} snapshot and
	 * convert against it instead, so the writes don't force a layout per
	 * call.
	 *
	 * @param window - The view window to convert.
	 * @param child - A panel whose `margin` to subtract.
	 * @returns A `DOMRect` representing the window in screen coordinates.
	 */
	realCoordinates = (window: ViewWindow, child?: HTMLElement): DOMRect =>
		this.measure().realCoordinates(window, child);

	/**
	 * Measures the host's bounds and padding now and returns them as a
	 * snapshot that never updates. The caller decides how long it stays
	 * valid.
	 *
	 * @returns A {@link LayoutMeasurement} of the host as it is now.
	 */
	measure = (): LayoutMeasurement => {
		const box = this.getBoundingClientRect();
		const { paddingLeft, paddingTop, paddingRight, paddingBottom } =
			getComputedStyle(this);

		const padding = { paddingLeft, paddingTop, paddingRight, paddingBottom };
		return {
			box,
			realCoordinates: (window, child) => {
				const margin = child ? getComputedStyle(child) : undefined;
				const local = viewWindowToLocalRect(window, box, padding, margin);
				return new DOMRect(
					box.left + local.x,
					box.top + local.y,
					local.width,
					local.height,
				);
			},
		};
	};

	/**
	 * Calculates the Euclidean distance in pixels between the current pointer
	 * coordinates and a drag target's position within the layout.
	 *
	 * @param coordinates - The current pointer event coordinates.
	 * @param drag_target - The layout path representing the drag target
	 * 	   position.
	 * @returns The distance in pixels between the coordinates and the drag
	 *     target.
	 */
	diffCoordinates = (
		event: PointerEventCoordinates,
		drag_target: LayoutPath,
	): number => {
		const [column, row, box] = this.relativeCoordinates(event, false);
		const dx = (column - drag_target.column) * box.width;
		const dy = (row - drag_target.row) * box.height;
		return Math.sqrt(dx ** 2 + dy ** 2);
	};

	//  ▇█████████████████■■■■ȺȺȺȺȺ▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀ȺȺȺȺȺ■■■■■█████████████████
	//  ███████▛▀▀█▃▄▄▅▆▆▆▇▇▇██████████████████████████████▇▇▇▆▆▆▅▅▄▃█▀▀▜███████
	//  ████▛▚▅▇███▍ ▗▄▃¯"▜██▘   ▜██▍  ▀█▋ ▐█▀▔▂▄▃ ▔▜█  ▗▃▃▃▄▊  ▄▄▃ ▔▜██▇▅▃▀████
	//  ███▋╺██████▍ ▐██▋  █▘ ◨Ƚ "██▍ ▙▁ ▀ ▐▋  █▛▀▀▀▜█  ´▂▂Ŋ█▊  °"▔ ▃██████▍▐███
	//  ████▄▝▜████▍ ▝▀▀ ▂▟▘ ▄▄▄▄ "█▍ ██▄  ▐█▃ ▝▀▀  ▐█  ▝▀▀▀▀▊  ██▖ ▝████▛▀▄████
	//  ██████▇▆▄▃█▀▀Ⱥ▼■███▇▇████▇▇█▇▇████▇████▇▇▇████▇▇▇▇▇▇▇█▇■◘▀▀▀▀▂▃▄▅▇██████
	//  ███████████████▇▇▆▆▆▅▅▅▅▅▅▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▅▅▅▅▅▅▆▆▆▇▇███████████████
	//
	//
	//   ┏▅▅▖ ▗▅▅▶  ▅▅▅▅▅▅▅ ▗▅▅▅▅▅▅▖ ▅▅▅▅▅▄▄▂       ▃▅▆▆▆▄▁  ┏▅▅▖  ▅▅▖▅▅▅▅▅▅▅▅▅
	//   ┣██▌▗██▛   ██▊▔▔▔▔ ▐██▋▔▔▔` ███▍"▜██▙     ▟██▘▔███▖ ▐██▌  ██▌^▔▔███^▔^
	//   ┣██▙██▋    ██▊▂▂▂  ▐██▋▂▂▂  ███▍ ▐██▋    ▐███  ▐██▋ ▐██▌  ██▌   ███▎
	//   ┣██████▌   ███▀▀▀  ▐███▀▀▘  ██████▛▀     ▐███  ▐██▋ ▐██▌  ██▌   ███▎
	//   ┣██▛ ▜██▖  ██▊     ▐██▋     ███▍         ▝███  ▟██▌ ▐██▌  ██▌   ███▎
	//   ┣██▌  ███  ███▆▆▆▆▎▐███▆▆▆▅ ███▍          ▀██▙▅██▛  ▝███▅▆██▘   ███▎
	//   ▔▔▔`  ´▔▔` ▔▔▔▔▔▔▔ ´▔▔▔▔▔▔▔ ▔▔▔             ▔""▔¯     ▔""^▔     ▔▔▔

	private create_overlay_host(): OverlayHost {
		const self = this;
		return {
			get panel() {
				return self._intended;
			},
			get physics() {
				return self._physics;
			},
			get stylesheet() {
				return self._stylesheet;
			},
			get presizeQueue() {
				return self._presizeQueue;
			},
			relativeCoordinates: (event, recalculate) =>
				self.relativeCoordinates(event, recalculate),
			commit: (layout, source) => self.commit(flatten(layout), source),
			querySelector: (selectors) => self.querySelector(selectors),
			dispatchEvent: (event) => self.dispatchEvent(event),
		};
	}

	private onDblClick = async (event: MouseEvent) => {
		const [col, row, rect] = this.relativeCoordinates(event, false);
		const divider = calculate_intersection(col, row, this._panel, {
			rect,
			size: this._physics.GRID_DIVIDER_SIZE,
		});

		if (divider?.type === "horizontal" || divider?.type === "vertical") {
			const panel = redistribute_panel_sizes(
				this._intended,
				divider.path,
				undefined,
			);

			await this.commit(panel, "user");
		}
	};

	private hit_divider(
		coordinates: PointerEventCoordinates,
		target: EventTarget | null,
	): [LayoutDivider, number, number] | null {
		if (this._physics.GRID_DIVIDER_CHECK_TARGET && target !== this) {
			return null;
		}

		const [col, row, rect] = this.relativeCoordinates(coordinates);
		const size = this._physics.GRID_DIVIDER_SIZE;
		const hit = calculate_intersection(col, row, this._panel, { rect, size });
		return hit && hit.type !== "layout-path" ? [hit, col, row] : null;
	}

	private update_touch_listener() {
		if (this.isConnected && this._physics.GRID_DIVIDER_TOUCH_RESIZE) {
			this.addEventListener("touchstart", this.onTouchStart, {
				passive: false,
			});
		} else {
			this.removeEventListener("touchstart", this.onTouchStart);
		}
	}

	private onTouchStart = (event: TouchEvent) => {
		const touch = event.changedTouches[0];
		if (event.cancelable && touch && this.hit_divider(touch, event.target)) {
			event.preventDefault();
		}
	};

	private onPointerDown = (event: PointerEvent) => {
		if (event.button !== 0) {
			return;
		}

		const hit = this.hit_divider(event, event.target);
		if (hit) {
			this._drag_target = [...hit, event.pointerId];
			this.setPointerCapture(event.pointerId);
			event.preventDefault();
		}
	};

	/**
	 * Abandons an in-progress divider drag, discarding its preview. Ignores
	 * other pointers, since these events also bubble up from children (e.g. a
	 * frame's tab drag).
	 */
	private onPointerCancel = async (event: PointerEvent) => {
		if (this._drag_target?.[3] === event.pointerId) {
			this._drag_target = undefined;
			await this.commit(this._intended);
		}
	};

	/**
	 * Chrome may end the capture just before `pointerup`, which this element
	 * then misses, so losing the pointer with no buttons pressed is a release.
	 */
	private onPointerLost = async (event: PointerEvent) => {
		if (event.buttons !== 0) {
			await this.onPointerCancel(event);
		} else if (this._drag_target?.[3] === event.pointerId) {
			await this.onPointerUp(event);
		}
	};

	private onPointerMove = async (event: PointerEvent) => {
		if (this._drag_target) {
			const [col, row] = this.relativeCoordinates(event, false);
			const [{ path, type }, old_col, old_row] = this._drag_target;
			const offset = type === "horizontal" ? old_col - col : old_row - row;
			const panel = redistribute_panel_sizes(this._panel, path, offset);
			await this._presizeQueue.run(panel, () => {
				this._stylesheet.replaceSync(
					create_css_grid_layout(panel, undefined, this._physics),
				);
			});
		}

		if (this._physics.GRID_DIVIDER_CHECK_TARGET && event.target !== this) {
			if (this._cursor_override) {
				this._cursor_override = false;
				this._cursor_stylesheet.replaceSync("");
			}

			return;
		}

		const [col, row, rect] = this.relativeCoordinates(event, false);
		const divider = calculate_intersection(col, row, this._panel, {
			rect,
			size: this._physics.GRID_DIVIDER_SIZE,
		});

		if (divider?.type === "vertical") {
			this._cursor_stylesheet.replaceSync(":host{cursor:row-resize");
			this._cursor_override = true;
		} else if (divider?.type === "horizontal") {
			this._cursor_stylesheet.replaceSync(":host{cursor:col-resize");
			this._cursor_override = true;
		} else if (this._cursor_override) {
			this._cursor_override = false;
			this._cursor_stylesheet.replaceSync("");
		}
	};

	private onPointerUp = async (event: PointerEvent) => {
		const drag_target = this._drag_target;
		if (drag_target) {
			// Cleared before `restore` so the `lostpointercapture` that follows
			// this event does not cancel the drag being committed.
			this._drag_target = undefined;
			this.releasePointerCapture(event.pointerId);
			const [col, row] = this.relativeCoordinates(event, false);
			const [{ path, type }, old_col, old_row] = drag_target;
			const offset = type === "horizontal" ? old_col - col : old_row - row;
			if (offset === 0) {
				// A click without a drag (e.g. half of a `dblclick`) changes
				// nothing, so discard any preview without reporting a change.
				await this.commit(this._intended);
			} else {
				const panel = redistribute_panel_sizes(this._intended, path, offset);
				await this.commit(panel, "user");
			}
		}
	};
}
