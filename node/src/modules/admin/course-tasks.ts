import type { SubLevelTask } from '../../models/tables/sub-level/sub_level_task';

interface Translation {
  langId: number;
  task?: string;
}

interface LessonDraft {
  hasCodeEditor?: boolean;
  codeEditorData?: Partial<SubLevelTask>[] | null;
  translations?: Translation[];
  subLevelLangs?: Translation[];
}

interface SavedTask {
  id: number;
  coding_lang_id: number;
  lang_id: number;
}

function rulesWithInstructions(raw: unknown, taskInstructions: string) {
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch {
      raw = {};
    }
  }
  const rules = raw && typeof raw === 'object' && !Array.isArray(raw) ? { ...raw } : {};
  Reflect.deleteProperty(rules, 'preview');
  return { ...rules, taskInstructions };
}

// Plan the whole change before issuing deletes. A malformed task must not be
// interpreted as a request to remove an existing language variant.
export function planCourseTasks(subLevelId: number, draft: LessonDraft, existing: SavedTask[]) {
  // Partial drafts can omit the workspace. Only an explicit disable or an
  // explicit empty list should clear existing tasks.
  if (draft.hasCodeEditor !== false && draft.codeEditorData == null) {
    return { tasks: [], removedIds: [] };
  }
  const inputs = draft.hasCodeEditor !== false ? draft.codeEditorData : [];
  if (inputs != null && !Array.isArray(inputs)) throw new Error('Invalid code workspace');
  const translations = draft.translations ?? draft.subLevelLangs ?? [];
  // The persisted variant belongs to this lesson. IDs carried by a copied
  // workspace can still point at its source lesson.
  const savedIds = new Map(existing.map(row => [`${row.coding_lang_id}:${row.lang_id}`, row.id]));
  const keep = new Set<string>();
  const tasks: SubLevelTask[] = [];
  for (const input of inputs ?? []) {
    const codingLangId = Number(input?.codingLangId);
    const langId = Number(input?.langId);
    if (![codingLangId, langId].every(id => Number.isSafeInteger(id) && id > 0)) {
      throw new Error('Invalid task language');
    }
    const key = `${codingLangId}:${langId}`;
    if (keep.has(key)) throw new Error('Duplicate task language');
    keep.add(key);
    const instructions = translations.find(row => Number(row.langId) === langId)?.task ?? '';
    tasks.push({
      id: savedIds.get(key),
      subLevelId, codingLangId, langId,
      userStrokes: input.userStrokes ?? null,
      correctStrokes: input.correctStrokes ?? null,
      availableBlocks: input.availableBlocks ?? null,
      validationRules: rulesWithInstructions(input.validationRules, instructions)
    });
  }
  const removedIds = existing
    .filter(row => !keep.has(`${row.coding_lang_id}:${row.lang_id}`))
    .map(row => row.id);
  return { tasks, removedIds };
}
