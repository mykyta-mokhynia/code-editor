import type { CourseLevelStructure, CourseLangData, CourseSectionStructure, CourseSectionTranslation, SubLevelLangData } from '../course-editor.component';
import type { LevelState, SectionState, SubLevelState } from './structure.types';

type LessonInput = Omit<SubLevelState, 'tempId' | 'translations'> & {
  tempId?: string;
  translations?: SubLevelLangData[];
  includeTask?: boolean;
};

type LevelInput = CourseLevelStructure & { isActive?: boolean; subLevels?: LessonInput[] };

export class CourseStructure {
  constructor(readonly languages: CourseLangData[], readonly activeLanguageId: number | null) {}

  serialize(sections: SectionState[]) {
    return sections.map(section => ({
      id: section.id,
      orderNum: section.orderNum,
      title: section.title,
      collapsed: section.collapsed ?? false,
      levels: section.levels.map(level => ({
        id: level.id,
        orderNum: level.orderNum,
        title: level.title,
        tempId: level.tempId,
        isActive: level.isActive !== false,
        translations: level.translations,
        subLevels: level.subLevels?.map(subLevel => ({
          id: subLevel.id,
          orderNum: subLevel.orderNum,
          tempId: subLevel.tempId,
          translations: subLevel.translations,
          codingLangIds: subLevel.codingLangIds || [],
          hasCodeEditor: subLevel.hasCodeEditor || false,
          hasTask: typeof subLevel.hasTask === 'boolean' ? subLevel.hasTask : true, // Сохраняем реальное значение, по умолчанию true только если undefined
          taskValidationRules: subLevel.taskValidationRules,
          codeEditorData: subLevel.codeEditorData || null
        }))
      })),
      tempId: section.tempId,
      translations: this.syncTranslations(section.translations, section.title)
    }));
  }

  normalizeSubLevelState(subLevel: LessonInput): SubLevelState {
    const translations: SubLevelLangData[] = (subLevel.translations ?? subLevel.subLevelLangs ?? []).map((t: SubLevelLangData) => ({ ...t }));
    const codingLangIds: number[] = Array.isArray(subLevel.codingLangIds) ? [...subLevel.codingLangIds] : [];
    const hasCodeEditor: boolean =
      typeof subLevel.hasCodeEditor === 'boolean'
        ? subLevel.hasCodeEditor
        : (Array.isArray(subLevel.codeEditorData) && subLevel.codeEditorData.length > 0);
    // Маппим includeTask -> hasTask, если includeTask есть, используем его, иначе hasTask, иначе по умолчанию true
    // Важно: проверяем hasTask в первую очередь, так как он уже может быть правильно установлен из includeTask
    const hasTask: boolean = typeof subLevel.hasTask === 'boolean'
      ? subLevel.hasTask
      : (typeof subLevel.includeTask === 'boolean' ? subLevel.includeTask : true);

    return {
      id: subLevel.id,
      tempId: subLevel.tempId ?? this.generateId('sublevel'),
      orderNum: subLevel.orderNum,
      translations,
      subLevelLangs: translations,
      codingLangIds,
      hasCodeEditor,
      hasTask,
      taskValidationRules: subLevel.taskValidationRules,
      codeEditorData: subLevel.codeEditorData || null
    };
  }

  cloneSections(sections: CourseSectionStructure[]): SectionState[] {
    return sections.map(section => {
      const cloned: SectionState = {
        id: section.id,
        tempId: section.tempId ?? this.generateId('section'),
        orderNum: section.orderNum,
        title: section.title,
        collapsed: section.collapsed ?? false,
        levels: (section.levels ?? []).map((level: LevelInput) => {
          const levelState: LevelState = {
            id: level.id,
            tempId: level.tempId ?? this.generateId('level'),
            orderNum: level.orderNum,
            title: level.title || `Level ${level.orderNum}`,
            translations: level.translations?.map(t => ({ ...t })) ?? [],
            isActive: level.isActive !== false,
            subLevels: level.subLevels?.map((subLevel: LessonInput) => this.normalizeSubLevelState(subLevel))
          };
          return levelState;
        }),
        translations: this.syncTranslations(section.translations, section.title)
      };
      this.normalizeLevels(cloned);
      return cloned;
    });
  }

  syncTranslations(translations: CourseSectionTranslation[] = [], fallbackTitle?: string): CourseSectionTranslation[] {
    if (!this.languages?.length) {
      return translations.map(t => ({ ...t }));
    }

    const map = new Map<number, string>();
    translations.forEach(t => map.set(t['langId'], t['title']));

    const primaryId = this.languages[0]?.langId;

    return this.languages.map(lang => ({
      langId: lang.langId,
      title: map.get(lang.langId) ?? (lang.langId === primaryId ? fallbackTitle ?? '' : '')
    }));
  }

  normalizeLevels(section: SectionState): void {
    section.levels.forEach((lvl, index) => {
      lvl.orderNum = index + 1;
      const currentTitle = lvl.title || lvl.translations?.find(t => t.langId === this.activeLanguageId)?.title;
      if (!currentTitle || currentTitle.trim().length === 0 || /^Level\s+\d+$/i.test(currentTitle)) {
        lvl.title = `Level ${lvl.orderNum}`;
        // Также обновляем primary translation
        if (lvl.translations && lvl.translations.length > 0) {
          const primaryTranslation = lvl.translations.find(t => t['langId'] === this.languages[0]?.['langId']);
          if (primaryTranslation) {
            primaryTranslation['title'] = `Level ${lvl.orderNum}`;
          }
        }
      }
      if (lvl.subLevels) {
        this.normalizeSubLevels(lvl);
      }
    });
  }

  normalizeSubLevels(level: LevelState): void {
    if (!level.subLevels) return;
    level.subLevels.forEach((subLvl, index) => {
      subLvl.orderNum = index + 1;
    });
  }

  generateId(prefix: 'section' | 'level' | 'sublevel'): string {
    return `${prefix}-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;
  }
}
