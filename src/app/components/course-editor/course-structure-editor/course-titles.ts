import type { LevelState, SectionState, SubLevelState } from './structure.types';

export class CourseTitles {
  constructor(private readonly activeLanguageId: number | undefined) {}

  getLanguageName(langId: number): string {
    if (langId === 1) return 'English';
    if (langId === 2) return 'French';
    return `Language ${langId}`;
  }

  getSectionTitle(section: SectionState): string {
    const currentLangId = this.activeLanguageId;
    if (currentLangId === undefined) {
      return section.title;
    }
    const translated = section.translations.find(t => t['langId'] === currentLangId)?.['title'];
    return translated && translated.trim().length > 0 ? translated : section.title;
  }

  getLevelTitle(level: LevelState): string {
    const currentLangId = this.activeLanguageId;
    if (currentLangId !== undefined && level.translations) {
      const translation = level.translations.find(t => t['langId'] === currentLangId);
      if (translation?.['title'] && translation['title'].trim().length > 0) {
        return translation['title'];
      }
    }
    return level.title && level.title.trim().length > 0 ? level.title : `Level ${level.orderNum}`;
  }

  getSubLevelTitle(subLevel: SubLevelState): string {
    const currentLangId = this.activeLanguageId;
    if (currentLangId === undefined) {
      return subLevel.translations[0]?.title || `Sub-Level ${subLevel.orderNum}`;
    }
    const translated = subLevel.translations.find(t => t.langId === currentLangId)?.title;
    return translated && translated.trim().length > 0 ? translated : (subLevel.translations[0]?.title || `Sub-Level ${subLevel.orderNum}`);
  }
}
