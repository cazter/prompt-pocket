import * as vscode from 'vscode';
import * as os from 'os';
import { PromptTreeDataProvider } from './treeDataProvider';
import { StorageService } from './storage';
import { GROUP_COLORS, GroupColor, PromptGroup, PromptItem, validatePromptData } from './types';
import { PromptPocketPanel } from './webviewPanel';
import { RunAction, copyPromptContentWithFeedback, runPromptContent, showRunResultNotification } from './runActions';
import { confirmDelete } from './confirmDelete';
import { findGroupOfPrompt } from './groupUtils';
import { generateId } from './ids';

export function activate(context: vscode.ExtensionContext) {
	const storage = new StorageService(context);
	const treeDataProvider = new PromptTreeDataProvider(storage, context.extensionPath);

	function getConfig() {
		return vscode.workspace.getConfiguration('promptPocket');
	}

	function shouldShowCopyNotification(): boolean {
		return getConfig().get<boolean>('showCopyNotification', true);
	}

	function getRunAction(): RunAction {
		return getConfig().get<RunAction>('runAction', 'copilotChat');
	}

	const treeView = vscode.window.createTreeView('prompt-pocket-view', {
		treeDataProvider,
		showCollapseAll: true,
		dragAndDropController: treeDataProvider
	});

	// Every save, from the tree, the panel, or an import, refreshes both views.
	const changeSubscription = storage.onDidChange(() => {
		treeDataProvider.refresh();
		PromptPocketPanel.currentPanel?.refresh();
	});

	const findParentGroup = async (promptId: string) => findGroupOfPrompt((await storage.load()).groups, promptId);

	// Commands that act on a tree row get that row as an argument. They are
	// hidden from the Command Palette, but guard anyway for keybindings.
	function registerItemCommand<T>(command: string, handler: (item: T) => Promise<void> | void): vscode.Disposable {
		return vscode.commands.registerCommand(command, (item?: T) => {
			if (!item) {
				vscode.window.showInformationMessage('Select an item in the Prompt Pocket view first.');
				return;
			}
			return handler(item);
		});
	}

	async function pickGroup(placeHolder: string): Promise<PromptGroup | undefined> {
		const groups: Array<{ label: string; group: PromptGroup }> = [];
		const collect = (list: PromptGroup[], path: string[]) => {
			for (const group of list) {
				const names = [...path, group.name];
				groups.push({ label: names.join(' > '), group });
				collect(group.children, names);
			}
		};
		collect((await storage.load()).groups, []);
		if (groups.length === 0) {
			vscode.window.showInformationMessage('Create a group first.');
			return undefined;
		}
		return (await vscode.window.showQuickPick(groups, { placeHolder }))?.group;
	}

	const openPanelCommand = vscode.commands.registerCommand('prompt-pocket.openPanel', () => {
		PromptPocketPanel.createOrShow(storage, context);
	});

	const copyPromptCommand = registerItemCommand<PromptItem>('prompt-pocket.copyPrompt', async (item) => {
		await copyPromptContentWithFeedback(item.content, item.title, {
			showCopyNotification: shouldShowCopyNotification()
		});
	});

	// Dispatches on promptPocket.runAction; falls back to clipboard if the
	// configured action isn't reachable in the current editor.
	const runPromptCommand = registerItemCommand<PromptItem>('prompt-pocket.runPrompt', async (item) => {
		const result = await runPromptContent(item.content, item.title, {
			runAction: getRunAction(),
			showCopyNotification: shouldShowCopyNotification()
		});
		showRunResultNotification(result, shouldShowCopyNotification());
	});

	const createGroupCommand = vscode.commands.registerCommand('prompt-pocket.createGroup', async () => {
		const name = await vscode.window.showInputBox({
			prompt: 'Enter group name',
			placeHolder: 'My Group'
		});

		if (name) {
			await storage.addGroup({ id: generateId(), name, children: [], prompts: [] });
		}
	});

	const createSubgroupCommand = registerItemCommand<PromptGroup>('prompt-pocket.createSubgroup', async (parentGroup) => {
		const name = await vscode.window.showInputBox({
			prompt: 'Enter subgroup name',
			placeHolder: 'My Subgroup'
		});

		if (name) {
			await storage.addSubgroup(parentGroup.id, { id: generateId(), name, children: [], prompts: [] });
		}
	});

	// Invoked from a group row (group passed in) or the view toolbar (no
	// argument, so ask which group the prompt belongs in).
	const createPromptCommand = vscode.commands.registerCommand('prompt-pocket.createPrompt', async (group?: PromptGroup) => {
		const targetGroup = group ?? await pickGroup('Select a group for the new prompt');
		if (!targetGroup) {
			return;
		}

		const title = await vscode.window.showInputBox({
			prompt: 'Enter prompt title',
			placeHolder: 'My Prompt'
		});

		if (!title) {
			return;
		}

		// Create the prompt up front with empty content so it appears in the
		// tree immediately, then open the editor with live autosave wired into
		// the same prompt id. This makes the new prompt feel "real" the moment
		// the user starts typing.
		const prompt: PromptItem = {
			id: generateId(),
			title,
			content: ''
		};
		await storage.addPromptToGroup(targetGroup.id, prompt);

		let lastSavedContent = '';
		await editPromptContent({
			id: prompt.id,
			title: prompt.title,
			initialContent: '',
			storageDir: context.globalStorageUri,
			onUpdate: async (newContent) => {
				if (newContent === lastSavedContent) {
					return;
				}
				lastSavedContent = newContent;
				await storage.updatePrompt(targetGroup.id, prompt.id, { content: newContent });
			}
		});
	});

	const renameGroupCommand = registerItemCommand<PromptGroup>('prompt-pocket.renameGroup', async (group) => {
		const newName = await vscode.window.showInputBox({
			prompt: 'Enter new group name',
			value: group.name
		});

		if (newName) {
			await storage.updateGroup(group.id, { name: newName });
		}
	});

	// Name and color in one flow, mirroring the panel's group modal.
	const editGroupCommand = registerItemCommand<PromptGroup>('prompt-pocket.editGroup', async (group) => {
		const name = await vscode.window.showInputBox({
			prompt: 'Enter group name',
			value: group.name
		});
		if (!name) {
			return;
		}

		const colorChoice = await vscode.window.showQuickPick(
			[{ label: 'No color', color: null as GroupColor }, ...GROUP_COLORS.map(color => ({ label: color as string, color }))],
			{ placeHolder: `Color for "${name}"` }
		);
		if (!colorChoice) {
			return;
		}
		await storage.updateGroup(group.id, { name, color: colorChoice.color ?? undefined });
	});

	const renamePromptCommand = registerItemCommand<PromptItem>('prompt-pocket.renamePrompt', async (prompt) => {
		const parentGroup = await findParentGroup(prompt.id);
		if (!parentGroup) {
			vscode.window.showErrorMessage('Could not find parent group for prompt');
			return;
		}

		const newTitle = await vscode.window.showInputBox({
			prompt: 'Enter new prompt title',
			value: prompt.title
		});

		if (newTitle) {
			await storage.updatePrompt(parentGroup.id, prompt.id, { title: newTitle });
		}
	});

	const editPromptCommand = registerItemCommand<PromptItem>('prompt-pocket.editPrompt', async (prompt) => {
		const parentGroup = await findParentGroup(prompt.id);
		if (!parentGroup) {
			vscode.window.showErrorMessage('Could not find parent group for prompt');
			return;
		}

		// Capture the last persisted content so we can skip no-op saves while
		// the user types (each save triggers a tree + panel refresh).
		let lastSavedContent = prompt.content;
		await editPromptContent({
			id: prompt.id,
			title: prompt.title,
			initialContent: prompt.content,
			storageDir: context.globalStorageUri,
			onUpdate: async (newContent) => {
				if (newContent === lastSavedContent) {
					return;
				}
				lastSavedContent = newContent;
				await storage.updatePrompt(parentGroup.id, prompt.id, { content: newContent });
			}
		});
	});

	const deleteGroupCommand = registerItemCommand<PromptGroup>('prompt-pocket.deleteGroup', async (group) => {
		if (!(await confirmDelete('group', group.name))) {
			return;
		}
		await storage.deleteGroup(group.id);
	});

	const deletePromptCommand = registerItemCommand<PromptItem>('prompt-pocket.deletePrompt', async (prompt) => {
		const parentGroup = await findParentGroup(prompt.id);
		if (!parentGroup) {
			vscode.window.showErrorMessage('Could not find parent group for prompt');
			return;
		}
		if (!(await confirmDelete('prompt', prompt.title))) {
			return;
		}
		await storage.deletePrompt(parentGroup.id, prompt.id);
	});

	const pinPromptCommand = registerItemCommand<PromptItem>('prompt-pocket.pinPrompt', prompt => storage.setPinned(prompt.id, true));
	const unpinPromptCommand = registerItemCommand<PromptItem>('prompt-pocket.unpinPrompt', prompt => storage.setPinned(prompt.id, false));

	// Command palette: pick any prompt and copy it.
	async function pickAndCopyPrompt(placeHolder: string, searchable: boolean) {
		const data = await storage.load();
		const allPrompts: Array<{ prompt: PromptItem; path: string[] }> = [];

		const collectPrompts = (groups: PromptGroup[], path: string[] = []) => {
			for (const group of groups) {
				const currentPath = [...path, group.name];
				for (const prompt of group.prompts) {
					allPrompts.push({ prompt, path: currentPath });
				}
				collectPrompts(group.children, currentPath);
			}
		};

		collectPrompts(data.groups);

		if (allPrompts.length === 0) {
			vscode.window.showInformationMessage('No prompts available. Create a prompt first.');
			return;
		}

		const items = allPrompts.map(({ prompt, path }) => ({
			label: prompt.title,
			description: path.join(' > '),
			detail: searchable ? prompt.content.substring(0, 100) + (prompt.content.length > 100 ? '...' : '') : undefined,
			prompt
		}));

		const selected = await vscode.window.showQuickPick(items, {
			placeHolder,
			matchOnDescription: true,
			matchOnDetail: searchable
		});

		if (selected) {
			await copyPromptContentWithFeedback(selected.prompt.content, selected.prompt.title, {
				showCopyNotification: shouldShowCopyNotification()
			});
		}
	}

	const copyPromptFromPaletteCommand = vscode.commands.registerCommand('prompt-pocket.copyPromptFromPalette', () =>
		pickAndCopyPrompt('Select a prompt to copy', false));

	const searchPromptsCommand = vscode.commands.registerCommand('prompt-pocket.search', () =>
		pickAndCopyPrompt('Search prompts...', true));

	const refreshCommand = vscode.commands.registerCommand('prompt-pocket.refresh', () => {
		treeDataProvider.refresh();
		PromptPocketPanel.currentPanel?.refresh();
	});

	const exportPromptsCommand = vscode.commands.registerCommand('prompt-pocket.export', async () => {
		try {
			const data = await storage.load();
			const jsonContent = JSON.stringify(data, null, 2);
			const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
			const filename = `prompt-pocket-export-${timestamp}.json`;
			const baseUri = vscode.workspace.workspaceFolders?.[0]?.uri ?? vscode.Uri.file(os.homedir());
			const defaultUri = vscode.Uri.joinPath(baseUri, filename);

			const uri = await vscode.window.showSaveDialog({
				defaultUri,
				saveLabel: 'Export',
				filters: {
					// eslint-disable-next-line @typescript-eslint/naming-convention
					'JSON Files': ['json']
				}
			});

			if (uri) {
				await vscode.workspace.fs.writeFile(uri, Buffer.from(jsonContent, 'utf8'));
				vscode.window.showInformationMessage('Prompts exported successfully!');
			}
		} catch (error) {
			vscode.window.showErrorMessage(`Export failed: ${error instanceof Error ? error.message : String(error)}`);
		}
	});

	const importPromptsCommand = vscode.commands.registerCommand('prompt-pocket.import', async () => {
		try {
			const uris = await vscode.window.showOpenDialog({
				canSelectMany: false,
				filters: {
					// eslint-disable-next-line @typescript-eslint/naming-convention
					'JSON Files': ['json']
				}
			});

			if (!uris || uris.length === 0) {
				return;
			}

			const fileContent = await vscode.workspace.fs.readFile(uris[0]);
			const jsonContent = Buffer.from(fileContent).toString('utf8');
			const importedData = JSON.parse(jsonContent);

			if (!validatePromptData(importedData)) {
				vscode.window.showErrorMessage('Invalid prompt data format. Import cancelled.');
				return;
			}

			const choice = await vscode.window.showQuickPick([
				{ label: 'Merge', description: 'Add imported prompts to existing data', value: 'merge' },
				{ label: 'Replace', description: 'Replace all existing prompts with imported data', value: 'replace' }
			], {
				placeHolder: 'How should the import be handled?'
			});

			if (!choice) {
				return;
			}

			if (choice.value === 'replace') {
				await storage.save(importedData);
			} else {
				const currentData = await storage.load();
				currentData.groups.push(...importedData.groups);
				await storage.save(currentData);
			}

			vscode.window.showInformationMessage('Prompts imported successfully!');
		} catch (error) {
			vscode.window.showErrorMessage(`Import failed: ${error instanceof Error ? error.message : String(error)}`);
		}
	});

	const duplicatePromptCommand = registerItemCommand<PromptItem>('prompt-pocket.duplicatePrompt', async (prompt) => {
		await storage.duplicatePrompt(prompt.id);
		vscode.window.showInformationMessage(`Duplicated: ${prompt.title}`);
	});

	const duplicateGroupCommand = registerItemCommand<PromptGroup>('prompt-pocket.duplicateGroup', async (group) => {
		await storage.duplicateGroup(group.id);
		vscode.window.showInformationMessage(`Duplicated: ${group.name}`);
	});

	context.subscriptions.push(
		treeView,
		changeSubscription,
		openPanelCommand,
		copyPromptCommand,
		runPromptCommand,
		createGroupCommand,
		createSubgroupCommand,
		createPromptCommand,
		renameGroupCommand,
		editGroupCommand,
		renamePromptCommand,
		editPromptCommand,
		deleteGroupCommand,
		deletePromptCommand,
		pinPromptCommand,
		unpinPromptCommand,
		copyPromptFromPaletteCommand,
		refreshCommand,
		exportPromptsCommand,
		importPromptsCommand,
		duplicatePromptCommand,
		duplicateGroupCommand,
		searchPromptsCommand
	);
}

export function deactivate() {}

/**
 * Tracks the markdown editor currently open for each prompt so a second
 * click on the same prompt focuses the existing tab instead of stacking
 * a new one. Cleaned up in the close handler below.
 */
const openPromptEditors = new Map<string, vscode.TextDocument>();

/**
 * Open a markdown editor for a prompt's content with live autosave.
 *
 * The editor is backed by a real file inside the extension's globalStorageUri
 * (`edit-cache/<safe-title>.<id>.md`). Backing it with a file — rather than an
 * untitled buffer — is the only way to suppress VS Code's dirty marker and the
 * "Save? Don't Save?" close dialog while still using the standard markdown
 * editor surface. globalState remains the source of truth: the cache file is
 * rewritten from `initialContent` every time we open the editor, so external
 * edits (e.g. from the editor panel) win on reopen.
 *
 * Every text change is debounced ~300ms and then flushed: `doc.save()` writes
 * the buffer to the cache file (clearing the dirty dot), and `onUpdate` is
 * called with the fresh text so the caller can persist it to globalState.
 * Any pending edit is flushed immediately on close, and saves are serialized
 * to prevent read-modify-write races inside `StorageService.updatePrompt`.
 *
 * The returned promise resolves once the editor has been shown — it does NOT
 * wait for the document to be closed. Editing is fire-and-forget from the
 * caller's perspective; all persistence flows through `onUpdate`.
 *
 * TODO: orphan cache files (whose prompt was deleted or renamed) currently
 * linger in globalStorageUri. Acceptable as a small disk cost; revisit if the
 * cache grows unboundedly for heavy users.
 */
async function editPromptContent(options: {
	id: string;
	title: string;
	initialContent: string;
	storageDir: vscode.Uri;
	onUpdate: (content: string) => Promise<void> | void;
}): Promise<void> {
	const { id, title, initialContent, storageDir, onUpdate } = options;

	const existing = openPromptEditors.get(id);
	if (existing && !existing.isClosed) {
		await vscode.window.showTextDocument(existing, {
			preview: false,
			viewColumn: vscode.window.activeTextEditor?.viewColumn ?? vscode.ViewColumn.One
		});
		return;
	}

	const cacheDir = vscode.Uri.joinPath(storageDir, 'edit-cache');
	await vscode.workspace.fs.createDirectory(cacheDir);
	const filename = `${sanitizePromptFilename(title)}.${id}.md`;
	const fileUri = vscode.Uri.joinPath(cacheDir, filename);
	await vscode.workspace.fs.writeFile(fileUri, Buffer.from(initialContent, 'utf8'));

	const doc = await vscode.workspace.openTextDocument(fileUri);
	openPromptEditors.set(id, doc);

	await vscode.window.showTextDocument(doc, {
		preview: false,
		viewColumn: vscode.window.activeTextEditor?.viewColumn ?? vscode.ViewColumn.One
	});

	const SAVE_DEBOUNCE_MS = 300;
	let pendingSave: NodeJS.Timeout | undefined;
	// Serialize saves so that a debounced flush still in flight can't be
	// clobbered by the next one. StorageService.updatePrompt does a
	// load -> mutate -> save sequence which is not atomic.
	let saveQueue: Promise<void> = Promise.resolve();

	const flush = (): Promise<void> => {
		if (pendingSave) {
			clearTimeout(pendingSave);
			pendingSave = undefined;
		}
		saveQueue = saveQueue.then(async () => {
			try {
				if (doc.isDirty) {
					await doc.save();
				}
				await onUpdate(doc.getText());
			} catch (err) {
				vscode.window.showErrorMessage(
					`Failed to save prompt: ${err instanceof Error ? err.message : String(err)}`
				);
			}
		});
		return saveQueue;
	};

	const changeSubscription = vscode.workspace.onDidChangeTextDocument((event) => {
		if (event.document !== doc) {
			return;
		}
		if (pendingSave) {
			clearTimeout(pendingSave);
		}
		pendingSave = setTimeout(() => { void flush(); }, SAVE_DEBOUNCE_MS);
	});

	const closeSubscription = vscode.workspace.onDidCloseTextDocument((closedDoc) => {
		if (closedDoc !== doc) {
			return;
		}
		changeSubscription.dispose();
		closeSubscription.dispose();
		openPromptEditors.delete(id);
		void flush();
	});
}

/**
 * Strip filesystem-unsafe characters from a prompt title so it can be used
 * inside a cache filename. Empty / all-stripped titles fall back to "prompt".
 */
function sanitizePromptFilename(input: string): string {
	const cleaned = input.replace(/[\\/:*?"<>|]/g, '-').trim().substring(0, 80);
	return cleaned || 'prompt';
}

