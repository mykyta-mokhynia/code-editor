import type { SubLevelComplete } from 'node/src/types';

export interface FlatSlide {
  subLevelIndex: number;
  mode: 'content' | 'editor' | 'result';
  subLevel: SubLevelComplete;
}

export function hasTaskForSubLevel(lesson: SubLevelComplete): boolean {
  return !!lesson && lesson.subLevel.includeTask !== false && !!lesson.subLevelTasks?.length;
}

export function buildSlides(lessons: SubLevelComplete[] | null): FlatSlide[] {
  const slides: FlatSlide[] = [];
  lessons?.forEach((subLevel, subLevelIndex) => {
    slides.push({ subLevel, subLevelIndex, mode: 'content' });
    if (hasTaskForSubLevel(subLevel)) {
      slides.push({ subLevel, subLevelIndex, mode: 'editor' }, { subLevel, subLevelIndex, mode: 'result' });
    }
  });
  return slides;
}

function decode(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}

function list(value: unknown): unknown[] {
  const items = decode(value);
  return Array.isArray(items) ? items : [];
}

interface TaskInput {
  id?: number;
  codingLangId?: number;
  langId?: number;
  userStrokes?: unknown;
  correctStrokes?: unknown;
  availableBlocks?: unknown;
  validationRules?: unknown;
}

export function parseTask(task: TaskInput) {
  const langId = task.codingLangId ?? task.langId ?? 1;
  return {
    id: task.id, codingLangId: langId, langId,
    validationRules: decode(task.validationRules) ?? {},
    userStrokes: list(task.userStrokes),
    correctStrokes: list(task.correctStrokes),
    availableBlocks: list(task.availableBlocks)
  };
}

export function collectValidationRules(tasks: TaskInput[]) {
  const rules = { html: [], css: [], js: [] } as Record<'html' | 'css' | 'js', unknown[]>;
  for (const task of tasks ?? []) {
    const data = decode(task.validationRules);
    if (!data || typeof data !== 'object') continue;
    for (const key of ['html', 'css', 'js'] as const) {
      const entries = (data as Record<string, unknown>)[key];
      if (Array.isArray(entries)) rules[key].push(...entries);
    }
  }
  return rules;
}
