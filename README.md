<br />
<a href="https://perspective-dev.github.io">
<p align="center">
<picture>
<source media="(prefers-color-scheme: dark)" srcset="./logo.svg">
<img width="260" src="./logo.svg">
</picture>
<br/>
<br/>
<a href="https://github.com/texodus/regular-layout/actions"><img alt="Build Status" src="https://img.shields.io/github/actions/workflow/status/texodus/regular-layout/build.yaml?event=push&style=flat-square"></a>
<a href="https://www.npmjs.com/package/regular-layout"><img alt="NPM Version" src="https://img.shields.io/npm/v/regular-layout.svg?color=brightgreen&style=flat-square"></a>
<a href="https://bundlephobia.com/package/regular-layout"><img alt="Bundlephobia (Minified)" src="https://img.shields.io/bundlephobia/min/regular-layout?style=flat-square"></a>
<!-- <a href="https://www.npmjs.com/package/regular-table"><img alt="Bundlephobia (Minzipped)" src="https://img.shields.io/bundlephobia/minzip/regular-layout?style=flat-square"></a> -->
<br/>
<br/>
</p>



A library for resizable & repositionable panel layouts.

- Zero depedencies, pure TypeScript, tiny.
- Implemented as a [Web Component](https://developer.mozilla.org/en-US/docs/Web/API/Web_components),
  interoperable with any framework.
- Zero DOM mutation at runtime, implemented entirely by generating using
[CSS `grid`](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Grid_layout) rules.
- Supports arbitrary theming via CSS [variables](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Cascading_variables/Using_custom_properties) and [`::part`](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Selectors/::part).
- Supports async-aware container rendering for smooth animations even when rendering ovvurs over an event loop boundary.
- Covered in bees.

## Demo

<a href="https://texodus.github.io/regular-layout/"><img src="./examples/PREVIEW.png" /></a>

## Installation

```bash
npm install regular-layout
```

Importing `regular-layout` registers `<regular-layout>`,
`<regular-layout-frame>` and `<regular-layout-tab>`. Tag names that are already
defined are skipped, so it's safe to import more than once. If another copy of
the library loaded first, that copy's elements are used.

### Manual registration

To control when (or into which `CustomElementRegistry`) the elements are
registered, import from `regular-layout/components` instead. This entry point
exports the same API but has no side effects:

```javascript
import { defineCustomElements } from "regular-layout/components";

defineCustomElements(); // or defineCustomElements(registry)
```

## Quick Start

Import the library and add `<regular-layout>` to your HTML. Children are
matched to layout slots by their `name` attribute.

```html
<script type="module" src="regular-layout/dist/index.js"></script>

<regular-layout>
    <div name="main">Main content</div>
    <div name="sidebar">Sidebar content</div>
</regular-layout>
```

For draggable, tabbed panels, use `<regular-layout-frame>`:

```html
<regular-layout>
    <regular-layout-frame name="main">
        Main content
    </regular-layout-frame>
    <regular-layout-frame name="sidebar">
        Sidebar content
    </regular-layout-frame>
</regular-layout>
```

Panels must be added and remove programmatically (e.g they are not 
auto-registered):

```javascript
const layout = document.querySelector("regular-layout");

// This adds the panel definition to the layout (and makes it visible via CSS),
// but does not mutat the DOM.
layout.insertPanel("main");
layout.insertPanel("sidebar");

// This removes the panel from the layout (and hides it via CSS) but does not
// mutate the DOM.
layout.removePanel("sidebar");
```

## Save/Restore

Layout state serializes to a JSON tree of splits and tabs, which can be
persisted and restored:

```javascript
const state = layout.save();
localStorage.setItem("layout", JSON.stringify(state));

// Later...
layout.restore(JSON.parse(localStorage.getItem("layout")));
```

`restore()` dispatches a cancelable `regular-layout-before-resize` event before
applying the new state. Call `preventDefault()` to suspend the update, then
`layout.resumeResize()` when ready:

```javascript
layout.addEventListener("regular-layout-before-resize", (event) => {
    event.preventDefault();
    // ... prepare for resize ...
    layout.resumeResize();
});
```

The `restore()` API can also be used as an alternative to 
`insertPanel`/`removePanel` for initializing a `<regular-layout>`.

## Theming

Themes are plain CSS files that style the layout and its `::part()` selectors,
scoped by a class on `<regular-layout>`. Apply a theme by adding its stylesheet
and setting the class:

```html
<link rel="stylesheet" href="regular-layout/themes/chicago.css">

<regular-layout class="chicago">
    ...
</regular-layout>
```

`<regular-layout-frame>` exposes these CSS parts:

| Part | Description |
|------|-------------|
| `titlebar` | Tab bar container |
| `tab` | Individual tab |
| `active-tab` | Currently selected tab |
| `close` | Close button |
| `active-close` | Close button on the active tab |
| `container` | Content area |

```css
regular-layout.mytheme regular-layout-frame::part(titlebar) {
    background: #333;
}

regular-layout.mytheme regular-layout-frame::part(active-tab) {
    background: #fff;
    color: #000;
}
```

See [the example `themes/`](./themes) directory for examples of how to write a
complete theme for `<regular-layout>` and `regular-layout-frame>`.

## Events

| Event | Detail | Cancelable | Description |
|-------|--------|------------|-------------|
| `regular-layout-before-resize` | `{ calculatePresizePaths(), overlay }` | Yes | Fired before panel geometry changes, including drag previews and `maximize()`/`minimize()`. Cancel to suspend the change until `resumeResize()`. |
| `regular-layout-update` | `{ layout, source }` | No | Fired when a layout tree is applied. `layout` is the applied tree, equal to `save()`. |
| `regular-layout-preview` | `Layout` | No | Fired on each pointer move of a panel drag, with the tree the drop would produce. Transient: nothing is applied until the drag ends. |
| `regular-layout-select` | `{ name }` | No | Fired whenever a tab is selected, including the already-selected one. |

`regular-layout-update` may fire later than the tree was requested (behind a
suspended `regular-layout-before-resize`). Updates queued meanwhile each fire
once, in order, when they land; updates superseded by `restoreSync()` before
they land never fire. `source` says where the tree came from:

- `"user"`: a gesture through the element - a drop, the end of a divider drag,
  a divider double-click, or a `<regular-layout-tab>` click or close.
- `"api"`: a method call - `restore()`, `restoreSync()`, `insertPanel()`,
  `removePanel()`, `select()` or `clear()`. `removePanel()` and `select()`
  accept `{ source: "user" }` when called on behalf of a user gesture.
- `null`: nothing changed. The current tree is re-applied to discard a preview,
  after a cancelled or target-less panel drag, a cancelled divider drag, or a
  click on a divider without a drag.

Divider drag previews and `maximize()`/`minimize()` change only what is
displayed, so they fire no `regular-layout-update`.

```javascript
layout.addEventListener("regular-layout-update", (event) => {
    if (event.detail.source === "user") {
        localStorage.setItem("layout", JSON.stringify(event.detail.layout));
    }
});
```
