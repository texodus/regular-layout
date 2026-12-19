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
 * The overlay behavior type.
 */
export type OverlayMode = "grid" | "absolute";

/**
 * The representation of a CSS grid, in JSON form.
 */
export type Layout = SplitLayout | TabLayout;

/**
 * The orientation (of a `SplitPanel`).
 */
export type Orientation = "horizontal" | "vertical";

/**
 * A logical rectange in percent-coordinates (of a (1, 1) square).
 */
export interface ViewWindow {
	row_start: number;
	row_end: number;
	col_start: number;
	col_end: number;
}

/**
 * A split panel that divides space among multiple child layouts
 * .
 * Child panels are arranged either horizontally (side by side) or vertically
 * (stacked), via the `orientation` property `"horizzontal"` and `"vertical"`
 * (respectively).
 *
 * While the type structure of `SplitLayout` allows nesting levels with the same
 * `orientation`, calling `RegularLayout.restore` with such a `Layout` will be
 * flattened to the equivalent layout with every child guaranteed to have the
 * opposite `orientation` as its parent.
 */
export interface SplitLayout {
	type: "split-layout";
	children: Layout[];
	sizes: number[];
	orientation: Orientation;
}

/**
 * A leaf panel node that contains a single named child element.
 */
export interface TabLayout {
	type: "tab-layout";
	tabs: string[];
	selected?: number;
}

/**
 * Represents a panel location relative to a `Layout` struct.
 */
export type LayoutPathTraversal = number[];

/**
 * Represents a draggable divider between two panels in the layout.
 *
 * Used for hit detection.
 */
export interface LayoutDivider {
	path: LayoutPathTraversal;
	view_window: ViewWindow;
	type: Orientation;
}

/**
 * Represents a panel location result from hit detection.
 */
export interface LayoutPath {
	type: "layout-path";
	slot: string;
	path: LayoutPathTraversal;
	view_window: ViewWindow;
	column: number;
	row: number;
	column_offset: number;
	row_offset: number;
	orientation: Orientation;
	is_edge: boolean;
	layout: Layout;
}

/**
 * The detail payload of the `regular-layout-before-resize` event.
 */
export interface PresizeDetail {
	calculatePresizePaths(): Record<string, LayoutPath>;

	/**
	 * When the transition is a drag preview, the dragged panel's name and the
	 * {@link LayoutPath} of its preview box. The dragged panel is removed from
	 * the layout tree during a drag (so it is absent from
	 * {@link PresizeDetail.calculatePresizePaths}), but `path.view_window` here
	 * is exactly where the overlay renders it, letting consumers presize the
	 * dragged panel like any other. `null` when the pointer is outside every
	 * drop target (the dragged panel is hidden), `undefined` for non-drag
	 * transitions.
	 */
	overlay?: { slot: string; path: LayoutPath } | null;
}

/**
 * The origin of a layout tree change: `"user"` for a gesture made through the
 * element itself (a divider drag or reset, a drag-and-drop, a tab close or
 * select), `"api"` for a programmatic call.
 */
export type LayoutUpdateSource = "user" | "api";

/**
 * The detail payload of the `regular-layout-update` event.
 */
export interface LayoutUpdateDetail {
	/** The layout tree just applied, which `save()` now returns. */
	layout: Layout;

	/**
	 * Where the tree came from, or `null` when nothing changed: a re-apply of
	 * the current tree that discards a preview (a cancelled or target-less
	 * panel drag, a divider click without a drag, a cancelled divider drag).
	 */
	source: LayoutUpdateSource | null;
}

/**
 * A snapshot of a `<regular-layout>`'s bounds, taken by
 * `RegularLayout.measure()`. It never updates: once the host moves or
 * resizes, take a new one.
 */
export interface LayoutMeasurement {
	/** The host's border box when it was measured. */
	box: DOMRect;

	/**
	 * Converts a {@link ViewWindow} to a `DOMRect` in screen pixels against
	 * this snapshot, accounting for padding and optionally the `child`'s
	 * `margin`. Never measures the host, so a caller may interleave DOM writes
	 * without forcing a layout.
	 */
	realCoordinates(window: ViewWindow, child?: HTMLElement): DOMRect;
}

/**
 * An empty `Layout` with no panels.
 */
export const EMPTY_PANEL: Layout = {
	type: "split-layout",
	orientation: "horizontal",
	sizes: [],
	children: [],
};
