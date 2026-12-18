---
title: GAMS View Development Guide
status: reference
---

# GAMS View Development Guide

Imported from `gams3/docs/reference/gams-view-development-guide.md`.
Filesystem paths have been adapted to the independent-repository workspace;
absolute browser import paths remain unchanged. This Host-owned guide is the
canonical workspace reference for Core View UI vocabulary. Verify service signatures and widget
APIs against current owning repositories before implementing; this guide is
not a guarantee that every legacy example conforms to these rules.

This is a protected GAMS styleguide. Do not edit, append, rename, or loosen this guide unless the user explicitly approves that styleguide change in the current task. If a Core View needs an undocumented UI pattern, propose the exact guide addition first and implement code only after approval.

This guide defines the supported UI vocabulary for **Core Views**: views provided and supported by the official GAMS development team.

Core Views use themeable semantic elements, classes, and attributes so they can be styled consistently by GAMS themes and behave as one coherent UI surface.

These are **GAMS View semantics**, a project-specific UI contract that may intentionally differ from generic browser HTML/ARIA conventions. The documented GAMS contract is authoritative for Views. For example, `col[aria-selected]` is a GAMS column-state hook, and a selectable `th[role="button"]` remains a GAMS column selector. These choices do not imply browser ARIA conformance or change CSS painting behavior. Views must still implement the documented keyboard and focus behavior explicitly.

Core Views should be built only from the elements, slots, classes, and attributes documented here. Core View HTML should not contain custom CSS, inline styling, or undocumented elements/patterns. Existing code that does so is legacy/deprecated and a target for rework.

## View layout

### Root

- view root - should stretch to the full Area.
- view custom element root should use `display: contents` so the semantic view children participate directly in the Area layout.

### Main element

Each view should contain exactly one main element.

- `article` - main view render element.
- `svg` / `canvas` - main view render element when the view renders into an SVG or canvas viewport. SVG viewports may use native SVG drawing elements and presentation attributes for domain artwork and editor overlays; surrounding controls remain Host-themed, without View-local CSS.
- `table` - main view render element when the view is primarily tabular.
- `form` - main view render element when the view is primarily an editor, inspector, wizard, or other form-driven workflow.

- `form>svg+table` / `form>canvas+table` - stacks the table above a viewport-sized SVG or canvas.

### Optional elements

Optional elements should appear at most once per view.

- `aside` - optional side panel next to the main view render element.
- `footer` - optional bottom area for status, actions, pagination, or secondary controls.

### Header actions

- `header` - should not be used inside view HTML.
- `[slot="header-controls"]` - header tools/actions area for the view.
- `widget-breadcrumbs[data-element="breadcrumbs"]` - optional path navigation for hierarchical editors; when present, it should be the first header control.
- Header controls should use grouped button clusters in this order when present: `file-actions`, tool/domain actions, `edit-actions`, `view-actions`, `config-actions`.
- `[role="buttongroup"][data-element="file-actions"]` - new/open/save/save-as/reload source actions.
- `[role="buttongroup"][data-element="tool-actions"]` - primary view-specific tools/actions.
- `[role="buttongroup"][data-element="edit-actions"]` - copy/cut/undo/redo and similar edit history actions.
- `[role="buttongroup"][data-element="view-actions"]` - viewport/display actions such as grid, zoom, fit, auto-arrange.
- `[role="buttongroup"][data-element="config-actions"]` - properties/settings actions.

### Popup flows

- popup opening/closing should go through `runtime.call('ui.popup', ...)` instead of directly reaching into `popup-manager` from a view.
- prefer dedicated popup views or existing reusable chooser/editor views over inline popup HTML assembled inside another view.
- when add/edit flows are mostly the same, prefer one popup view with a mode prop over near-duplicate popup views.
- reuse existing chooser/editor views such as `view-files`, `view-sql`, and `view-code` when they already fit the job.

### Tooltip flows

- tooltip, context menu, and autocomplete opening/closing should go through `runtime.call('ui.tooltip', ...)` instead of creating floating DOM directly in a view.
- use `runtime.call('ui.tooltip.tip', ...)` for hover/read-only tips. SVG/canvas views should pass screen-space AABB `track` regions so visibility is geometry-based instead of DOM-only.
- use `runtime.call('ui.tooltip.contextMenu', ...)` for context menus tied to a clicked point or record.
- use `runtime.call('ui.tooltip.autocomplete', ...)` for searchable/selectable completion menus next to pointer, caret, or input positions.
- views should pass action/item data to `ui.tooltip` and then apply the resolved selection result; do not put context menu rendering, filtering, or keyboard navigation inside individual views.

### Toast flows

- toast notifications should go through `runtime.call('ui.toast.<method>', ...)` instead of views creating toast DOM directly.
- use `runtime.call('ui.toast.progressStart', ...)` for ongoing work. The returned progress id is opaque and should be used with `progressUpdate`, `progressSuccess`, `progressError`, or `progressClose`.
- progress values are ratios from `0` through `1`. A `null` progress value represents indeterminate progress.
- completing or failing progress should transition the existing notification through `progressSuccess` or `progressError`; do not replace it with an unrelated toast.
- closing progress through `progressClose` dismisses only the notification and does not cancel the underlying operation.
- views should not create `view-toast` elements directly.

## Intent

- `.accent` - primary/default emphasis for main actions and highlighted UI state.
- `.success` - successful/completed/confirmed-good state.
- `.warning` - caution, non-fatal problem, or risky action.
- `.danger` - error, destructive action, or invalid state.
- `.info` - informational or progress state.

## Button groups

- `[role="buttongroup"]` - grouped related buttons and single-line selects, especially compact toolbars and one-off action groups. Direct-child controls share the row height; standalone controls are unchanged.
- `[role="buttongroup"] > button` - button inside a grouped toolbar.
- `[role="buttongroup"] > select:not([multiple]):not([size])` and `[role="buttongroup"] > select:not([multiple])[size="1"]` - single-line select inside a grouped toolbar, before, between, or after buttons or other selects. Give each select an accessible name. Multi-select and listbox-style selects are not supported inside button groups.
- Adjacent buttons retain joined borders; selects retain their own borders and dropdown arrows.

## Tooltip / context menu / autocomplete surfaces

Core Views must request floating tooltip-family UI through the `ui.tooltip` UI Service. The service owns rendering, positioning, filtering, focus trapping, keyboard navigation, and close behavior.

- `view-tooltip` - service-created floating tooltip-family surface. Views should not create this element directly.
- `view-tooltip[data-tooltip-type="tip"]` - read-only tip surface.
- `view-tooltip[data-tooltip-type="context-menu"]` - context menu surface opened from pointer/context-menu interactions.
- `view-tooltip[data-tooltip-type="autocomplete"]` - searchable/selectable completion surface.
- `output[data-element="tooltip-tip"]` - read-only tip content container.
- `input[type="search"][data-element="tooltip-search"]` - service-owned search field for context menu/autocomplete filtering.
- `menu[role="menu"][data-element="tooltip-menu"]` - service-owned selectable menu surface.
- `menu[role="menu"] > li` - context menu/autocomplete item wrapper.
- `menu[role="menu"] menu[role="group"]` - grouped list of related actions/items.
- `menu[role="menu"] label` - non-interactive group heading inside a context menu/autocomplete menu.
- `button[role="menuitem"]` - actionable/selectable entry.
- `button[role="menuitem"]:disabled` - unavailable action/item.

Use context menus for local actions tied to the clicked point/record. Use autocomplete for searchable, selectable completion flows. Use tips for read-only hover details. Prefer header controls or popup flows for global, multi-step, or form-heavy actions.

## Form

- `form` - base element for grouped inputs and actions; default layout is column.
- `fieldset` - grouped subsection inside a form.
- `legend` - title/label for a `fieldset`.
- `label` - form field label.
- `form > footer` - actions area inside forms.
- `input[type="text"]` - standard single-line text input.
- `input[type="number"]` - numeric input.
- `input[type="range"]` - slider.
- `input[type="url"]` - URL input.
- `input[type="search"]` - search input.
- `input[type="email"]` - email input.
- `input[type="password"]` - password input.
- `input[type="checkbox"]` - boolean/toggle form input.
- `input[type="radio"]` - mutually exclusive choice within a named group; use when exactly one option should remain selected.
- `input[type="file"]` - native file picker for upload/import actions; may be created hidden and triggered by a documented button.
- `button` - interactive action control.
- `select` - select/dropdown input.
- `option` - option item inside `select`.
- `optgroup` - grouped options inside `select`.
- `textarea` - multiline text input.
- Text-like inputs (`text`, `number`, `url`, `search`, `email`, `password`, and `textarea`) should disable browser text assistance with `autocomplete="off"`, `autocorrect="off"`, `autocapitalize="off"`, and `spellcheck="false"` when the field captures app/domain identifiers, paths, code-like values, or other exact user input.
- Do not add text-assistance attributes to non-text inputs such as `checkbox`, `file`, or `hidden`.
- `output` - result or status text for form/view operations.

## Text output

- `article.prose` - rendered prose/document text where normal reading flow matters; use for paragraphs, headings, lists, links, and other document-shaped content rather than app controls or structured editor UI.
- `pre` - preformatted read-only text output for logs, console transcripts, and whitespace-sensitive textual results.

## Progress

- `progress` - native progress indicator.
- `progress[max="1"][value]` - determinate progress, where `value` is a ratio from `0` through `1`.
- `progress[max="1"]:not([value])` - indeterminate progress.
- progress indicators should have an accessible name describing the operation.
- progress toasts are created and owned by the `ui.toast` UI Service; Core Views should update them through the toast lifecycle API rather than accessing their DOM.

## File transfer helpers

- `a[download]` - temporary browser download trigger for exporting/downloading files; create programmatically and remove after activation.

## Icons

- `i` without `.game-icons` - icon element using Material Symbols Rounded; its text is a Material Symbol name.
- `i.game-icons` - icon element using the Host-provided Game Icons font; its text is an exact ligature from the [Game Icons catalogue](#/game-icons).
- `button > i` - icon content inside button controls, using either font.
- Game Icons names are case-sensitive and retain hyphens and contributor prefixes exactly as listed in the catalogue. Do not substitute spaces, underscores, or guessed names.
- Decorative icons use `aria-hidden="true"`. Icon-only controls must have an accessible name on the control, such as `aria-label`; the icon's ligature text is not an accessible control label.

```html
<button type="button" aria-label="Inspect crystal ball">
    <i class="game-icons" aria-hidden="true">crystal-ball</i>
</button>
```

Use the Host's shared font/CSS; do not add View-local font declarations or icon
styling. Existing widget properties that accept Material Symbol names (such as
breadcrumb item `icon`) retain that contract; this markup does not extend those
APIs to select another font.

## Tables

- `table` - base element for tabular data in UI.
- `table[data-layout="separate"]` - separated-cell table layout for board-like or card-grid views where cells contain block content rather than compact row values.
- `table.compact-actions` - compact theme sizing for icon-only action buttons in immediate `th`/`td` cells under `thead`, `tbody`, or `tfoot`. Supports buttons directly in a cell or inside its direct `[role="buttongroup"]`; compact groups lose their outer padding. Nested tables do not inherit the opt-in.
- `td.compact-actions` / `th.compact-actions` - apply the same compact action sizing to just that cell, without marking the whole table. Use either scope as an explicit exception for dense actions; text buttons and other controls retain their normal sizing.
- `caption` - optional table title/label when the table needs an intrinsic semantic heading.
- `thead` - optional table header section.
- `tbody` - required table body section.
- `tfoot` - optional table footer section.
- `tr` - table row.
- `th` - table header cell.
- `th[aria-sort="ascending"]` / `th[aria-sort="descending"]` - currently sorted column. Set `aria-sort` only on the active header in each table and remove it from the previous header. First activation sorts ascending, repeated activation reverses direction, and activating another header starts ascending on that column. Preserve header focus after rerendering. Sort the full dataset before pagination and clear stale row selection/edit state.
- Shared Host `base.css` owns sortable-header focus/interaction styling and the Material Symbols Rounded `::after` indicator (`arrow_upward` / `arrow_downward`) selected by `aria-sort`; Views must not add local indicator markup or CSS.
- `th[role="button"][aria-expanded][tabindex="0"]` - collapsible table-group heading. It must activate with click, Enter, or Space and expose its expanded state through `aria-expanded`.
- `td` - table data cell.

### Toggle headers

- `th[role="button"][aria-pressed][tabindex]` - header control for choosing an active item, such as a pattern table. Put the label directly in the `th`, not in a nested button. Use `thead` and an appropriate `scope`/`colspan` for the table.
- `aria-pressed="true"` marks the active item; `false` marks other items. Themes and Host base styling distinguish these states: pressed headers have neutral, depressed button relief, not a selection tint. The98 uses its existing sunken-button border and label offset; selected headers retain selection highlighting.
- Click, Enter or Space activates the header. For a group of related headers, use roving focus and Left/Right/Home/End navigation without wrapping, skipping disabled headers. Preserve focus when updating content.
- `th[role="button"][aria-disabled="true"]` is unavailable and must not activate.

### Selectable columns

- `colgroup` / `col` - column definitions, before the table's row groups. Use one `col` per logical column; a static row-number column may be included without selection state.
- `col[aria-selected="false"]` / `col[aria-selected="true"]` - GAMS column-selection state. At most one column is selected per table. The attribute is a GAMS styling/state hook on `col`, not a browser accessibility claim.
- `th[scope="col"][role="button"][tabindex]` with `aria-selected` or `aria-pressed` - focusable column selector. Give it an accessible name describing the action and column. Mirror the corresponding `col` selection state using `aria-selected` for a highlighted header or `aria-pressed` for a sunken-button header. The `col` itself always uses `aria-selected`; choose one state attribute per header.
- `th[role="button"][aria-disabled="true"]` - unavailable selector; do not activate it or include it in keyboard navigation.

Click, Enter or Space selects the column. Left/Right select the previous/next enabled column without wrapping; Home/End select the first/last enabled column. Use roving focus: the selected enabled header has `tabindex="0"`, the others `-1`. Preserve header focus when updating selection or related View content. Selecting a column must not reorder data or imply sorting; do not use `aria-sort` for selection.

Themes paint `col[aria-selected="true"]` with a readable soft selection background and style selected headers consistently. Column text does not inherit `color` from `col`. Row groups, rows and cells paint above column backgrounds, so this pattern requires transparent body cells; do not blanket-remove backgrounds from other table layouts. A selected/playback row intentionally paints over the column highlight at their intersection. Column state is independent of row selection and playback position.

### Selectable cell grids

Use a cell grid for icon inventories and equipment/record boards instead of
nesting a button in every selectable cell. Row selection remains a separate
pattern; cell selection highlights only the cell, not its row.

- `table[role="grid"][aria-label]` (or `[aria-labelledby]`) - accessible name for
  a keyboard-navigable, single-selection grid. Keep native `tbody` and `tr`
  structure. When column headers are present, use `thead` and `th`.
  `data-layout="separate"` may be combined with this role.
- `td[role="gridcell"][aria-selected="false"]` - selectable record cell.
- `td[role="gridcell"][aria-selected="true"]` - selected record cell; at most
  one per grid. Selection is independent of keyboard focus.
- `td[role="gridcell"][aria-disabled="true"]` - unavailable entry; do not
  activate it and skip it during keyboard navigation. Keep its accessible name.
- `[tabindex="0"]` / `[tabindex="-1"]` - roving focus: one enabled selectable
  cell is a Tab stop; other selectable cells, including disabled ones, are not.
  An empty/all-disabled grid itself uses `tabindex="0"` so its label is reachable.
- `td[role="gridcell"]` without `aria-selected` - static content (for example a
  central preview), not an interactive record or keyboard destination.

Every selectable cell needs `aria-label` or `aria-labelledby`, including an
empty/remove choice. Put the icon/preview directly inside the cell. Do not nest
buttons, inputs, links, editable content or other focusable descendants. Keep
name tips on the cell and route them through `ui.tooltip.tip`; do not replace
accessible names with hover-only text.

Import `bindSelectableGrid` from `/util/selectable-grid.js`. The Host helper owns
roving Tab stops, disabled guards and click/keyboard dispatch. Views own selected
state and the activation callback; use `refresh()` after replacing cells and
`destroy()` when unmounting/rebuilding a grid. See the Host's
[selectable-grid documentation](#/selectable-grids) for API details.

Keyboard rules: arrows move focus among enabled records without changing the
selection or wrapping at edges; Up/Down use the nearest available interactive
column in the next row, skipping static/disabled entries. Home/End move to the
first/last enabled record in the row; Ctrl/Meta+Home/End use the whole grid.
Enter/Space activates the focused cell, like clicking it. Tab/Shift+Tab leave the
grid normally. Preserve focus when activation rerenders cells. Focus outlines,
hover, disabled and selected appearance belong to shared CSS/themes, never
View-specific CSS or `data-*` styling hooks.

## Drag and drop

Drag state is element-independent: the same attributes apply to table rows,
cells, grid items, cards and other documented elements. Preserve each container's
valid structure; a table-row placeholder contains cells, while a grid placeholder
uses the grid's item structure.

- `[draggable="true"]` - an item enabled for native drag and drop.
- `[aria-grabbed="true"]` - the source item during an active drag. Restore its previous attribute value when the drag ends or is cancelled; this state is separate from selection.
- `[data-drag-ghost="true"]` - a temporary insertion placeholder or drag preview. This is an explicit generic styling hook, not a View-specific `data-*` selector. Give decorative placeholders `aria-hidden="true"` and no focusable descendants.

Shared Host CSS owns the grab cursor, grabbed-source opacity and dashed ghost
outline. Themes may refine these generic selectors without restricting them to
`tr`, `td` or another tag. Views must not add local drag CSS or inline placeholder
sizing. Placeholder content can describe before/after/inside placement without
adding another styling attribute.

Keep the displayed drop target stable while hovering its placeholder. Validate
before committing, reject invalid targets, and commit a completed drop as one
undo operation. Cancel transient drag state on Escape, drag end, document/list
replacement, disconnect and drops outside the accepted target. Provide keyboard
or button alternatives for both reordering and parenting, and preserve focus and
selection after committing. Native drag attributes alone do not implement these
behaviors or keyboard access.

## Cards / app windows

GAMS themes may treat `blockquote` as an app-level card/window primitive rather than general prose quotation.

- `blockquote` - card/window block for compact record previews and dashboard items.
- `blockquote > header:first-child` - card/window title bar.
- `blockquote > p` - card/window body text.
- `blockquote > footer` - card/window metadata or secondary status area.
- `blockquote[data-draggable="true"]` - draggable card/window.
- `blockquote[aria-grabbed="true"]` - card/window currently being dragged.
- `blockquote[data-drag-ghost="true"]` - pointer-drag preview clone.

## Data attributes

- `data-*` attributes are allowed for view/widget configuration, behavior flags, and internal DOM hooks.
- `data-*` attributes should not be used as the styling contract for UI.
- `data-element` - stable internal hook for structural subparts in views/widgets.
- `data-action` - stable internal hook for interactive controls/actions.
- `data-field` - stable internal hook for form fields and bindings.
- `data-source` - initial source name to load when mounted. When omitted for a registry-created view, `ui.views.<tag>.defaultSource` from `gams.json` may provide the initial `data-source`.

## Tabs

Current tab vocabulary follows the legacy/browser theme selectors and should be refined after more browser usage.

- `[role="tablist"]` - tab button container; horizontally scrolls when tabs do not fit the parent width.
- `button[role="tab"]` - tab selector control; text should be concise and may ellipsize.
- `button[role="tab"][aria-selected="true"]` - active tab selector.
- `[role="tabpanel"]` - tab panel content region.
- `[role="tabpanel"][hidden]` - inactive tab panel content.

## Custom / ARIA attributes

- `[aria-selected="true"]` - selected items, rows, tabs, and similar selectable UI records.
- `[role="tabpanel"]` - tab panel content region.
- `[role="tabpanel"][hidden]` - inactive tab panel content.

## Custom elements

Core Views should share reusable custom UI elements instead of hard-coding duplicate host/editor behavior inside each view. Reusable custom UI elements live in `gams/cmd/app/src/widgets/`, one widget per file, and view code must import/request them by absolute browser path such as `/widgets/code-editor.js`.

- `code-editor` - text area for code editing with highlight.
- `view-pagination` - generic pagination widget for paged views.
- `widget-animation-preview` - control-free pixel animation preview surface that renders a normalized frame clip and exposes externally controlled playback state.
- `widget-breadcrumbs` - reusable path navigation for hierarchical editors.
- `widget-timeline` - reusable timeline widget for layers, frames, cels, and later tags.

### Custom input widgets

Reusable custom input elements live in `gams/cmd/app/src/widgets/inputs/` and are imported through absolute browser paths under `/widgets/inputs/`. Their custom-element names must start with `widget-input-`; the remaining tag name maps to the module filename in that directory. Custom input widgets must expose a `value` property containing the authored value. Views that host configurable custom inputs must select the widget by the authored property name and replace the value editor when that name changes.

When the available input widgets are documented here, each widget entry should contain only its custom-element name followed by a short description. Detailed usage belongs outside this guide.

## Reusable UI utilities

Reusable non-custom-element UI helpers may live in `gams/cmd/app/src/util/` when they create short-lived browser UI behavior rather than a mounted component. Floating tooltip-family UI is not a utility concern; Core Views must use the `ui.tooltip` UI Service for tips, context menus, and autocomplete menus.

## Breadcrumb widget

Import `/widgets/breadcrumbs.js`, create `widget-breadcrumbs`, and set its required `items` property before connecting it to the document. The widget owns its navigation landmark semantics and rendered child markup; views should interact with its property and event API rather than its internal elements.

- `items` - non-empty array of `{ id, label, icon? }` records. Each `id` must be a unique non-empty string, each `label` must be a non-empty string, and optional `icon` values must be non-empty Material Symbol names.
- Setting `items` replaces and rerenders the complete path. The final item is the current page and is not interactive; preceding items are navigation controls.
- `navigate` - bubbling event emitted when a preceding item is activated. `event.detail` is `{ id, index }`, identifying the selected item.

## Timeline widget

- `widget-timeline` - root custom element.
- `article[data-element="timeline"]` - timeline body.
- `table[data-element="timeline-table"]` - layer/frame/cel grid.
- `thead[data-element="frame-header"]` - timeline controls and frame number header.
- `tr[data-element="timeline-topbar"]` - playback controls and tag space.
- `tr[data-element="timeline-index-row"]` - global layer actions and frame indexes.
- `[role="buttongroup"][data-element="playback-actions"]` - start/back/play-pause/forward/end controls.
- `[role="buttongroup"][data-element="timeline-add-actions"]` - add layer / add frame controls in the layer header cell.
- `output[data-element="timeline-tags"]` - placeholder/space for frame tags.
- `tbody[data-element="layer-rows"]` - layer and cel rows.
- `tr[aria-selected="true"]` - active layer row.
- `button[aria-pressed]` - active/toggle button state, including visibility and active cel buttons.
- `button[data-action="start"]` - first frame.
- `button[data-action="back"]` - previous frame.
- `button[data-action="play-pause"]` - play/pause timeline preview.
- `button[data-action="forward"]` - next frame.
- `button[data-action="end"]` - last frame.
- `button[data-action="toggle-all-visible"]` - show/hide all layers.
- `button[data-action="add-layer"]` - add a new layer.
- `button[data-action="add-frame"]` - add a new frame.
- `button[data-action="toggle-layer-visible"]` - show/hide one layer or group.
- `button[data-action="select-cel"]` - cel selector.
