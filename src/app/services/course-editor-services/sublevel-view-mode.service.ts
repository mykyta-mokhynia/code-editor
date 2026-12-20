import { Injectable } from '@angular/core';
import { BehaviorSubject, Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { SubLevelEditorData } from 'src/app/components/course-editor/course-editor.component';

export type WorkspaceMode = 'content' | 'task' | 'editor';

export interface ViewModeState {
  key: string | number;
  mode: WorkspaceMode;
}

@Injectable({
  providedIn: 'root'
})
export class SubLevelViewModeService {
  private stateMap = new Map<string | number, BehaviorSubject<ViewModeState>>();
  private readonly defaultMode: WorkspaceMode = 'content';

  register$(subLevel: SubLevelEditorData): Observable<ViewModeState> {
    return this.ensureState(subLevel).asObservable();
  }

  getMode(subLevel: SubLevelEditorData): WorkspaceMode {
    return this.ensureState(subLevel).getValue().mode;
  }

  mode$(subLevel: SubLevelEditorData): Observable<WorkspaceMode> {
    return this.register$(subLevel).pipe(map(state => state.mode));
  }

  setMode(subLevel: SubLevelEditorData, mode: WorkspaceMode): void {
    const subject = this.ensureState(subLevel);
    const current = subject.getValue();
    if (current.mode === mode) {
      return;
    }
    subject.next({
      ...current,
      mode
    });
  }

  setDefaultMode(mode: WorkspaceMode): void {
    this.defaultMode = mode;
    this.stateMap.forEach(subject => {
      const current = subject.getValue();
      if (current.mode !== mode) {
        subject.next({
          ...current,
          mode
        });
      }
    });
  }

  clear(subLevel: SubLevelEditorData): void {
    const key = this.getKey(subLevel);
    if (key !== null) {
      this.stateMap.delete(key);
    }
  }

  reset(): void {
    this.stateMap.clear();
  }

  private ensureState(subLevel: SubLevelEditorData): BehaviorSubject<ViewModeState> {
    const key = this.getKey(subLevel);
    if (key === null) {
      throw new Error('SubLevel must have id or tempId to use SubLevelViewModeService');
    }
    const existing = this.stateMap.get(key);
    if (existing) {
      return existing;
    }
    const subject = new BehaviorSubject<ViewModeState>({
      key,
      mode: this.defaultMode
    });
    this.stateMap.set(key, subject);
    return subject;
  }

  private getKey(subLevel: SubLevelEditorData): string | number | null {
    return subLevel.id ?? (subLevel as any)?.tempId ?? null;
  }
}

