import { PromptGroup, PromptItem } from './types';
import { generateId } from './ids';

export function findGroupById(groups: PromptGroup[], id: string): PromptGroup | undefined {
	for (const group of groups) {
		if (group.id === id) {
			return group;
		}
		const found = findGroupById(group.children, id);
		if (found) {
			return found;
		}
	}
	return undefined;
}

/** The group directly containing the given subgroup, if it is not a root group. */
export function findParentOfGroup(groups: PromptGroup[], groupId: string): PromptGroup | undefined {
	for (const group of groups) {
		if (group.children.some(child => child.id === groupId)) {
			return group;
		}
		const found = findParentOfGroup(group.children, groupId);
		if (found) {
			return found;
		}
	}
	return undefined;
}

/** The group whose `prompts` array holds the given prompt. */
export function findGroupOfPrompt(groups: PromptGroup[], promptId: string): PromptGroup | undefined {
	for (const group of groups) {
		if (group.prompts.some(p => p.id === promptId)) {
			return group;
		}
		const found = findGroupOfPrompt(group.children, promptId);
		if (found) {
			return found;
		}
	}
	return undefined;
}

export function findPromptById(groups: PromptGroup[], promptId: string): PromptItem | undefined {
	return findGroupOfPrompt(groups, promptId)?.prompts.find(p => p.id === promptId);
}

/** True when `groupId` is `ancestorId` itself or nested anywhere beneath it. */
export function isGroupWithin(groups: PromptGroup[], groupId: string, ancestorId: string): boolean {
	const ancestor = findGroupById(groups, ancestorId);
	return !!ancestor && (ancestor.id === groupId || !!findGroupById(ancestor.children, groupId));
}

/** Deep copy with fresh ids; copies are never pinned (pinning is a per-prompt choice). */
export function cloneGroup(group: PromptGroup): PromptGroup {
	return {
		...group,
		id: generateId(),
		name: `${group.name} (Copy)`,
		children: group.children.map(cloneGroup),
		prompts: group.prompts.map(p => {
			const copy = { ...p, id: generateId() };
			delete copy.pinned;
			return copy;
		})
	};
}
