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

import type { RegularLayout } from "./regular-layout.ts";
import type { RegularLayoutFrame } from "./regular-layout-frame.ts";
import type {
	Layout,
	LayoutUpdateDetail,
	PresizeDetail,
} from "./core/types.ts";
import type { RegularLayoutTab } from "./regular-layout-tab.ts";

declare global {
	interface Document {
		createElement(
			tagName: "regular-layout",
			options?: ElementCreationOptions,
		): RegularLayout;

		createElement(
			tagName: "regular-layout-frame",
			options?: ElementCreationOptions,
		): RegularLayoutFrame;

		createElement(
			tagName: "regular-layout-tab",
			options?: ElementCreationOptions,
		): RegularLayoutTab;

		querySelector<E extends Element = Element>(selectors: string): E | null;
		querySelector(selectors: "regular-layout"): RegularLayout | null;
		querySelector(selectors: "regular-layout-frame"): RegularLayoutFrame | null;
		querySelector(selectors: "regular-layout-tab"): RegularLayoutTab | null;
	}

	interface CustomElementRegistry {
		get(tagName: "regular-layout"): typeof RegularLayout;
		get(tagName: "regular-layout-frame"): typeof RegularLayoutFrame;
		get(tagName: "regular-layout-tab"): typeof RegularLayoutTab;
	}

	interface HTMLElement {
		addEventListener(
			name: "regular-layout-update",
			cb: (e: RegularLayoutUpdateEvent) => void,
			options?: { signal: AbortSignal },
		): void;

		addEventListener(
			name: "regular-layout-preview",
			cb: (e: RegularLayoutPreviewEvent) => void,
			options?: { signal: AbortSignal },
		): void;

		addEventListener(
			name: "regular-layout-before-resize",
			cb: (e: RegularLayoutPresizeEvent) => void,
			options?: { signal: AbortSignal },
		): void;

		addEventListener(
			name: "regular-layout-select",
			cb: (e: RegularLayoutSelectEvent) => void,
			options?: { signal: AbortSignal },
		): void;

		removeEventListener(
			name: "regular-layout-update",
			cb: (e: RegularLayoutUpdateEvent) => void,
		): void;

		removeEventListener(
			name: "regular-layout-preview",
			cb: (e: RegularLayoutPreviewEvent) => void,
		): void;

		removeEventListener(
			name: "regular-layout-before-resize",
			cb: (e: RegularLayoutPresizeEvent) => void,
		): void;

		removeEventListener(
			name: "regular-layout-select",
			cb: (e: RegularLayoutSelectEvent) => void,
		): void;
	}
}

export type RegularLayoutUpdateEvent = CustomEvent<LayoutUpdateDetail>;
export type RegularLayoutPreviewEvent = CustomEvent<Layout>;
export type RegularLayoutPresizeEvent = CustomEvent<PresizeDetail>;
export type RegularLayoutSelectEvent = CustomEvent<{ name: string }>;
