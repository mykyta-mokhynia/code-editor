import { Injectable } from '@angular/core';
import { BehaviorSubject, Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { Stroke } from 'src/app/types';
import { SubLevelEditorData, SubLevelTaskDraft, createDefaultTaskValidationRules } from 'src/app/components/course-editor/course-editor.component';

export interface WorkspaceState {
  key: string | number;
  selectedCodingLangId: number | null;
  tasks: SubLevelTaskDraft[];
}

@Injectable({
  providedIn: 'root'
})
export class SubLevelWorkspaceStateService {
  private stateMap = new Map<string | number, BehaviorSubject<WorkspaceState>>();
  private readonly defaultCodingLangId = 1;
  private readonly defaultLangId = 1;

  register$(subLevel: SubLevelEditorData, langId?: number | null): Observable<WorkspaceState> {
    return this.ensureState(subLevel, langId).asObservable();
  }

  getSnapshot(subLevel: SubLevelEditorData, langId?: number | null): WorkspaceState {
    return this.ensureState(subLevel, langId).getValue();
  }

  getSelectedCodingLang$(subLevel: SubLevelEditorData, langId?: number | null): Observable<number | null> {
    return this.register$(subLevel, langId).pipe(map(state => state.selectedCodingLangId));
  }

  setSelectedCodingLang(subLevel: SubLevelEditorData, langId: number | null, codingLangId: number | null): void {
    const subject = this.ensureState(subLevel, langId);
    const current = subject.getValue();
    const resolved = this.resolveSelectedCodingLangId(current.tasks, codingLangId);
    if (current.selectedCodingLangId === resolved) {
      return;
    }
    subject.next({
      ...current,
      selectedCodingLangId: resolved
    });
  }

  setTasks(subLevel: SubLevelEditorData, langId: number | null, tasks: SubLevelTaskDraft[]): void {
    const resolvedLangId = this.resolveLangId(langId);
    const subject = this.ensureState(subLevel, resolvedLangId);
    const state = subject.getValue();
    let tasksClone = this.cloneTasks(tasks);
    if (!tasksClone.length) {
      tasksClone = [this.createEmptyTask(this.defaultCodingLangId, resolvedLangId)];
    }
    const next: WorkspaceState = {
      key: state.key,
      tasks: tasksClone,
      selectedCodingLangId: this.resolveSelectedCodingLangId(tasksClone, state.selectedCodingLangId)
    };
    subject.next(next);
    this.persistLanguageTasks(subLevel, resolvedLangId, tasksClone);
  }

  updateTask(subLevel: SubLevelEditorData, langId: number | null, updatedTask: SubLevelTaskDraft): void {
    const resolvedLangId = this.resolveLangId(langId);
    const subject = this.ensureState(subLevel, resolvedLangId);
    const state = subject.getValue();
    const tasks = state.tasks.map(task =>
      task.codingLangId === updatedTask.codingLangId ? this.cloneTask(updatedTask) : task
    );
    const next: WorkspaceState = {
      key: state.key,
      tasks,
      selectedCodingLangId: this.resolveSelectedCodingLangId(tasks, state.selectedCodingLangId)
    };
    subject.next(next);
    this.persistLanguageTasks(subLevel, resolvedLangId, tasks);
  }

  clear(subLevel: SubLevelEditorData, langId?: number | null): void {
    if (langId === undefined) {
      const baseKey = this.getSubLevelKey(subLevel);
      if (baseKey === null) {
        return;
      }
      for (const key of Array.from(this.stateMap.keys())) {
        if (typeof key === 'string' && key.startsWith(`${baseKey}::lang:`)) {
          this.stateMap.delete(key);
        }
      }
      return;
    }
    const key = this.getStateKey(subLevel, this.resolveLangId(langId));
    this.stateMap.delete(key);
  }

  reset(): void {
    this.stateMap.clear();
  }

  private ensureState(subLevel: SubLevelEditorData, langId?: number | null): BehaviorSubject<WorkspaceState> {
    const resolvedLangId = this.resolveLangId(langId);
    const key = this.getStateKey(subLevel, resolvedLangId);
    const existing = this.stateMap.get(key);
    if (existing) {
      return existing;
    }

    let tasks = this.normalizeTasks(subLevel.codeEditorData, resolvedLangId);
    if (!tasks.length && Array.isArray(subLevel.codingLangIds) && subLevel.codingLangIds.length) {
      tasks = subLevel.codingLangIds.map(id => this.createEmptyTask(id, resolvedLangId));
    }
    if (!tasks.length) {
      tasks = [this.createEmptyTask(this.defaultCodingLangId, resolvedLangId)];
    }
    const initialState: WorkspaceState = {
      key,
      selectedCodingLangId: this.resolveSelectedCodingLangId(tasks, null),
      tasks
    };

    const subject = new BehaviorSubject<WorkspaceState>(initialState);
    this.stateMap.set(key, subject);
    this.persistLanguageTasks(subLevel, resolvedLangId, tasks);
    return subject;
  }

  private normalizeTasks(raw: unknown, langId: number): SubLevelTaskDraft[] {
    return this.normalizeAllTasks(raw).filter(
      task => this.resolveLangId(task.langId) === langId
    );
  }

  private normalizeAllTasks(raw: unknown): SubLevelTaskDraft[] {
    if (!raw) {
      return [];
    }

    if (Array.isArray(raw)) {
      return raw
        .map(task => this.normalizeTask(task))
        .filter(task => Number.isFinite(task.codingLangId));
    }

    if (typeof raw === 'string') {
      try {
        const parsed = JSON.parse(raw);
        return this.normalizeAllTasks(parsed);
      } catch {
        return [];
      }
    }

    if (typeof raw === 'object') {
      return [this.normalizeTask(raw)];
    }

    return [];
  }

  private normalizeTask(raw: any): SubLevelTaskDraft {
    const codingLangId = Number(raw?.codingLangId ?? 1);
    const langId = this.resolveLangId(raw?.langId);
    return {
      codingLangId,
      langId,
      correctStrokes: this.normalizeStrokes(raw?.correctStrokes),
      userStrokes: this.normalizeStrokes(raw?.userStrokes),
      availableBlocks: Array.isArray(raw?.availableBlocks) ? [...raw.availableBlocks] : [],
      validationRules: raw?.validationRules
        ? { ...createDefaultTaskValidationRules(), ...raw.validationRules }
        : createDefaultTaskValidationRules(),
      userStrokesLocked: raw?.userStrokesLocked !== undefined ? Boolean(raw?.userStrokesLocked) : true
    };
  }

  private normalizeStrokes(value: unknown): Stroke[] {
    if (!value) {
      return [];
    }

    if (Array.isArray(value)) {
      return value.map(stroke => this.normalizeStroke(stroke));
    }

    if (typeof value === 'string') {
      try {
        const parsed = JSON.parse(value);
        return this.normalizeStrokes(parsed);
      } catch {
        return [];
      }
    }

    return [];
  }

  private normalizeStroke(stroke: Partial<Stroke>): Stroke {
    return {
      id: Number(stroke?.id ?? Date.now()),
      type: Number(stroke?.type ?? 3),
      text: String(stroke?.text ?? ''),
      depth: Number(stroke?.depth ?? 0),
      flags: Number(stroke?.flags ?? 0),
      closeId: stroke?.closeId !== undefined ? Number(stroke.closeId) : undefined
    };
  }

  private cloneTasks(tasks: SubLevelTaskDraft[]): SubLevelTaskDraft[] {
    return tasks.map(task => this.cloneTask(task));
  }

  private cloneTask(task: SubLevelTaskDraft): SubLevelTaskDraft {
    return {
      codingLangId: task.codingLangId,
      langId: task.langId,
      correctStrokes: task.correctStrokes.map((stroke: Stroke) => ({ ...stroke })),
      userStrokes: task.userStrokes.map((stroke: Stroke) => ({ ...stroke })),
      availableBlocks: task.availableBlocks.map((block: any) => ({ ...block })),
      validationRules: task.validationRules ? { ...task.validationRules } : createDefaultTaskValidationRules(),
      userStrokesLocked: task.userStrokesLocked ?? false
    };
  }

  private createEmptyTask(codingLangId: number, langId: number): SubLevelTaskDraft {
    return {
      codingLangId,
      langId,
      correctStrokes: [],
      userStrokes: [],
      availableBlocks: [],
      validationRules: createDefaultTaskValidationRules(),
      userStrokesLocked: false
    };
  }

  private resolveSelectedCodingLangId(tasks: SubLevelTaskDraft[], preferred: number | null): number | null {
    if (!tasks.length) {
      return null;
    }
    if (preferred !== null && tasks.some(task => task.codingLangId === preferred)) {
      return preferred;
    }
    return tasks[0]?.codingLangId ?? null;
  }

  private persistLanguageTasks(
    subLevel: SubLevelEditorData,
    langId: number,
    tasks: SubLevelTaskDraft[]
  ): void {
    const others = this.normalizeAllTasks(subLevel.codeEditorData)
      .filter(task => this.resolveLangId(task.langId) !== langId)
      .map(task => this.cloneTask(task));
    const replacements = this.cloneTasks(tasks).map(task => ({
      ...task,
      langId
    }));
    subLevel.codeEditorData = [...others, ...replacements];
  }

  private resolveLangId(value: unknown): number {
    const numeric = Number(value);
    if (Number.isFinite(numeric) && numeric > 0) {
      return numeric;
    }
    return this.defaultLangId;
  }

  private getStateKey(subLevel: SubLevelEditorData, langId: number): string {
    const baseKey = this.getSubLevelKey(subLevel);
    if (baseKey === null) {
      throw new Error('SubLevel must have id or tempId to use SubLevelWorkspaceStateService');
    }
    return `${baseKey}::lang:${langId}`;
  }

  private getSubLevelKey(subLevel: SubLevelEditorData): string | number | null {
    return subLevel.id ?? (subLevel as any)?.tempId ?? null;
  }
}

