# Changelog

All notable changes to the Prompt Pocket extension will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.2.5] - 2026-12-07

### Fixed
- **Delete buttons in the editor panel now work.** Panel deletes (prompt row trash, group trash, right-click Delete, and both modals' Delete buttons) called the browser `confirm()`, which VS Code/Cursor webviews block, so it returned `false` and every delete was silently swallowed. Confirmation now runs through the same native modal the sidebar tree uses and still honors `promptPocket.confirmDelete`.
- **"New Group" is visible in the sidebar toolbar.** The command used a nonexistent `$(add-folder)` icon; it now uses `$(new-folder)`, and "New Subgroup" gets an icon instead of rendering as raw text.
- **Copy Prompt is in the sidebar right-click menu** as documented.
- **Item-level commands no longer error from the Command Palette.** They are hidden there (they need a tree row) and guard against a missing argument.
- **The sidebar tree stays in sync with the panel.** Any change made in the panel (create, edit, delete, pin, move, import) now refreshes the tree immediately.
- **Duplicated groups no longer copy pinned state** onto their prompts.
- **Create Subgroup in the panel asks for a name and color** instead of creating a group literally named "New Subgroup".

### Added
- **Sidebar tree:** inline Delete for groups and prompts, Pin/Unpin (pinned prompts float to the top and show a pin icon), Edit Group (name and color), New Prompt in the view toolbar, group colors and prompt counts, and drag-and-drop to move/reorder prompts and groups.
- **Panel:** Run and Pin/Unpin in the prompt right-click menu, and a Duplicate button on prompt rows.

## [0.2.4] - 2026-08-08

### Fixed
- **Groups can now be deleted directly from the editor panel's navigation pane.** Each group/subgroup row previously only exposed "Create Subgroup" and "Edit" on hover, with no way to delete a group short of opening Edit and finding the "Delete Group" button buried in the modal. A trash icon now sits alongside the other hover actions, matching the sidebar tree's inline delete behavior.
- **`promptPocket.confirmDelete` is now honored everywhere in the editor panel.** The setting ("Show confirmation dialog before deleting prompts or groups") was already respected by the sidebar tree, but the panel's own delete paths — the group modal's "Delete Group" button, a prompt row's inline delete button, and the prompt right-click context menu's Delete action — deleted immediately with no confirmation regardless of the setting. All panel delete paths (including the new group trash button) now share one confirmation helper and consistently prompt when the setting is enabled.
- **Duplicating a subgroup no longer relocates it to the top level.** `Duplicate Group` (sidebar context menu) always added the copy as a new root-level group, even for a deeply nested subgroup, silently changing its place in the hierarchy. The duplicate is now added as a sibling under the original's parent group.

### Added
- **Duplicate Group in the editor panel.** A "Duplicate" button was added next to Edit/Delete on each group row, bringing the panel to parity with the sidebar tree's existing "Duplicate Group" context menu action (including the sibling-placement fix above).

## [0.2.3] - 2026-07-06

### Added
- **Run (▶) button on prompt rows in the main panel.** Previously Run was only available from the sidebar tree (inline icon + context menu); it's now next to the Copy button on every prompt row in the editor panel too, dispatching through the same `promptPocket.runAction` setting and showing the same outcome toast.

## [0.2.2] - 2026-07-06

### Fixed
- **Select All (Cmd/Ctrl+A) now works inside the panel.** macOS Cursor/VS Code suppresses the browser's native select-all for webview content; the search box, group name field, and prompt title/content fields now handle it explicitly.
- **Cmd/Ctrl+N now always opens a new prompt modal, even if a modal is already open.** Previously the shortcut was silently ignored whenever the prompt or group modal was already showing. It now closes whatever's open first — routed through the same save/discard/cancel prompt used by that modal's Close button — so an in-progress edit is never silently lost.
- **Cmd/Ctrl+N no longer also opens a new editor tab.** Cursor/VS Code forwards unhandled webview keystrokes to the workbench so global shortcuts keep working, which meant our own Cmd/Ctrl+N handling and the built-in "New File" command both fired. A scoped keybinding now claims the shortcut while the Prompt Pocket panel is focused so only the new-prompt modal opens.

## [0.2.1] - 2026-06-30

### Added
- **Run (▶) button for sidebar prompts.** Each prompt row now has an inline Run action, also available from the context menu, that dispatches the prompt through the new `promptPocket.runAction` setting.
- **Configurable run destinations.** `promptPocket.runAction` supports `copilotChat` (default, opens AI chat in Agent mode with clipboard fallback), `insertAtCursor`, `terminal`, and `clipboard`.

### Changed
- **Sidebar tree click now opens a prompt for editing instead of copying it.** Copy remains one click away through the inline copy icon, context menu, Command Palette copy flows, search, and the editor panel's Enter-to-copy behavior.
- **Prompt-content editing now live-autosaves in a normal markdown tab.** The editor opens in the active column, reuses the existing tab for repeat clicks, syncs changes back to Prompt Pocket as you type, and no longer shows the old save-on-close prompt.
- Consolidated sidebar, Command Palette, and search copy paths behind the shared `copyPromptContentWithFeedback` helper in `src/runActions.ts`, preserving the existing clipboard normalization and notification behavior.

## [0.2.0] - 2026-06-08

### Added
- **Copy confirmation feedback.** Copying a prompt from the panel now gives an immediate in-row cue: the Copy button briefly morphs to a checkmark + "Copied", and the row gently flashes before fading back. The feedback fires for all copy paths (the row's Copy button, the right-click context menu, and pressing Enter on a selected row) and self-expires after ~1.3s. Rapid repeat-copies of the same row reset cleanly without leaving a stuck "Copied" label.
- **Full breadcrumb path on prompts.** Prompt rows now show the complete group ancestry (e.g. `Prompts › Feature Alpha`) instead of just the direct parent group, rendered as a compact chip with a group-colored dot, muted ancestors, and an emphasized leaf. Deep paths collapse the middle (`root › … › leaf`) and the full path is always available via hover tooltip, so the row layout never overflows.

### Changed
- The webview `copied` message now carries the originating `promptId` so feedback can target the exact row that was copied.
- The in-row copy feedback shows regardless of the `promptPocket.showCopyNotification` setting; that setting continues to gate only the toast notification.
- Copy feedback respects `prefers-reduced-motion` (the button still swaps its label, but the scale pop and row flash are suppressed).

## [0.1.9] - 2026-04-21

### Added
- **Pinned prompts.** Any prompt can now be pinned so it always stays at the top of the panel — independent of search filtering and group navigation. Pinned items appear in a quiet `PINNED · n` section above the regular list, separated by a thin divider, and continue to show their originating group badge so it's clear where each one actually lives.
- **Inline pin toggle.** A new pin button sits in each row's action cluster alongside Edit and Delete. The icon is outlined when unpinned (hover-revealed like the other actions) and filled when pinned (always visible so unpinning is one click away). A small dimmed pin glyph also appears next to the title of pinned rows so they remain identifiable if they ever scroll.
- New `togglePinned` storage method and webview message handler that flip the boolean on the prompt itself (`PromptItem.pinned`); existing data is forward-compatible because the field is optional and treated as `false` when absent.

## [0.1.8] - 2026-04-21

### Fixed
- **Folder drag-and-drop now works.** Dragging a folder from the Cursor / VS Code Explorer (with `Shift` held) into a prompt modal now resolves correctly to an `@folder/path` reference. Previously the drop event was silently dropped because the URI sat in Cursor-specific keys (`resourceurls`, `codefiles`, plain `text/plain` absolute paths) that the drop handler did not parse.
- **Multi-file drops insert one reference per line** instead of joining all paths on a single line with spaces. Single-file drops still get a trailing space so typing flow is preserved.
- Drop handler now also dispatches an `input` event after inserting references so dirty-tracking and the mention menu pick up the change.
- Workspace-root URI drops no longer silently disappear; they now resolve to the workspace folder name.

### Added
- New **"Prompt Pocket" Output channel** (View → Output → "Prompt Pocket") that surfaces drag-and-drop diagnostics. Stays silent during normal use; only auto-reveals when a drop reaches the modal but no URIs can be extracted, or when a drag arrives with unrecognized MIME types — making it easy to capture the data needed to file a bug if Cursor changes its drag format again.

### Changed
- Drop detection now accepts every known Cursor / VS Code drag MIME type: `text/uri-list`, `Files`, `application/vnd.code.uri-list`, every `application/vnd.code.tree.*` view, plus the lowercase `codeeditors`, `codefiles`, and `resourceurls` payloads used internally for tabs and files / folders.
- JSON payload extractor now accepts both URIs and absolute filesystem paths (POSIX or Windows), converting bare paths to `file://` URIs before resolution.

## [0.1.7] - 2026-04-21

### Fixed
- Activity Bar icon now displays the Prompt Pocket hexagon logo instead of an empty white placeholder; replaced the unsupported PNG reference with a properly themed `currentColor` SVG that adapts to dark and light themes automatically.

### Changed
- Upgraded the editor tab icon (shown when the Prompt Pocket panel is open) from a low-resolution PNG to per-theme SVG variants (`resources/icon-light.svg`, `resources/icon-dark.svg`) for crisp rendering at any DPI, with brand colors tuned for legibility on both light and dark tab backgrounds.

## [0.1.6] - 2026-04-21

### Added
- Drag-and-drop files or folders anywhere in the prompt modal to insert them as `@reference` paths, with a full-modal drop overlay highlighting the active drop target.
- Unsaved-changes confirm dialog (Save / Discard / Cancel) when closing prompt or group modals with pending edits.
- Inline hint under the prompt content label explaining the `Shift`-drag requirement for VS Code Explorer drops.

### Changed
- Default prompt and group modal size is now `80vw` x `80vh` (still resizable within sensible min/max bounds).
- Drop handling now parses `text/uri-list` per spec (`\r?\n` line splitting, comment filtering) and falls back to `dataTransfer.files` for OS-level drops.
- Rewrote `README.md` for marketplace readers: added Getting Started, Using Prompt Pocket, File References, Keyboard Shortcuts, Settings, Import / Export, and Privacy sections; removed source-install and developer build instructions.

### Fixed
- `Cmd/Ctrl+N` no longer pops the New Prompt modal when refocusing the Prompt Pocket tab; the shortcut is now gated on the webview actually having focus (`document.hasFocus()`).
- Modal close buttons no longer accidentally bypass the unsaved-changes dialog by passing the click event as the `force` argument.

## [0.1.5] - 2026-02-26

### Changed
- Updated clipboard normalization to preserve intentional formatting (lists, spacing, paragraphs) while still unwrapping likely soft-wrapped line breaks.

## [0.1.4] - 2026-02-26

### Added
- Added `promptPocket.enableFileReferences` setting to disable `@` file linking in the prompt editor.
- Added a prompt modal toggle to show/hide referenced item chips (`@files` and domains).
- Added an inline clear (`X`) button for quickly clearing prompt search.

### Changed
- Improved export flow to default to a new timestamped JSON filename.
- Copy operations now normalize prompt text to remove hard line breaks before writing to clipboard.

### Fixed
- Fixed modal resizing so the resize cursor state does not get stuck after drag-resize.

## [0.1.0] - 2026-02-04

### Added
- ✨ **Multiline Editing**: Full editor support for creating and editing prompts (replaces single-line input boxes)
- 🔍 **Search & Filter**: Quick search across all prompts with fuzzy matching
- 💾 **Import/Export**: Backup and share prompt libraries as JSON files
- 🔄 **Duplicate**: Duplicate individual prompts or entire groups with all children
- 🎯 **Sample Library**: Pre-loaded example prompts for first-time users
- ⌨️ **Keyboard Shortcuts**: Quick access shortcuts for common actions
- 🛡️ **Data Validation**: Robust validation for imported data to prevent corruption
- 🐛 **Error Handling**: Comprehensive error handling with user-friendly messages
- 📦 **Installation Script**: Idempotent `install.sh` script for easy Cursor installation
- ✅ **Test Suite**: Comprehensive tests for type guards, validation, and commands
- 📚 **Enhanced Documentation**: Complete README with usage guide and troubleshooting

### Changed
- 🎨 **Improved UX**: Prompt content editing now uses full VS Code editor instead of input box
- 📝 **Better Metadata**: Updated package.json with proper publisher, keywords, and categories
- 🔧 **Build Script**: Cleaned up build scripts and removed invalid references

### Fixed
- 🐛 Fixed multiline prompt editing (was using single-line input box)
- 🛠️ Fixed package.json clean script (removed non-existent directories)
- ✏️ Fixed missing publisher field in package.json

## [0.0.1] - Initial Release

### Added
- 📁 Hierarchical prompt organization with groups and subgroups
- 📋 One-click copy to clipboard
- ✏️ Create, rename, edit, and delete prompts and groups
- 🗂️ TreeView integration with VS Code sidebar
- 💾 Local storage using VS Code GlobalState
- 🎨 Native VS Code UI with theme support
- ⚡ Fast startup with minimal dependencies
- 🔧 Command palette integration
- 🎯 Context menus for all actions
- 📱 Activity bar icon and view container

---

[0.1.0]: https://github.com/cazter/prompt-pocket/releases/tag/v0.1.0
[0.0.1]: https://github.com/cazter/prompt-pocket/releases/tag/v0.0.1
[0.1.4]: https://github.com/cazter/prompt-pocket/releases/tag/v0.1.4
[0.1.5]: https://github.com/cazter/prompt-pocket/releases/tag/v0.1.5
[0.1.6]: https://github.com/cazter/prompt-pocket/releases/tag/v0.1.6
[0.1.7]: https://github.com/cazter/prompt-pocket/releases/tag/v0.1.7
[0.1.8]: https://github.com/cazter/prompt-pocket/releases/tag/v0.1.8
[0.1.9]: https://github.com/cazter/prompt-pocket/releases/tag/v0.1.9
[0.2.0]: https://github.com/cazter/prompt-pocket/releases/tag/v0.2.0
[0.2.1]: https://github.com/cazter/prompt-pocket/releases/tag/v0.2.1
[0.2.2]: https://github.com/cazter/prompt-pocket/releases/tag/v0.2.2
[0.2.3]: https://github.com/cazter/prompt-pocket/releases/tag/v0.2.3
