import * as vscode from 'vscode';
import * as path from 'path';
import { GroupColorName, PromptGroup, TreeNode, isPromptGroup, isPromptItem } from './types';
import { StorageService } from './storage';
import { findGroupOfPrompt, findParentOfGroup, isGroupWithin } from './groupUtils';

export interface TreeNodeWithParent {
	node: TreeNode;
	parentGroup?: PromptGroup;
}

const TREE_MIME = 'application/vnd.code.tree.prompt-pocket-view';

/** Theme colors that match the panel's group color dots. */
const GROUP_THEME_COLORS: Record<GroupColorName, string> = {
	red: 'charts.red',
	orange: 'charts.orange',
	yellow: 'charts.yellow',
	green: 'charts.green',
	blue: 'charts.blue',
	purple: 'charts.purple',
	pink: 'terminal.ansiMagenta'
};

export class PromptTreeItem extends vscode.TreeItem {
	constructor(
		public readonly node: TreeNode,
		public readonly collapsibleState: vscode.TreeItemCollapsibleState,
		public readonly parentGroup?: PromptGroup,
		extensionPath?: string
	) {
		super(
			isPromptGroup(node) ? node.name : node.title,
			collapsibleState
		);

		// Stable ids let VS Code keep expansion/selection across refreshes.
		this.id = node.id;

		if (isPromptItem(node)) {
			this.tooltip = node.content;
			this.description = this.truncateContent(node.content, 50);
			this.contextValue = node.pinned ? 'prompt-item-pinned' : 'prompt-item';
			if (node.pinned) {
				this.iconPath = new vscode.ThemeIcon('pinned');
			} else if (extensionPath) {
				this.iconPath = {
					light: vscode.Uri.file(path.join(extensionPath, 'resources', 'prompt-light.svg')),
					dark: vscode.Uri.file(path.join(extensionPath, 'resources', 'prompt-dark.svg'))
				};
			} else {
				this.iconPath = new vscode.ThemeIcon('note');
			}
			// Clicking a prompt row opens the editor so users can read/edit content;
			// the inline $(copy) icon and the context-menu Copy Prompt action remain
			// the explicit copy paths.
			this.command = {
				command: 'prompt-pocket.editPrompt',
				title: 'Edit Prompt',
				arguments: [node]
			};
		} else {
			this.contextValue = 'prompt-group';
			if (node.prompts.length > 0) {
				this.description = String(node.prompts.length);
			}
			if (node.color) {
				this.iconPath = new vscode.ThemeIcon('folder', new vscode.ThemeColor(GROUP_THEME_COLORS[node.color]));
			} else if (extensionPath) {
				this.iconPath = {
					light: vscode.Uri.file(path.join(extensionPath, 'resources', 'folder-light.svg')),
					dark: vscode.Uri.file(path.join(extensionPath, 'resources', 'folder-dark.svg'))
				};
			} else {
				this.iconPath = new vscode.ThemeIcon('folder');
			}
		}
	}

	private truncateContent(content: string, maxLength: number): string {
		if (content.length <= maxLength) {
			return content;
		}
		return content.substring(0, maxLength) + '...';
	}
}

export class PromptTreeDataProvider implements vscode.TreeDataProvider<TreeNode>, vscode.TreeDragAndDropController<TreeNode> {
	private _onDidChangeTreeData: vscode.EventEmitter<TreeNode | undefined | null | void> = new vscode.EventEmitter<TreeNode | undefined | null | void>();
	readonly onDidChangeTreeData: vscode.Event<TreeNode | undefined | null | void> = this._onDidChangeTreeData.event;

	readonly dragMimeTypes = [TREE_MIME];
	readonly dropMimeTypes = [TREE_MIME];

	private nodeToGroupMap = new Map<TreeNode, PromptGroup>();
	private extensionPath: string | undefined;

	constructor(private storage: StorageService, extensionPath?: string) {
		this.extensionPath = extensionPath;
	}

	refresh(): void {
		this.nodeToGroupMap.clear();
		this._onDidChangeTreeData.fire();
	}

	getTreeItem(element: TreeNode): vscode.TreeItem {
		const hasChildren = isPromptGroup(element) && (element.children.length > 0 || element.prompts.length > 0);
		const collapsibleState = hasChildren
			? vscode.TreeItemCollapsibleState.Collapsed
			: vscode.TreeItemCollapsibleState.None;

		const parentGroup = this.nodeToGroupMap.get(element);
		return new PromptTreeItem(element, collapsibleState, parentGroup, this.extensionPath);
	}

	async getChildren(element?: TreeNode): Promise<TreeNode[]> {
		if (!element) {
			const data = await this.storage.load();
			return data.groups;
		}

		if (isPromptGroup(element)) {
			// Map children and prompts to their parent group
			element.children.forEach(child => {
				this.nodeToGroupMap.set(child, element);
			});
			element.prompts.forEach(prompt => {
				this.nodeToGroupMap.set(prompt, element);
			});

			// Pinned prompts float to the top of their group, matching the panel.
			const pinned = element.prompts.filter(p => p.pinned);
			const rest = element.prompts.filter(p => !p.pinned);
			return [...element.children, ...pinned, ...rest];
		}

		return [];
	}

	async getParent(element: TreeNode): Promise<TreeNode | undefined> {
		return this.nodeToGroupMap.get(element);
	}

	getParentGroup(element: TreeNode): PromptGroup | undefined {
		return this.nodeToGroupMap.get(element);
	}

	handleDrag(source: readonly TreeNode[], dataTransfer: vscode.DataTransfer): void {
		const payload = source.map(node => ({ kind: isPromptGroup(node) ? 'group' : 'prompt', id: node.id }));
		dataTransfer.set(TREE_MIME, new vscode.DataTransferItem(JSON.stringify(payload)));
	}

	/**
	 * Drop rules (storage order, not the pinned-first display order):
	 * - onto a group: prompts are appended to it; groups become its last child
	 * - onto a prompt: prompts are placed at its position (reordering within the
	 *   same group, otherwise moving across); groups move into the prompt's group
	 * - onto empty space: groups move to the root; prompts are ignored
	 */
	async handleDrop(target: TreeNode | undefined, dataTransfer: vscode.DataTransfer): Promise<void> {
		const item = dataTransfer.get(TREE_MIME);
		if (!item) {
			return;
		}
		const dragged = JSON.parse(await item.asString()) as Array<{ kind: 'group' | 'prompt'; id: string }>;

		try {
			for (const { kind, id } of dragged) {
				const { groups } = await this.storage.load();
				if (kind === 'prompt') {
					await this.dropPrompt(groups, id, target);
				} else {
					await this.dropGroup(groups, id, target);
				}
			}
		} catch {
			// StorageService already surfaced the error to the user.
		}
	}

	private async dropPrompt(groups: PromptGroup[], promptId: string, target: TreeNode | undefined): Promise<void> {
		const fromGroup = findGroupOfPrompt(groups, promptId);
		const toGroup = !target ? undefined : isPromptGroup(target) ? target : findGroupOfPrompt(groups, target.id);
		if (!fromGroup || !toGroup) {
			return;
		}

		const toIndex = target && isPromptItem(target) ? toGroup.prompts.findIndex(p => p.id === target.id) : undefined;
		if (fromGroup.id !== toGroup.id) {
			await this.storage.movePromptToGroup(promptId, fromGroup.id, toGroup.id, toIndex);
		} else if (toIndex !== undefined && toIndex >= 0) {
			await this.storage.reorderPrompt(fromGroup.id, promptId, toIndex);
		}
	}

	private async dropGroup(groups: PromptGroup[], groupId: string, target: TreeNode | undefined): Promise<void> {
		const newParentId = !target ? null : isPromptGroup(target) ? target.id : findGroupOfPrompt(groups, target.id)?.id;
		if (newParentId === undefined) {
			return;
		}
		const isNoopToRoot = newParentId === null && !findParentOfGroup(groups, groupId);
		const intoOwnSubtree = newParentId !== null && isGroupWithin(groups, newParentId, groupId);
		if (isNoopToRoot || intoOwnSubtree) {
			return;
		}
		await this.storage.moveGroup(groupId, newParentId);
	}
}
