import { Injectable } from '@angular/core';
import { BehaviorSubject, Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { SubLevelEditorData, SubLevelLangData } from 'src/app/components/course-editor/course-editor.component';

export interface SubLevelLanguageState {
  key: string | number;
  activeLangId: number | null;
  languages: SubLevelLangData[];
}

@Injectable({
  providedIn: 'root'
})
export class SubLevelLanguageStateService {
  private stateMap = new Map<string | number, BehaviorSubject<SubLevelLanguageState>>();
  private readonly defaultLangId = 1;

  /**
   * Регистрирует sub-level и возвращает observable для его состояния
   */
  register$(subLevel: SubLevelEditorData): Observable<SubLevelLanguageState> {
    const subject = this.ensureState(subLevel);
    return subject.asObservable();
  }

  /**
   * Синхронно возвращает текущий state (создаёт, если нужно)
   */
  getSnapshot(subLevel: SubLevelEditorData): SubLevelLanguageState {
    return this.ensureState(subLevel).getValue();
  }

  /**
   * Возвращает observable только для активного языка
   */
  activeLanguage$(subLevel: SubLevelEditorData): Observable<SubLevelLangData | null> {
    return this.register$(subLevel).pipe(
      map(state => state.languages.find(lang => lang.langId === state.activeLangId) ?? null)
    );
  }

  /**
   * Устанавливает активный язык
   */
  setActiveLanguage(subLevel: SubLevelEditorData, langId: number): void {
    const subject = this.ensureState(subLevel);
    const current = subject.getValue();
    if (current.activeLangId === langId) {
      return;
    }

    const next: SubLevelLanguageState = {
      ...current,
      activeLangId: langId
    };
    subject.next(next);
    this.syncSubLevel(subLevel, next.languages);
  }

  /**
   * Обновляет контент конкретного языка
   */
  updateLanguageContent(
    subLevel: SubLevelEditorData,
    langId: number,
    patch: Partial<SubLevelLangData>
  ): void {
    const subject = this.ensureState(subLevel);
    const current = subject.getValue();
    const languages = current.languages.map(lang =>
      lang.langId === langId ? { ...lang, ...patch } : lang
    );

    const next: SubLevelLanguageState = {
      ...current,
      languages
    };
    subject.next(next);
    this.syncSubLevel(subLevel, languages);
  }

  /**
   * Полностью перезаписывает языковые данные
   */
  setLanguages(subLevel: SubLevelEditorData, langs: SubLevelLangData[]): void {
    const subject = this.ensureState(subLevel);
    const activeLangId = this.resolveActiveLang(langs, subject.getValue().activeLangId);
    const next: SubLevelLanguageState = {
      key: subject.getValue().key,
      activeLangId,
      languages: this.cloneLangs(langs)
    };
    subject.next(next);
    this.syncSubLevel(subLevel, next.languages);
  }

  /**
   * Возвращает копию языковых данных
   */
  getLanguages(subLevel: SubLevelEditorData): SubLevelLangData[] {
    return this.cloneLangs(this.ensureState(subLevel).getValue().languages);
  }

  /**
   * Удаляет state конкретного sub-level (например, при удалении)
   */
  clear(subLevel: SubLevelEditorData): void {
    const key = this.getKey(subLevel);
    if (key !== null) {
      this.stateMap.delete(key);
    }
  }

  /**
   * Полностью сбрасывает сервис
   */
  reset(): void {
    this.stateMap.clear();
  }

  // --------- private helpers ---------

  private ensureState(subLevel: SubLevelEditorData): BehaviorSubject<SubLevelLanguageState> {
    const key = this.getKey(subLevel);
    if (key === null) {
      throw new Error('SubLevel must have id or tempId to use SubLevelLanguageStateService');
    }

    const existing = this.stateMap.get(key);
    if (existing) {
      return existing;
    }

    const languages = this.cloneLangs(subLevel.subLevelLangs ?? []);
    const activeLangId = this.resolveActiveLang(languages, null);
    const initialState: SubLevelLanguageState = {
      key,
      activeLangId,
      languages
    };

    const subject = new BehaviorSubject<SubLevelLanguageState>(initialState);
    this.stateMap.set(key, subject);
    this.syncSubLevel(subLevel, languages);
    return subject;
  }

  private resolveActiveLang(
    languages: SubLevelLangData[],
    fallback: number | null
  ): number | null {
    if (!languages.length) {
      return fallback ?? null;
    }
    if (fallback && languages.some(lang => lang.langId === fallback)) {
      return fallback;
    }
    return languages[0]?.langId ?? this.defaultLangId ?? null;
  }

  private syncSubLevel(subLevel: SubLevelEditorData, languages: SubLevelLangData[]): void {
    subLevel.subLevelLangs = this.cloneLangs(languages);
  }

  private cloneLangs(langs: SubLevelLangData[]): SubLevelLangData[] {
    return Array.isArray(langs) ? langs.map(lang => ({ ...lang })) : [];
  }

  private getKey(subLevel: SubLevelEditorData): string | number | null {
    return subLevel.id ?? (subLevel as any)?.tempId ?? null;
  }
}

