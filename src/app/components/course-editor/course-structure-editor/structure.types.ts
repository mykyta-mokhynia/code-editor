import type {
  CourseSectionStructure, CourseLevelStructure, CourseSectionTranslation, SubLevelEditorData, SubLevelLangData
} from '../course-editor.component';

export interface SectionState extends CourseSectionStructure {
  tempId: string;
  levels: LevelState[];
  translations: CourseSectionTranslation[];
}

export interface SubLevelState extends Omit<SubLevelEditorData, 'subLevelLangs'> {
  tempId: string;
  translations: SubLevelLangData[];
  subLevelLangs?: SubLevelLangData[];
  hasTask?: boolean; // Флаг для отключения task и code
}

export interface LevelState extends CourseLevelStructure {
  tempId: string;
  isActive?: boolean;
  subLevels?: SubLevelState[];
}

export type ValidationProblem = {
  type: 'section' | 'level' | 'sublevel';
  sectionTitle: string;
  levelTitle?: string;
  subLevelTitle?: string;
  issues: string[];
};
