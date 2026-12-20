import { Injectable } from '@angular/core';
import { BehaviorSubject, Observable } from 'rxjs';
import { map } from 'rxjs/operators';

export interface StructureSelectionState {
  sectionId: string | number | null;
  levelId: string | number | null;
  subLevelId: string | number | null;
}

@Injectable({
  providedIn: 'root'
})
export class CourseStructureSelectionService {
  private readonly initialState: StructureSelectionState = {
    sectionId: null,
    levelId: null,
    subLevelId: null
  };

  private stateSubject = new BehaviorSubject<StructureSelectionState>(this.initialState);
  state$ = this.stateSubject.asObservable();

  setSection(sectionId: string | number | null): void {
    const current = this.stateSubject.getValue();
    if (current.sectionId === sectionId) {
      return;
    }
    this.stateSubject.next({
      sectionId,
      levelId: null,
      subLevelId: null
    });
  }

  setLevel(levelId: string | number | null): void {
    const current = this.stateSubject.getValue();
    if (current.levelId === levelId) {
      return;
    }
    this.stateSubject.next({
      sectionId: current.sectionId,
      levelId,
      subLevelId: null
    });
  }

  setSubLevel(subLevelId: string | number | null): void {
    const current = this.stateSubject.getValue();
    if (current.subLevelId === subLevelId) {
      return;
    }
    this.stateSubject.next({
      sectionId: current.sectionId,
      levelId: current.levelId,
      subLevelId
    });
  }

  getSelection(): StructureSelectionState {
    return this.stateSubject.getValue();
  }

  section$(): Observable<string | number | null> {
    return this.state$.pipe(map(state => state.sectionId));
  }

  level$(): Observable<string | number | null> {
    return this.state$.pipe(map(state => state.levelId));
  }

  subLevel$(): Observable<string | number | null> {
    return this.state$.pipe(map(state => state.subLevelId));
  }

  reset(): void {
    this.stateSubject.next(this.initialState);
  }
}

