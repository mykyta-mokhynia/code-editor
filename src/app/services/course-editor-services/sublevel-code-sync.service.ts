import { Injectable } from '@angular/core';
import { Stroke } from 'src/app/types';

interface CodeSyncState {
  key: string;
  locked: boolean;
  lastCorrect: Stroke[] | null;
}

export type CodeSyncMirrorResult =
  | { type: 'full'; strokes: Stroke[] }
  | { type: 'patch'; strokes: Stroke[] };

@Injectable({
  providedIn: 'root'
})
export class SubLevelCodeSyncService {
  private state = new Map<string, CodeSyncState>();

  register(key: string, initialLocked: boolean = true, initialCorrect: Stroke[] = []): void {
    if (!key) {
      return;
    }
    if (!this.state.has(key)) {
      this.state.set(key, {
        key,
        locked: initialLocked,
        lastCorrect: this.cloneStrokes(initialCorrect)
      });
    } else {
      const state = this.state.get(key)!;
      state.locked = initialLocked;
      state.lastCorrect = this.cloneStrokes(initialCorrect);
    }
  }

  unregister(key: string): void {
    if (!key) {
      return;
    }
    this.state.delete(key);
  }

  canSync(key: string): boolean {
    if (!key) {
      return true;
    }
    const state = this.state.get(key);
    if (!state) {
      return true;
    }
    return !state.locked;
  }

  lock(key: string): void {
    if (!key) {
      return;
    }
    const state = this.ensureState(key);
    state.locked = true;
  }

  unlock(key: string): void {
    if (!key) {
      return;
    }
    const state = this.ensureState(key);
    state.locked = false;
  }

  isLocked(key: string): boolean {
    if (!key) {
      return false;
    }
    const state = this.state.get(key);
    return state ? state.locked : false;
  }

  mirrorCorrectChange(key: string, correctStrokes: Stroke[]): CodeSyncMirrorResult | null {
    if (!key || !Array.isArray(correctStrokes)) {
      return null;
    }

    const state = this.ensureState(key);
    const normalized = this.cloneStrokes(correctStrokes);
    const previous = state.lastCorrect;
    state.lastCorrect = normalized;

    if (state.locked) {
      return null;
    }

    if (!previous || !this.hasCompatibleStructure(previous, normalized)) {
      return { type: 'full', strokes: this.cloneStrokes(normalized) };
    }

    const updates: Stroke[] = [];
    for (let index = 0; index < normalized.length; index += 1) {
      const current = normalized[index];
      const prev = previous[index];
      if (!this.areStrokesEqual(current, prev)) {
        updates.push(this.cloneStroke(current));
      }
    }

    if (!updates.length) {
      return null;
    }

    if (updates.length === normalized.length) {
      return { type: 'full', strokes: this.cloneStrokes(normalized) };
    }

    return { type: 'patch', strokes: updates };
  }

  cloneForUser(strokes: Stroke[]): Stroke[] {
    return this.cloneStrokes(strokes);
  }

  reset(): void {
    this.state.clear();
  }

  private ensureState(key: string): CodeSyncState {
    if (!this.state.has(key)) {
      this.state.set(key, {
        key,
        locked: true,
        lastCorrect: null
      });
    }
    return this.state.get(key)!;
  }

  private cloneStrokes(strokes: Stroke[] = []): Stroke[] {
    if (!Array.isArray(strokes)) {
      return [];
    }
    return strokes.map(stroke => this.cloneStroke(stroke));
  }

  private cloneStroke(stroke: Stroke): Stroke {
    return {
      id: stroke.id ?? Date.now(),
      type: stroke.type ?? 3,
      text: stroke.text ?? '',
      depth: stroke.depth ?? 0,
      flags: stroke.flags ?? 0,
      closeId: stroke.closeId
    };
  }

  private hasCompatibleStructure(previous: Stroke[], next: Stroke[]): boolean {
    if (previous.length !== next.length) {
      return false;
    }
    for (let index = 0; index < previous.length; index += 1) {
      const a = previous[index];
      const b = next[index];
      if (
        a.id !== b.id ||
        a.type !== b.type ||
        (a.closeId ?? null) !== (b.closeId ?? null) ||
        (a.depth ?? 0) !== (b.depth ?? 0)
      ) {
        return false;
      }
    }
    return true;
  }

  private areStrokesEqual(left: Stroke, right: Stroke): boolean {
    return (
      left.id === right.id &&
      left.type === right.type &&
      left.text === right.text &&
      (left.depth ?? 0) === (right.depth ?? 0) &&
      (left.flags ?? 0) === (right.flags ?? 0) &&
      (left.closeId ?? null) === (right.closeId ?? null)
    );
  }
}

