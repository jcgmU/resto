export interface ModifierRef {
  groupId: string;
  optionId: string;
}

export interface MergeableCartLine {
  productId: string;
  modifiers: ModifierRef[];
  notes?: string | null;
}

export function normalizeNotes(notes?: string | null): string {
  if (typeof notes !== 'string') return '';
  return notes.trim();
}

function canonicalModifierKey(modifiers: ModifierRef[]): string {
  if (!modifiers || modifiers.length === 0) return '';
  return [...modifiers]
    .sort((a, b) => {
      const cmpGroup = a.groupId.localeCompare(b.groupId);
      if (cmpGroup !== 0) return cmpGroup;
      return a.optionId.localeCompare(b.optionId);
    })
    .map((m) => `${m.groupId}:${m.optionId}`)
    .join('|');
}

export function canMergeCartLines(a: MergeableCartLine, b: MergeableCartLine): boolean {
  if (a.productId !== b.productId) return false;
  if (canonicalModifierKey(a.modifiers) !== canonicalModifierKey(b.modifiers)) return false;
  return normalizeNotes(a.notes) === normalizeNotes(b.notes);
}
