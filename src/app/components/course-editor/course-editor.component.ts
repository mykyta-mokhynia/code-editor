import { Component, Input, Output, EventEmitter, OnInit, OnChanges, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatDialog } from '@angular/material/dialog';
import { CourseBasicInfoComponent } from './course-basic-info/course-basic-info.component';
import { CourseStructureEditorComponent } from './course-structure-editor/course-structure-editor.component';
import { DialogAlertConfirmComponent } from '../dialog-alert-confirm/dialog-alert-confirm.component';
import { Course } from 'node/src/models/tables/course/course';
import { CourseLang } from 'node/src/models/tables/course/course_lang';
import { SectionLang } from 'node/src/models/tables/section/section_lang';
import { Level } from 'node/src/models/tables/level/level';
import { SubLevelTask } from 'node/src/models/tables/sub-level/sub_level_task';
import { SubLevelComplete } from 'node/src/types';
import { Stroke } from 'src/app/types';
import { AllLangAvailableData } from 'node/src/models/business/coding_languages';

// Расширенный тип для CourseLang с isActive
export interface CourseLangData extends Omit<CourseLang, 'id' | 'courseId'> {
  isActive?: boolean;
}

// Используем SectionLang для переводов секций
export type CourseSectionTranslation = Omit<SectionLang, 'id' | 'sectionId'>;

export interface CourseEditorData extends Omit<Course, 'id' | 'adminId' | 'levelCount' | 'levelsCountAdmin' | 'createdAt'> {
  courseLangs: CourseLangData[];
  structure: CourseSectionStructure[];
  levels?: LevelEditorData[];
}

export interface CourseSectionStructure {
  id?: number;
  tempId?: string;
  orderNum: number;
  title: string;
  collapsed?: boolean;
  levels: CourseLevelStructure[];
  translations: CourseSectionTranslation[];
}

// Расширенный тип для Level с tempId для работы в редакторе
export interface CourseLevelStructure extends Omit<Level, 'id' | 'sectionId' | 'isActive'> {
  id?: number;
  tempId?: string;
  title?: string; // Основное название (из primary языка)
  translations?: { langId: number; title: string }[];
}

export interface LevelLangData {
  langId: number;
  section: string;
}

export interface LevelEditorData {
  id?: number;
  orderNum: number;
  title: string;
  levelLangs: LevelLangData[];
  subLevels?: SubLevelEditorData[];
}

export interface SubLevelLangData {
  langId: number;
  title: string;
  content: string;
  task: string;
}

export interface TaskValidationRules {
  strictMode: boolean;
  caseSensitive: boolean;
  ignoreWhitespace: boolean;
  ignoreComments: boolean;
  allowPunctuationVariance: boolean;
  validateHtmlStructure: boolean;
  enableIntentValidation: boolean; // Phase 3-4
  enableStyleValidation: boolean;  // Phase 6
}

export function createDefaultTaskValidationRules(): TaskValidationRules {
  return {
    strictMode: true,
    caseSensitive: false,
    ignoreWhitespace: true,
    ignoreComments: false,
    allowPunctuationVariance: false,
    validateHtmlStructure: false,
    enableIntentValidation: true,
    enableStyleValidation: true
  };
}

export interface SubLevelEditorData {
  id?: number;
  orderNum: number;
  subLevelLangs: SubLevelLangData[];
  codingLangIds: number[];
  hasCodeEditor: boolean;
  hasTask?: boolean; // Флаг для отключения task и code
  codeEditorData?: any;
  taskValidationRules?: TaskValidationRules;
}

export interface SubLevelTaskDraft {
  codingLangId: number;
  langId: number;
  userStrokes: Stroke[];
  correctStrokes: Stroke[];
  availableBlocks: AllLangAvailableData[];
  validationRules: TaskValidationRules;
  userStrokesLocked?: boolean;
}

/**
 * Формирует все данные для sub-level редактора из оригинальных данных SubLevelComplete
 * КРИТИЧНО: Работает с оригинальными данными по ссылке, не копирует массивы
 * Это единая точка формирования всех данных для sub-level редактора
 * 
 * @param subLevelComplete - Оригинальные данные sub-level из бэка со всеми переводами и задачами
 * @returns SubLevelEditorData - Данные для редактора sub-level
 */
export function buildSubLevelEditorData(subLevelComplete: SubLevelComplete): SubLevelEditorData {
  const instructionsMap = buildTaskInstructionsMap(subLevelComplete.subLevelTasks);

  const subLevelLangs: SubLevelLangData[] = subLevelComplete.subLevelLangs.map(
    (lang: { langId: number; title: string | null; content: string | null }) => ({
      langId: lang.langId,
      title: lang.title ?? '',
      content: lang.content ?? '',
      task: instructionsMap.get(lang.langId) ?? ''
    })
  );

  const codingLangIds: number[] = Array.from(
    new Set(subLevelComplete.subLevelTasks.map((task: { codingLangId: number }) => task.codingLangId))
  );

  const hasCodeEditor = subLevelComplete.subLevelTasks.length > 0;
  const sharedValidationRules = subLevelComplete.subLevelTasks[0]?.validationRules ?? null;

  const hasTaskValue = typeof subLevelComplete.subLevel.includeTask === 'boolean'
    ? subLevelComplete.subLevel.includeTask
    : true; // Маппим includeTask -> hasTask (сохраняем реальное значение, по умолчанию true если не определено)

  return {
    id: subLevelComplete.subLevel.id,
    orderNum: subLevelComplete.subLevel.orderNum,
    subLevelLangs,
    codingLangIds,
    hasCodeEditor,
    hasTask: hasTaskValue,
    codeEditorData: subLevelComplete.subLevelTasks,
    taskValidationRules: normalizeTaskValidationRules(sharedValidationRules)
  };
}

function normalizeTaskValidationRules(raw: unknown): TaskValidationRules {
  const defaults = createDefaultTaskValidationRules();
  const source = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  return {
    strictMode: getBoolean(source['strictMode'], defaults.strictMode),
    caseSensitive: getBoolean(source['caseSensitive'], defaults.caseSensitive),
    ignoreWhitespace: getBoolean(source['ignoreWhitespace'], defaults.ignoreWhitespace),
    ignoreComments: getBoolean(source['ignoreComments'], defaults.ignoreComments),
    allowPunctuationVariance: getBoolean(source['allowPunctuationVariance'], defaults.allowPunctuationVariance),
    validateHtmlStructure: getBoolean(source['validateHtmlStructure'], defaults.validateHtmlStructure),
    enableIntentValidation: getBoolean(source['enableIntentValidation'], defaults.enableIntentValidation),
    enableStyleValidation: getBoolean(source['enableStyleValidation'], defaults.enableStyleValidation)
  };
}

function getBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function buildTaskInstructionsMap(tasks: SubLevelTask[] = []): Map<number, string> {
  const map = new Map<number, string>();
  tasks.forEach(task => {
    const langId = typeof task?.langId === 'number' ? task.langId : null;
    if (langId === null) {
      return;
    }
    const instructions = extractTaskInstructions(task?.validationRules);
    if (instructions && !map.has(langId)) {
      map.set(langId, instructions);
    }
  });
  return map;
}

function extractTaskInstructions(raw: unknown): string | null {
  if (!raw) {
    return null;
  }
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return extractTaskInstructions(parsed);
    } catch {
      return null;
    }
  }
  if (typeof raw === 'object') {
    const value = (raw as Record<string, unknown>)['taskInstructions'];
    if (typeof value === 'string') {
      const trimmed = value.trim();
      return trimmed.length ? trimmed : '';
    }
  }
  return null;
}

@Component({
  selector: 'course-editor',
  templateUrl: './course-editor.component.html',
  styleUrls: ['./course-editor.component.scss'],
  standalone: true,
  imports: [CommonModule, CourseBasicInfoComponent, CourseStructureEditorComponent]
})
export class CourseEditorComponent implements OnInit, OnChanges {
  @Input() courseId?: number;
  @Input() mode: 'create' | 'edit' = 'create';
  @Input() initialData?: CourseEditorData | null;
  @Output() cancel = new EventEmitter<void>();
  @Output() save = new EventEmitter<CourseEditorData>();
  @Output() back = new EventEmitter<void>();
  @Output() stageChange = new EventEmitter<'basic-info' | 'structure'>();

  stage: 'basic-info' | 'structure' = 'basic-info';

  private updateStage(newStage: 'basic-info' | 'structure'): void {
    this.stage = newStage;
    this.stageChange.emit(newStage);
  }

  courseData: CourseEditorData = {
    coverImage: null,
    difficulty: null,
    isPublished: false,
    courseLangs: [],
    structure: [],
    levels: []
  };

  constructor(private dialog: MatDialog) {}

  ngOnInit(): void {
    if (this.initialData) {
      this.setInitialData(this.initialData);
    }
    this.updateStage('basic-info');
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['initialData'] && this.initialData) {
      this.setInitialData(this.initialData);
      this.updateStage('basic-info');
    }
    if (changes['mode'] && !changes['mode'].firstChange) {
      this.updateStage('basic-info');
    }
  }

  private setInitialData(data: CourseEditorData): void {
    const cloned: CourseEditorData = JSON.parse(JSON.stringify(data));
    cloned.structure = cloned.structure && cloned.structure.length
      ? this.sortStructure(cloned.structure, cloned.courseLangs)
      : this.convertLevelsToStructure(cloned.levels ?? [], cloned.courseLangs);
    this.courseData = cloned;
  }

  private sortStructure(structure: CourseSectionStructure[], langs: CourseLangData[]): CourseSectionStructure[] {
    return structure
      .map(section => ({
        ...section,
        levels: [...(section.levels ?? [])].sort((a, b) => a.orderNum - b.orderNum),
        translations: this.syncTranslations(section.translations, langs)
      }))
      .sort((a, b) => a.orderNum - b.orderNum);
  }

  private convertLevelsToStructure(levels: LevelEditorData[], langs: CourseLangData[]): CourseSectionStructure[] {
    const grouped = new Map<string, CourseSectionStructure>();

    levels.forEach(level => {
      const sectionTitle = level.levelLangs[0]?.section || 'Section';
      if (!grouped.has(sectionTitle)) {
        grouped.set(sectionTitle, {
          orderNum: grouped.size + 1,
          title: sectionTitle,
          levels: [],
          collapsed: false,
          tempId: `section-${Date.now()}-${Math.random()}`,
          translations: this.syncTranslations([], langs, sectionTitle)
        });
      }

      const section = grouped.get(sectionTitle)!;
      section.levels.push({
        orderNum: level.orderNum,
        title: level.title || `Level ${level.orderNum}`,
        id: level.id,
        tempId: level.id ? undefined : `level-${Date.now()}-${Math.random()}`
      });
    });

    return Array.from(grouped.values()).map((section, index) => ({
      ...section,
      orderNum: index + 1,
      levels: section.levels.sort((a, b) => a.orderNum - b.orderNum)
    }));
  }

  private syncTranslations(
    translations: CourseSectionTranslation[] = [],
    langs: CourseLangData[] = [],
    defaultTitle?: string
  ): CourseSectionTranslation[] {
    if (!langs.length) {
      return translations;
    }

    const map = new Map<number, string>();
    translations.forEach(t => map.set(t['langId'], t['title']));

    const primaryId = langs[0]?.langId;

    return langs.map(lang => ({
      langId: lang.langId,
      title: map.get(lang.langId) ?? (lang.langId === primaryId ? defaultTitle ?? '' : '')
    }));
  }

  onBasicInfoComplete(data: Partial<CourseEditorData>): void {
    this.courseData = {
      ...this.courseData,
      coverImage: data.coverImage ?? this.courseData.coverImage,
      difficulty: data.difficulty ?? this.courseData.difficulty,
      courseLangs: data.courseLangs ?? this.courseData.courseLangs,
      structure: this.courseData.structure ?? []
    };

    if (!this.courseData.structure.length) {
      this.courseData.structure = [
        {
          orderNum: 1,
          title: 'New Section',
          collapsed: false,
          levels: [],
          tempId: `section-${Date.now()}-${Math.random()}`,
          translations: this.syncTranslations([], this.courseData.courseLangs, 'New Section')
        }
      ];
    } else {
      this.courseData.structure = this.sortStructure(this.courseData.structure, this.courseData.courseLangs);
    }

    this.updateStage('structure');
  }

  onStructureChange(structure: CourseSectionStructure[]): void {
    this.courseData.structure = JSON.parse(JSON.stringify(structure));
  }

  onStructureSave(): void {
    this.save.emit(this.courseData);
  }

  onStructureCancel(): void {
    // Возвращаемся из structure в basic-info
    this.updateStage('basic-info');
  }

  onBasicInfoCancel(): void {
    // Если мы на basic-info, возвращаемся на список курсов (в admin)
    this.openCancelDialog();
  }

  onCancel(): void {
    if (this.stage === 'structure') {
      // Возвращаемся из structure в basic-info
      this.updateStage('basic-info');
    } else {
      // Возвращаемся из editor на список курсов
      this.openCancelDialog();
    }
  }

  goBackFromStructure(): void {
    // Явный возврат из structure в basic-info
    this.updateStage('basic-info');
  }

  private openCancelDialog(): void {
    const dialogRef = this.dialog.open(DialogAlertConfirmComponent, {
      width: 'min(460px, 92vw)',
      panelClass: 'custom-dialog-container',
      data: {
        title: 'Discard changes?',
        message: 'Are you sure you want to cancel? All unsaved changes will be lost.',
        confirmText: 'Discard',
        cancelText: 'Keep editing',
        showCancel: true,
        confirmColor: 'warn'
      }
    });

    dialogRef.afterClosed().subscribe((confirmed: boolean) => {
      if (confirmed) {
        this.cancel.emit();
      }
    });
  }
}

