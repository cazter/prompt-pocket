import * as vscode from 'vscode';

/**
 * Shared delete confirmation for the sidebar tree and the editor panel.
 * Webviews cannot use `confirm()` (the sandbox blocks modals), so the panel
 * routes deletes through the extension host and uses this same native modal.
 * Resolves true when deletion should proceed; honors `promptPocket.confirmDelete`.
 */
export async function confirmDelete(kind: 'prompt' | 'group', name: string): Promise<boolean> {
	if (!vscode.workspace.getConfiguration('promptPocket').get<boolean>('confirmDelete', true)) {
		return true;
	}
	const message = kind === 'group'
		? `Delete group "${name}" and all its contents?`
		: `Delete prompt "${name}"?`;
	return (await vscode.window.showWarningMessage(message, { modal: true }, 'Delete')) === 'Delete';
}
