import { Component, Input, Output, EventEmitter, OnChanges, SimpleChanges, ViewChild, ChangeDetectorRef, ElementRef, CUSTOM_ELEMENTS_SCHEMA, AfterViewInit, OnInit, OnDestroy, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { CdkDragDrop, DragDropModule, moveItemInArray } from '@angular/cdk/drag-drop';
import { CourseLangData, CourseSectionStructure, CourseLevelStructure, CourseSectionTranslation, SubLevelEditorData, SubLevelLangData } from '../course-editor.component';
import { ContentComponent } from '../../content/content.component';
import { SubLevelCodeStepComponent } from '../sublevel-editor/sublevel-code-step/sublevel-code-step.component';
import { SubLevelTaskStepComponent } from '../sublevel-editor/sublevel-task-step/sublevel-task-step.component';
import { CourseStructureSelectionService } from 'src/app/services/course-editor-services/course-structure-selection.service';
import { SubLevelWorkspaceStateService } from 'src/app/services/course-editor-services/sublevel-workspace-state.service';
import { Subscription, firstValueFrom } from 'rxjs';
import { take } from 'rxjs/operators';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { ValidationProblemsDialogComponent } from '../validation-problems-dialog/validation-problems-dialog.component';
import { ImportSubLevelDialogComponent, ImportSubLevelDialogData, ImportOption } from '../import-sublevel-dialog/import-sublevel-dialog.component';
import { HttpClient } from '@angular/common/http';
import { connLink, presentSnackBar } from 'src/global';
import { SnackBarColor } from 'src/app/types/enums/snackbar-color.enum';

interface SectionState extends CourseSectionStructure {
  tempId: string;
  levels: LevelState[];
  translations: CourseSectionTranslation[];
}

interface SubLevelState extends Omit<SubLevelEditorData, 'subLevelLangs'> {
  tempId: string;
  translations: SubLevelLangData[];
  subLevelLangs?: SubLevelLangData[];
  hasTask?: boolean; // Флаг для отключения task и code
}

interface LevelState extends CourseLevelStructure {
  tempId: string;
  isActive?: boolean;
  subLevels?: SubLevelState[];
}

type ValidationProblem = {
  type: 'section' | 'level' | 'sublevel';
  sectionTitle: string;
  levelTitle?: string;
  subLevelTitle?: string;
  issues: string[];
};

@Component({
  selector: 'course-structure-editor',
  standalone: true,
  imports: [CommonModule, FormsModule, DragDropModule, ContentComponent, SubLevelTaskStepComponent, SubLevelCodeStepComponent],
  templateUrl: './course-structure-editor.component.html',
  styleUrls: ['./course-structure-editor.component.scss'],
  schemas: [CUSTOM_ELEMENTS_SCHEMA]
})
export class CourseStructureEditorComponent implements OnInit, OnChanges, AfterViewInit, OnDestroy {
  @Input() sections: CourseSectionStructure[] = [];
  @Input() languages: CourseLangData[] = [];
  @Output() sectionsChange = new EventEmitter<CourseSectionStructure[]>();
  @Output() save = new EventEmitter<void>();
  @Output() cancel = new EventEmitter<void>();
  @Output() back = new EventEmitter<void>();
  @Output() continueToTask = new EventEmitter<string | number>();

  sectionsState: SectionState[] = [];
  selectedSectionId: string | number | null = null;
  selectedLevelId: string | number | null = null;
  selectedSubLevelId: string | number | null = null;
  activeLanguageId: number | null = null;
  @ViewChild('contentEditor') contentEditor?: ContentComponent;
  @ViewChild('workspaceSwiper') workspaceSwiper?: ElementRef;
  currentWorkspaceMode: 'content' | 'task' | 'editor' = 'content';
  codeWorkspaceKey: string = ''; // Ключ для принудительного пересоздания компонента code-workspace
  editingSectionId: string | number | null = null;
  editingLevelId: string | number | null = null;
  editingSubLevelId: string | number | null = null;
  searchQuery: string = '';
  expandedSections: { [key: string]: boolean } = {};
  expandedLevels: { [key: string]: boolean } = {};
  sectionDrag = false;
  levelDrag = false;
  isMobileLayout = false;
  sideNavCollapsed = false;
  private isTogglingLevel: { [key: string]: boolean } = {}; // Предотвращение двойного клика

  readonly getSectionIdentifier = (section: SectionState): string | number => section.id ?? section.tempId;
  readonly getLevelIdentifier = (level: LevelState): string | number => level.id ?? level.tempId;
  readonly getSubLevelIdentifier = (subLevel: SubLevelState): string | number => subLevel.id ?? subLevel.tempId;
  
  // Геттер для проверки развернутости level
  isLevelExpanded(level: LevelState): boolean {
    const levelId = String(this.getLevelIdentifier(level));
    return this.expandedLevels[levelId] === true;
  }
  
  // Геттер для проверки развернутости section
  isSectionExpanded(section: SectionState): boolean {
    const sectionId = String(this.getSectionIdentifier(section));
    return this.expandedSections[sectionId] === true;
  }
  readonly trackSection = (_: number, section: SectionState): string | number => section.id ?? section.tempId;
  readonly trackLevel = (_: number, level: LevelState): string | number => level.id ?? level.tempId;
  readonly trackSubLevel = (_: number, subLevel: SubLevelState): string | number => subLevel.id ?? subLevel.tempId;
  readonly trackBySection = this.trackSection;
  readonly trackByLevel = this.trackLevel;
  readonly trackBySubLevel = this.trackSubLevel;

  showSectionDialog = false;
  sectionDraft: CourseSectionTranslation[] = [];
  editingSection: SectionState | null = null;
  showLevelDialog = false;
  levelDraft: { langId: number; title: string }[] = [];
  currentSectionForLevel: SectionState | null = null;
  editingLevel: LevelState | null = null;
  showSubLevelDialog = false;
  subLevelDraft: SubLevelLangData[] = [];
  subLevelDraftHasTask: boolean = true; // Флаг для галочки в диалоге
  currentLevelForSubLevel: LevelState | null = null;
  editingSubLevel: SubLevelState | null = null;
  currentLangTab: number = 1;
  private selectionSub?: Subscription;
  private validationCache = new Map<string | number, { hasIssues: boolean; issues: string[] }>();

  constructor(
    private cdr: ChangeDetectorRef,
    private selectionService: CourseStructureSelectionService,
    private workspaceStateService: SubLevelWorkspaceStateService,
    private dialog: MatDialog,
    private http: HttpClient,
    private snackBar: MatSnackBar
  ) {}

  ngOnInit(): void {
    this.updateResponsiveLayout();
    this.selectionSub = this.selectionService.state$.subscribe(state => {
      const previousSubLevelId = this.selectedSubLevelId;
      this.selectedSectionId = state.sectionId;
      this.selectedLevelId = state.levelId;
      this.selectedSubLevelId = state.subLevelId;
      if (state.subLevelId && state.subLevelId !== previousSubLevelId) {
        this.codeWorkspaceKey = `${state.subLevelId}-${Date.now()}`;
        this.refreshContentEditor();
      }
      if (!state.subLevelId) {
        this.codeWorkspaceKey = '';
      }
      this.cdr.markForCheck();
    });
  }

  @HostListener('window:resize')
  onWindowResize(): void {
    this.updateResponsiveLayout();
  }

  toggleSideNav(): void {
    if (!this.isMobileLayout) {
      return;
    }
    this.sideNavCollapsed = !this.sideNavCollapsed;
  }

  closeSideNav(): void {
    if (!this.isMobileLayout) {
      return;
    }
    this.sideNavCollapsed = true;
  }

  openSideNav(): void {
    if (!this.isMobileLayout) {
      return;
    }
    this.sideNavCollapsed = false;
  }

  private updateResponsiveLayout(): void {
    if (typeof window === 'undefined') {
      return;
    }
    const wasMobile = this.isMobileLayout;
    this.isMobileLayout = window.innerWidth <= 1024;
    if (this.isMobileLayout && !wasMobile) {
      this.sideNavCollapsed = this.selectedSubLevelId !== null;
    } else if (!this.isMobileLayout) {
      this.sideNavCollapsed = false;
    }
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['languages'] && this.languages?.length && (this.activeLanguageId === null || !this.languages.some(lang => lang.langId === this.activeLanguageId))) {
      this.activeLanguageId = this.languages[0].langId;
    }

    if (changes['sections'] || changes['languages']) {
      this.sectionsState = this.cloneSections(this.sections);
      if (this.searchQuery) {
        this.updateExpandedSectionsForSearch();
      }
      this.ensureSelectionState();
      // Выполняем единоразовую проверку при загрузке
      setTimeout(() => this.validateAllLevels(), 0);
    }
  }

  setActiveLanguage(langId: number): void {
    // Сохраняем контент текущего языка перед переключением
    if (this.selectedSubLevelId && this.contentEditor) {
      const currentContent = this.contentEditor.getCurrentContent();
      if (currentContent) {
        this.onContentChange(currentContent);
      }
    }

    // Сохраняем переводы level при переключении языка
    if (this.selectedLevelId) {
      const level = this.getSelectedLevel();
      if (level) {
        this.saveLevelTranslations(level);
      }
    }

    // Переключаем язык
    this.activeLanguageId = langId;
    
    // Обновляем контент редактора после переключения языка
    if (this.selectedSubLevelId && this.contentEditor) {
      setTimeout(() => {
        const newContent = this.getSelectedSubLevelContent();
        if (newContent !== null) {
          this.contentEditor.setContent(newContent);
        }
      }, 0);
    }
  }

  getEnglishLanguage(): CourseLangData | undefined {
    return this.languages?.find(lang => lang.langId === 1);
  }

  getFrenchLanguage(): CourseLangData | undefined {
    return this.languages?.find(lang => lang.langId === 2);
  }

  hasEnglishAndFrench(): boolean {
    return !!(this.getEnglishLanguage() && this.getFrenchLanguage());
  }

  get canImportFromEnglish(): boolean {
    return !!(this.selectedSubLevelId && this.activeLanguageId === 2 && this.hasEnglishAndFrench());
  }

  getLanguageCode(langId: number): string {
    if (langId === 1) return 'EN';
    if (langId === 2) return 'FR';
    return `Lang ${langId}`;
  }

  openSectionDialog(section?: SectionState): void {
    this.editingSection = section || null;
    
    if (section) {
      // Edit mode - load existing translations
      this.sectionDraft = this.languages.map(lang => {
        const translation = section.translations.find(t => t['langId'] === lang['langId']);
        return {
          langId: lang['langId'],
          title: translation?.['title'] || (lang['langId'] === this.languages[0]?.['langId'] ? section.title : '')
        };
      });
    } else {
      // Add mode - create new
      this.sectionDraft = this.languages.map((lang, index) => ({
        langId: lang.langId,
        title: index === 0 ? `Section ${this.sectionsState.length + 1}` : ''
      }));
    }
    
    this.currentLangTab = this.languages[0]?.langId ?? 1;
    this.showSectionDialog = true;
  }

  closeSectionDialog(): void {
    this.showSectionDialog = false;
    this.sectionDraft = [];
    this.editingSection = null;
  }

  saveSectionDialog(): void {
    if (!this.sectionDraft.length) {
      this.closeSectionDialog();
      return;
    }

    const primaryLangId = this.languages[0]?.langId;
    const primaryTitle = this.sectionDraft.find(t => t['langId'] === primaryLangId)?.['title'].trim();

    if (!primaryTitle) {
      this.showInfoDialog('Validation', 'Please provide a section name for the primary language.');
      return;
    }

    if (this.editingSection) {
      // Edit mode - проверяем, изменилось ли название
      const oldTitle = this.editingSection.title || '';
      const newTranslations = this.syncTranslations(this.sectionDraft, primaryTitle);
      
      // Проверяем, изменились ли переводы
      const translationsChanged = JSON.stringify(this.editingSection.translations) !== JSON.stringify(newTranslations);
      
      if (primaryTitle === oldTitle && !translationsChanged) {
        // Ничего не изменилось, просто закрываем диалог
        this.closeSectionDialog();
        return;
      }
      
      // Что-то изменилось, обновляем
      this.editingSection.title = primaryTitle;
      this.editingSection.translations = newTranslations;
      this.updateSectionValidation(this.editingSection);
      this.emitChange();
      this.closeSectionDialog();
    } else {
      // Add mode
      const order = this.sectionsState.length + 1;
      const section: SectionState = {
        tempId: this.generateId('section'),
        id: undefined,
        orderNum: order,
        title: primaryTitle,
        collapsed: false,
        levels: [],
        translations: this.syncTranslations(this.sectionDraft, primaryTitle)
      };

      this.sectionsState.push(section);
      this.updateSectionValidation(section);
      this.selectionService.setSection(section.tempId);
      this.expandedSections = {
        ...this.expandedSections,
        [String(section.tempId)]: true
      };
      this.emitChange();
      this.closeSectionDialog();
    }
  }

  getCurrentSectionLangData(): CourseSectionTranslation | undefined {
    return this.sectionDraft.find(l => l['langId'] === this.currentLangTab);
  }

  addSection(): void {
    if (!this.languages.length) {
      const fallback: CourseSectionTranslation[] = [{ langId: 1, title: `Section ${this.sectionsState.length + 1}` }];
      this.sectionDraft = fallback;
      this.saveSectionDialog();
      return;
    }
    this.openSectionDialog();
  }

  openLevelDialog(section: SectionState, level?: LevelState, event?: Event): void {
    if (event) {
      event.stopPropagation();
    }
    this.currentSectionForLevel = section;
    this.editingLevel = level || null;
    
    if (level) {
      // Edit mode - load existing translations
      this.levelDraft = this.languages.map(lang => {
        const translation = level.translations?.find(t => t['langId'] === lang['langId']);
        return {
          langId: lang['langId'],
          title: translation?.['title'] || level.title || ''
        };
      });
    } else {
      // Add mode - create new
      this.levelDraft = this.languages.map((lang, index) => ({
        langId: lang.langId,
        title: index === 0 ? `Level ${section.levels.length + 1}` : ''
      }));
    }
    
    this.currentLangTab = this.languages[0]?.langId ?? 1;
    this.showLevelDialog = true;
  }

  closeLevelDialog(): void {
    this.showLevelDialog = false;
    this.levelDraft = [];
    this.currentSectionForLevel = null;
    this.editingLevel = null;
  }

  saveLevelDialog(): void {
    if (!this.levelDraft.length || !this.currentSectionForLevel) {
      this.closeLevelDialog();
      return;
    }

    const primaryLangId = this.languages[0]?.langId;
    const primaryTitle = this.levelDraft.find(t => t.langId === primaryLangId)?.title.trim();

    if (!primaryTitle) {
      this.showInfoDialog('Validation', 'Please provide a level name for the primary language.');
      return;
    }

    if (this.editingLevel) {
      // Edit mode - сохраняем все переводы
      this.editingLevel.title = primaryTitle;
      this.editingLevel.translations = this.levelDraft.map(d => ({
        langId: d.langId,
        title: d.title.trim() || primaryTitle
      }));
      this.updateLevelValidation(this.editingLevel, this.currentSectionForLevel);
      this.emitChange();
      this.closeLevelDialog();
    } else {
      // Add mode
      const newLevel: LevelState = {
        tempId: this.generateId('level'),
        id: undefined,
        orderNum: this.currentSectionForLevel.levels.length + 1,
        title: primaryTitle,
        isActive: true,
        translations: this.levelDraft.map(d => ({
          langId: d.langId,
          title: d.title.trim() || primaryTitle
        }))
      };

      this.currentSectionForLevel.levels.push(newLevel);
      this.normalizeLevels(this.currentSectionForLevel);
      this.updateLevelValidation(newLevel, this.currentSectionForLevel);
      this.emitChange();
      this.closeLevelDialog();
    }
  }

  switchLanguageTab(langId: number): void {
    this.currentLangTab = langId;
  }

  getCurrentLangData(): { langId: number; title: string } | undefined {
    return this.levelDraft.find(l => l.langId === this.currentLangTab);
  }

  getLanguageName(langId: number): string {
    if (langId === 1) return 'English';
    if (langId === 2) return 'French';
    return `Language ${langId}`;
  }

  getLanguageFlag(langId: number): string {
    if (langId === 1) return '🇬🇧';
    if (langId === 2) return '🇫🇷';
    return '🌐';
  }

  toggleLangActive(lang: CourseLangData, event: Event): void {
    event.stopPropagation();
    lang.isActive = !lang.isActive;
    this.emitChange();
  }

  toggleLevelActive(section: SectionState, level: LevelState, event: Event): void {
    event.stopPropagation();
    // Переключаем isActive: true -> false, false -> true, undefined -> false
    level.isActive = level.isActive !== false ? false : true;
    this.emitChange();
  }

  addLevel(section: SectionState, event?: Event): void {
    if (event) {
      event.stopPropagation();
    }

    if (!this.languages.length) {
      const newLevel: LevelState = {
        tempId: this.generateId('level'),
        id: undefined,
        orderNum: section.levels.length + 1,
        title: `Level ${section.levels.length + 1}`,
        isActive: true,
        translations: []
      };
      section.levels.push(newLevel);
      this.normalizeLevels(section);
      this.emitChange();
      return;
    }

    this.openLevelDialog(section);
  }

  openSubLevelDialog(level: LevelState, subLevel?: SubLevelState, event?: Event): void {
    if (event) {
      event.stopPropagation();
    }
    this.currentLevelForSubLevel = level;
    this.editingSubLevel = subLevel || null;
    
    if (subLevel) {
      // Edit mode - load existing translations
      this.subLevelDraft = this.languages.map(lang => {
        const translation = subLevel.translations.find(t => t.langId === lang.langId);
        return {
          langId: lang.langId,
          title: translation?.title || '',
          content: translation?.content || '',
          task: translation?.task || ''
        };
      });
      // Загружаем значение hasTask (сохраняем реальное значение, по умолчанию true только если не определено)
      this.subLevelDraftHasTask = typeof subLevel.hasTask === 'boolean' ? subLevel.hasTask : true;
    } else {
      // Add mode - create new
      this.subLevelDraft = this.languages.map((lang, index) => ({
        langId: lang.langId,
        title: index === 0 ? `Sub-Level ${(level.subLevels?.length || 0) + 1}` : '',
        content: '',
        task: ''
      }));
      // По умолчанию включено
      this.subLevelDraftHasTask = true;
    }
    
    this.currentLangTab = this.languages[0]?.langId ?? 1;
    this.showSubLevelDialog = true;
  }

  closeSubLevelDialog(): void {
    this.showSubLevelDialog = false;
    this.subLevelDraft = [];
    this.subLevelDraftHasTask = true;
    this.currentLevelForSubLevel = null;
    this.editingSubLevel = null;
  }

  saveSubLevelDialog(): void {
    if (!this.subLevelDraft.length || !this.currentLevelForSubLevel) {
      this.closeSubLevelDialog();
      return;
    }

    const primaryLangId = this.languages[0]?.langId;
    const primaryTitle = this.subLevelDraft.find(t => t.langId === primaryLangId)?.title.trim();

    if (!primaryTitle) {
      this.showInfoDialog('Validation', 'Please provide a sub-level name for the primary language.');
      return;
    }

    if (this.editingSubLevel) {
      // Edit mode - проверяем, изменилось ли что-то
      const oldTranslations = JSON.stringify(this.editingSubLevel.translations);
      const oldHasTask = this.editingSubLevel.hasTask !== false;
      const newTranslations = this.subLevelDraft.map(d => ({
        langId: d.langId,
        title: d.title,
        content: d.content,
        task: d.task
      }));
      const newTranslationsStr = JSON.stringify(newTranslations);
      
      // Обновляем hasTask
      this.editingSubLevel.hasTask = this.subLevelDraftHasTask;
      
      if (oldTranslations === newTranslationsStr && oldHasTask === this.subLevelDraftHasTask) {
        // Ничего не изменилось, просто закрываем диалог
        this.closeSubLevelDialog();
        return;
      }
      
      // Что-то изменилось, обновляем
      this.editingSubLevel.translations = newTranslations;
      // Синхронизируем subLevelLangs
      if (this.editingSubLevel.subLevelLangs) {
        this.editingSubLevel.subLevelLangs.forEach(lang => {
          const translation = newTranslations.find(t => t.langId === lang.langId);
          if (translation) {
            lang.title = translation.title;
            lang.content = translation.content;
            lang.task = translation.task;
          }
        });
      } else {
        this.editingSubLevel.subLevelLangs = newTranslations;
      }
      
      this.updateSubLevelValidation(this.editingSubLevel);
      this.emitChange();
      this.closeSubLevelDialog();
    } else {
      // Add mode
      if (!this.currentLevelForSubLevel.subLevels) {
        this.currentLevelForSubLevel.subLevels = [];
      }
      const translations = this.subLevelDraft.map(d => ({
        langId: d.langId,
        title: d.title,
        content: d.content,
        task: d.task
      }));
      const newSubLevel: SubLevelState = {
        tempId: this.generateId('sublevel'),
        id: undefined,
        orderNum: this.currentLevelForSubLevel.subLevels.length + 1,
        translations,
        subLevelLangs: translations,
        codingLangIds: [],
        hasCodeEditor: false,
        hasTask: this.subLevelDraftHasTask, // Используем значение из диалога
        codeEditorData: null
      };

      this.currentLevelForSubLevel.subLevels.push(newSubLevel);
      this.normalizeSubLevels(this.currentLevelForSubLevel);
      this.updateSubLevelValidation(newSubLevel);
      this.emitChange();
      this.closeSubLevelDialog();
    }
  }

  getCurrentSubLevelLangData(): SubLevelLangData | undefined {
    return this.subLevelDraft.find(l => l.langId === this.currentLangTab);
  }

  addSubLevel(level: LevelState, event?: Event): void {
    if (event) {
      event.stopPropagation();
    }

    if (!this.languages.length) {
      if (!level.subLevels) {
        level.subLevels = [];
      }
      const translations = [{
        langId: 1,
        title: `Sub-Level ${level.subLevels.length + 1}`,
        content: '',
        task: ''
      }];
      const newSubLevel: SubLevelState = {
        tempId: this.generateId('sublevel'),
        id: undefined,
        orderNum: level.subLevels.length + 1,
        translations,
        subLevelLangs: translations,
        codingLangIds: [],
        hasCodeEditor: false,
        hasTask: true, // По умолчанию включено
        codeEditorData: null
      };
      level.subLevels.push(newSubLevel);
      this.normalizeSubLevels(level);
      this.emitChange();
      return;
    }

    this.openSubLevelDialog(level);
  }

  toggleLevel(level: LevelState, section: SectionState, event?: Event): void {
    // Игнорируем клик, если происходит перетаскивание или уже обрабатывается
    if (this.levelDrag) {
      return;
    }
    
    if (event) {
      event.stopPropagation();
    }
    
    const levelId = String(this.getLevelIdentifier(level));
    
    // Предотвращаем двойной клик
    if (this.isTogglingLevel[levelId]) {
      return;
    }
    this.isTogglingLevel[levelId] = true;
    
    // Выбираем секцию при клике на level (как при клике на секцию)
    this.selectSection(section);
    
    const currentValue = !!this.expandedLevels[levelId];
    
    // Переключаем значение - создаем полностью новый объект
    const newExpandedLevels: { [key: string]: boolean } = { ...this.expandedLevels };
    if (currentValue) {
      delete newExpandedLevels[levelId];
    } else {
      newExpandedLevels[levelId] = true;
    }
    
    // Присваиваем новый объект для триггера детекции изменений
    this.expandedLevels = newExpandedLevels;
    
    // Принудительно запускаем детекцию изменений в следующем цикле
    Promise.resolve().then(() => {
      this.cdr.markForCheck();
      this.cdr.detectChanges();
    });
    
    // Сбрасываем флаг после небольшой задержки
    setTimeout(() => {
      delete this.isTogglingLevel[levelId];
    }, 100);
  }

  getSubLevelTitle(subLevel: SubLevelState): string {
    const currentLangId = this.activeLanguageId ?? this.languages[0]?.langId;
    if (currentLangId === undefined) {
      return subLevel.translations[0]?.title || `Sub-Level ${subLevel.orderNum}`;
    }
    const translated = subLevel.translations.find(t => t.langId === currentLangId)?.title;
    return translated && translated.trim().length > 0 ? translated : (subLevel.translations[0]?.title || `Sub-Level ${subLevel.orderNum}`);
  }

  editSubLevel(level: LevelState, subLevel: SubLevelState, event: Event): void {
    event.stopPropagation();
    this.openSubLevelDialog(level, subLevel, event);
  }

  deleteSubLevel(level: LevelState, subLevel: SubLevelState, subLevelIndex: number, event: Event): void {
    event.stopPropagation();
    if (level.subLevels) {
      const subLevelId = this.getSubLevelIdentifier(subLevel);
      this.validationCache.delete(`sublevel:${subLevelId}`);
      level.subLevels.splice(subLevelIndex, 1);
      this.normalizeSubLevels(level);
      // Обновляем валидацию уровня и секции
      for (const section of this.sectionsState) {
        if (section.levels.some(l => this.getLevelIdentifier(l) === this.getLevelIdentifier(level))) {
          this.updateLevelValidation(level, section);
          break;
        }
      }
      this.emitChange();
    }
  }

  onSubLevelDrop(level: LevelState, event: CdkDragDrop<SubLevelState[]>): void {
    if (event.previousIndex === event.currentIndex) {
      return;
    }
    if (!level.subLevels) {
      level.subLevels = [];
    }
    moveItemInArray(level.subLevels, event.previousIndex, event.currentIndex);
    this.normalizeSubLevels(level);
    this.emitChange();
  }

  selectSubLevel(section: SectionState, level: LevelState, subLevel: SubLevelState, event?: Event): void {
    if (event) {
      event.stopPropagation();
    }
    this.selectionService.setSection(this.getSectionIdentifier(section));
    this.selectionService.setLevel(this.getLevelIdentifier(level));
    this.selectionService.setSubLevel(this.getSubLevelIdentifier(subLevel));
    if (this.isMobileLayout) {
      this.sideNavCollapsed = true;
    }
  }

  getSelectedSubLevel(): SubLevelState | null {
    if (!this.selectedSubLevelId) {
      return null;
    }

    for (const section of this.sectionsState) {
      for (const level of section.levels) {
        if (level.subLevels) {
          const subLevel = level.subLevels.find(sl => 
            this.trackSubLevel(0, sl) === this.selectedSubLevelId
          );
          if (subLevel) {
            return subLevel;
          }
        }
      }
    }
    return null;
  }

  /**
   * Возвращает данные sub-level для редактора
   * КРИТИЧНО: Возвращает оригинальные данные по ссылке, не копирует
   * Это позволяет избежать потери данных при переключении между sub-level'ами
   * Изменения в компоненте напрямую влияют на оригинальные данные в sectionsState
   */
  getSelectedSubLevelEditorData(): SubLevelEditorData | null {
    const subLevel = this.getSelectedSubLevel();
    if (!subLevel) {
      return null;
    }

    if (!subLevel.subLevelLangs) {
      subLevel.subLevelLangs = subLevel.translations;
    }
    if (!Array.isArray(subLevel.codingLangIds)) {
      subLevel.codingLangIds = [];
    }
    if (typeof subLevel.hasCodeEditor !== 'boolean') {
      subLevel.hasCodeEditor = Array.isArray(subLevel.codeEditorData) && subLevel.codeEditorData.length > 0;
    }
    // НЕ устанавливаем hasTask по умолчанию здесь - это может затереть значение из БД
    // Если hasTask не определен, оставляем undefined, чтобы normalizeSubLevelState мог правильно обработать

    return subLevel as SubLevelEditorData;
  }

  onCodeEditorDataChange(data: SubLevelEditorData): void {
    const subLevel = this.getSelectedSubLevel();
    if (!subLevel) {
      return;
    }

    // Обновляем subLevel данными из компонента
    subLevel.codingLangIds = data.codingLangIds;
    subLevel.hasCodeEditor = data.hasCodeEditor;
    subLevel.hasTask = typeof data.hasTask === 'boolean' ? data.hasTask : true; // Сохраняем реальное значение
    subLevel.codeEditorData = data.codeEditorData;
    
    // Обновляем task из subLevelLangs в translations
    if (data.subLevelLangs && Array.isArray(data.subLevelLangs)) {
      data.subLevelLangs.forEach(langData => {
        let translation = subLevel.translations.find(t => t.langId === langData.langId);
        if (!translation) {
          translation = {
            langId: langData.langId,
            title: langData.title || '',
            content: langData.content || '',
            task: langData.task || ''
          };
          subLevel.translations.push(translation);
        } else {
          // Обновляем task из subLevelLangs
          translation.task = langData.task || '';
        }
      });
    }
    
    // Синхронизируем subLevelLangs с translations
    if (!subLevel.subLevelLangs) {
      subLevel.subLevelLangs = subLevel.translations;
    } else {
      subLevel.subLevelLangs.forEach(langData => {
        const translation = subLevel.translations.find(t => t.langId === langData.langId);
        if (translation) {
          langData.task = translation.task;
        }
      });
    }
    
    this.updateSubLevelValidation(subLevel);
    this.emitChange();
  }

  getSelectedSubLevelContent(): string | null {
    const subLevel = this.getSelectedSubLevel();
    if (!subLevel) {
      return null;
    }

    const currentLangId = this.activeLanguageId ?? this.languages[0]?.langId;
    if (currentLangId === undefined) {
      return subLevel.translations[0]?.content || '';
    }

    const translation = subLevel.translations.find(t => t.langId === currentLangId);
    return translation?.content || '';
  }

  getSelectedSubLevelDraftKey(): string | null {
    const subLevel = this.getSelectedSubLevel();
    if (!subLevel) {
      return null;
    }
    const langId = this.activeLanguageId ?? this.languages[0]?.langId;
    if (!langId) {
      return null;
    }
    const subLevelId = this.getSubLevelIdentifier(subLevel);
    return `course-structure:${subLevelId}:lang:${langId}`;
  }

  onContentChange(newContent: string): void {
    const subLevel = this.getSelectedSubLevel();
    if (!subLevel) {
      return;
    }

    const currentLangId = this.activeLanguageId ?? this.languages[0]?.langId;
    if (currentLangId === undefined) {
      return;
    }

    let translation = subLevel.translations.find(t => t.langId === currentLangId);
    if (!translation) {
      // Если перевода для текущего языка нет, создаем его
      translation = {
        langId: currentLangId,
        title: '',
        content: '',
        task: ''
      };
      subLevel.translations.push(translation);
    }
    
    translation.content = newContent;
    this.updateSubLevelValidation(subLevel);
    this.emitChange();
  }

  importFromEnglish(): void {
    if (!this.canImportFromEnglish) {
      return;
    }

    const subLevel = this.getSelectedSubLevel();
    if (!subLevel) {
      return;
    }

    const targetLangId = this.activeLanguageId!;
    
    // Get English translation from memory (not from database)
    const englishTranslation = this.findSubLevelTranslation(subLevel, 1);
    if (!englishTranslation) {
      this.showInfoDialog('Import unavailable', 'No English content available to import.');
      return;
    }

    const hasSourceContent = !!englishTranslation.content?.trim();
    const hasSourceTask = !!englishTranslation.task?.trim();
    const hasSourceWorkspace = this.hasCodeWorkspaceData(subLevel, 1);

    if (!hasSourceContent && !hasSourceTask && !hasSourceWorkspace) {
      this.showInfoDialog('Import unavailable', 'No English data available to import.');
      return;
    }

    // Open dialog to choose import option
    const dialogData: ImportSubLevelDialogData = {
      subLevelId: subLevel.id ? Number(subLevel.id) : 0, // May be 0 for unsaved sub-levels
      sourceLangId: 1, // English
      targetLangId: targetLangId
    };

    const dialogRef = this.dialog.open(ImportSubLevelDialogComponent, {
      width: 'min(600px, 96vw)',
      maxWidth: '96vw',
      maxHeight: '90dvh',
      panelClass: ['custom-dialog-container', 'import-dialog-panel'],
      data: dialogData
    });

    dialogRef.afterClosed().subscribe((option: ImportOption | null) => {
      if (!option) {
        return; // User cancelled
      }

      if (option === 'ai-translate') {
        this.importWithAITranslation(subLevel, englishTranslation, targetLangId);
      } else if (option === 'manual-import') {
        this.importManually(subLevel, englishTranslation, targetLangId);
      }
    });
  }

  private importWithAITranslation(subLevel: SubLevelState, englishTranslation: SubLevelLangData, targetLangId: number): void {
    // Call AI translation endpoint with text from memory
    this.http.post(`${connLink}/api/ai-translate/sub-level-text`, {
      title: englishTranslation.title || '',
      content: englishTranslation.content || '',
      task: englishTranslation.task || '',
      sourceLangId: 1, // English
      targetLangId: targetLangId
    }).subscribe({
      next: (response: any) => {
        if (response.success) {
          // Apply translated data
          this.applyTranslatedData(subLevel, targetLangId, response.data);
        } else {
          this.showInfoDialog('Translation', 'AI translation failed. Please try again.');
        }
      },
      error: (error) => {
        console.error('AI translation error:', error);
        
        // Extract user-friendly error message
        let errorMessage = 'Error during AI translation';
        
        if (error.error?.message) {
          errorMessage = error.error.message;
        } else if (error.message) {
          errorMessage = error.message;
        }
        
        // Show specific message for quota errors
        if (errorMessage.includes('quota') || errorMessage.includes('billing')) {
          errorMessage = 'OpenAI API quota exceeded. Please add credits to your OpenAI account to continue using AI translation.';
        } else if (errorMessage.includes('rate limit')) {
          errorMessage = 'OpenAI API rate limit exceeded. Please try again in a few moments.';
        }
        
        this.showInfoDialog('Translation error', errorMessage);
      }
    });
  }

  private importManually(subLevel: SubLevelState, englishTranslation: SubLevelLangData, targetLangId: number): void {
    // Copy English data directly from memory for manual translation
    this.applyEnglishData(subLevel, englishTranslation, targetLangId);
  }

  private applyTranslatedData(subLevel: SubLevelState, targetLangId: number, translatedData: any): void {
    const targetTranslation = this.ensureSubLevelTranslation(subLevel, targetLangId);
    targetTranslation.title = translatedData.title || '';
    targetTranslation.content = translatedData.content || '';
    targetTranslation.task = translatedData.task || '';

    this.syncAdditionalLangCollections(subLevel, targetLangId, targetTranslation);

    // Copy and translate code workspace data from English to target language
    // Note: copyCodeWorkspaceData with translateCode=true is async, so we need to wait for it
    this.copyCodeWorkspaceData(subLevel, 1, targetLangId, true); // true = translate code

    // Очищаем состояние workspace service для целевого языка
    const editorData = subLevel as SubLevelEditorData;
    this.workspaceStateService.clear(editorData, targetLangId);

    this.updateSubLevelValidation(subLevel);
    this.emitChange();
    this.refreshContentEditor();
    
    // Обновляем ключ для принудительного пересоздания компонента code-workspace
    // This will be updated again in copyCodeWorkspaceData after translation completes
    this.codeWorkspaceKey = `${this.selectedSubLevelId}-${Date.now()}`;
  }

  private applyEnglishData(subLevel: SubLevelState, englishTranslation: SubLevelLangData, targetLangId: number): void {
    const targetTranslation = this.ensureSubLevelTranslation(subLevel, targetLangId);
    targetTranslation.title = englishTranslation.title || '';
    targetTranslation.content = englishTranslation.content || '';
    targetTranslation.task = englishTranslation.task || '';

    this.syncAdditionalLangCollections(subLevel, targetLangId, targetTranslation);

    // Copy code workspace data from English to target language
    this.copyCodeWorkspaceData(subLevel, 1, targetLangId);

    // Очищаем состояние workspace service для целевого языка
    const editorData = subLevel as SubLevelEditorData;
    this.workspaceStateService.clear(editorData, targetLangId);

    this.updateSubLevelValidation(subLevel);
    this.emitChange();
    this.refreshContentEditor();
    
    // Обновляем ключ для принудительного пересоздания компонента code-workspace
    this.codeWorkspaceKey = `${this.selectedSubLevelId}-${Date.now()}`;
  }

  toggleSection(section: SectionState, event?: Event): void {
    if (event) {
      event.stopPropagation();
    }
    // Выбираем секцию при клике
    this.selectSection(section);
    const sectionId = String(this.getSectionIdentifier(section));
    const currentValue = !!this.expandedSections[sectionId];
    
    // Переключаем значение - создаем полностью новый объект
    const newExpandedSections: { [key: string]: boolean } = { ...this.expandedSections };
    if (currentValue) {
      delete newExpandedSections[sectionId];
    } else {
      newExpandedSections[sectionId] = true;
    }
    
    // Присваиваем новый объект для триггера детекции изменений
    this.expandedSections = newExpandedSections;
    
    // Принудительно запускаем детекцию изменений синхронно
    this.cdr.markForCheck();
    this.cdr.detectChanges();
  }

  get filteredSections(): SectionState[] {
    if (!this.searchQuery.trim()) {
      return this.sectionsState;
    }

    const query = this.searchQuery.toLowerCase();
    return this.sectionsState.filter(section => {
      const sectionTitle = this.getSectionTitle(section).toLowerCase();
      const hasMatchingSection = sectionTitle.includes(query);
      const hasMatchingLevel = section.levels.some(level => {
        const levelMatches = this.getLevelTitle(level).toLowerCase().includes(query);
        const hasMatchingSubLevel = level.subLevels?.some(subLevel => 
          this.getSubLevelTitle(subLevel).toLowerCase().includes(query)
        );
        return levelMatches || hasMatchingSubLevel;
      });
      return hasMatchingSection || hasMatchingLevel;
    });
  }

  updateExpandedSectionsForSearch(): void {
    if (!this.searchQuery.trim()) {
      return;
    }

    const query = this.searchQuery.toLowerCase();
    this.sectionsState.forEach(section => {
      const sectionTitle = this.getSectionTitle(section).toLowerCase();
      const hasMatchingLevel = section.levels.some(level => {
        const levelMatches = this.getLevelTitle(level).toLowerCase().includes(query);
        const hasMatchingSubLevel = level.subLevels?.some(subLevel => 
          this.getSubLevelTitle(subLevel).toLowerCase().includes(query)
        );
        if (hasMatchingSubLevel) {
          this.expandedLevels = {
            ...this.expandedLevels,
            [String(this.getLevelIdentifier(level))]: true
          };
        }
        return levelMatches || hasMatchingSubLevel;
      });
      
      if (sectionTitle.includes(query) || hasMatchingLevel) {
        this.expandedSections = {
          ...this.expandedSections,
          [String(this.getSectionIdentifier(section))]: true
        };
      }
    });
  }

  onSearchChange(): void {
    if (this.searchQuery.trim()) {
      this.updateExpandedSectionsForSearch();
    }
  }

  selectSection(section: SectionState): void {
    this.selectionService.setSection(this.getSectionIdentifier(section));
  }

  onSectionTitleChange(section: SectionState, value: string): void {
    const currentLangId = this.activeLanguageId ?? this.languages[0]?.langId;
    if (currentLangId === undefined) {
      section.title = value;
      this.emitChange();
      return;
    }

    const translation = section.translations.find(t => t['langId'] === currentLangId);
    if (translation) {
      translation['title'] = value;
    }

    const primaryLangId = this.languages[0]?.['langId'];
    if (currentLangId === primaryLangId) {
      section.title = value;
    } else {
      const primaryTranslation = section.translations.find(t => t['langId'] === primaryLangId);
      section.title = primaryTranslation?.['title'] || section.title;
    }

    this.updateSectionValidation(section);
    this.emitChange();
  }

  onLevelTitleChange(section: SectionState, level: LevelState, value: string): void {
    const newTitle = value.trim().length > 0 ? value : `Level ${level.orderNum}`;
    level.title = newTitle;
    
    // Сохраняем перевод для текущего языка
    const currentLangId = this.activeLanguageId ?? this.languages[0]?.langId;
    if (currentLangId !== undefined) {
      if (!level.translations) {
        level.translations = [];
      }
      let translation = level.translations.find(t => t.langId === currentLangId);
      if (!translation) {
        translation = { langId: currentLangId, title: newTitle };
        level.translations.push(translation);
      } else {
        translation.title = newTitle;
      }
    }
    
    this.updateLevelValidation(level, section);
    this.emitChange();
  }

  removeLevel(section: SectionState, levelIndex: number, event?: Event): void {
    if (event) {
      event.stopPropagation();
    }
    const level = section.levels[levelIndex];
    if (level) {
      const levelId = this.getLevelIdentifier(level);
      this.validationCache.delete(`level:${levelId}`);
      // Удаляем валидацию всех sub-levels
      if (level.subLevels) {
        level.subLevels.forEach(subLevel => {
          const subLevelId = this.getSubLevelIdentifier(subLevel);
          this.validationCache.delete(`sublevel:${subLevelId}`);
        });
      }
    }
    section.levels.splice(levelIndex, 1);
    this.normalizeLevels(section);
    this.updateSectionValidation(section);
    this.emitChange();
  }

  removeSection(sectionIndex: number): void {
    const section = this.sectionsState[sectionIndex];
    if (section) {
      const sectionId = this.getSectionIdentifier(section);
      this.validationCache.delete(`section:${sectionId}`);
      // Удаляем валидацию всех levels и sub-levels
      section.levels.forEach(level => {
        const levelId = this.getLevelIdentifier(level);
        this.validationCache.delete(`level:${levelId}`);
        if (level.subLevels) {
          level.subLevels.forEach(subLevel => {
            const subLevelId = this.getSubLevelIdentifier(subLevel);
            this.validationCache.delete(`sublevel:${subLevelId}`);
          });
        }
      });
    }
    this.sectionsState.splice(sectionIndex, 1);
    this.sectionsState.forEach((section, index) => {
      section.orderNum = index + 1;
      this.normalizeLevels(section);
    });
    this.emitChange();
  }

  onSectionEditClick(section: SectionState, event: Event): void {
    event.stopPropagation();
    this.editingSectionId = this.getSectionIdentifier(section);
  }

  onSectionInputBlur(section: SectionState): void {
    this.editingSectionId = null;
  }

  onSectionInputKeydown(section: SectionState, event: KeyboardEvent): void {
    if (event.key === 'Enter') {
      event.preventDefault();
      this.editingSectionId = null;
      (event.target as HTMLInputElement).blur();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      this.editingSectionId = null;
      (event.target as HTMLInputElement).blur();
    }
  }

  isSectionEditing(section: SectionState): boolean {
    return this.editingSectionId === this.getSectionIdentifier(section);
  }

  getSectionTitle(section: SectionState): string {
    const currentLangId = this.activeLanguageId ?? this.languages[0]?.langId;
    if (currentLangId === undefined) {
      return section.title;
    }
    const translated = section.translations.find(t => t['langId'] === currentLangId)?.['title'];
    return translated && translated.trim().length > 0 ? translated : section.title;
  }

  getLevelTitle(level: LevelState): string {
    const currentLangId = this.activeLanguageId ?? this.languages[0]?.['langId'];
    if (currentLangId !== undefined && level.translations) {
      const translation = level.translations.find(t => t['langId'] === currentLangId);
      if (translation?.['title'] && translation['title'].trim().length > 0) {
        return translation['title'];
      }
    }
    return level.title && level.title.trim().length > 0 ? level.title : `Level ${level.orderNum}`;
  }

  onDragStarted(event?: any): void {
    document.body.classList.add('cdk-drag-dragging');
  }

  onDragEnded(): void {
    document.body.classList.remove('cdk-drag-dragging');
  }

  // Отдельные методы для разных типов drag
  onSectionDragStarted(): void {
    this.sectionDrag = true;
  }

  onSectionDragEnded(): void {
    this.sectionDrag = false;
  }

  onSectionDrop(event: CdkDragDrop<SectionState[]>): void {
    if (event.previousIndex === event.currentIndex) {
      return;
    }
    moveItemInArray(this.sectionsState, event.previousIndex, event.currentIndex);
    this.sectionsState.forEach((section, index) => {
      section.orderNum = index + 1;
      this.normalizeLevels(section);
    });
    this.emitChange();
  }

  onLevelDrop(section: SectionState, event: CdkDragDrop<LevelState[]>): void {
    if (event.previousIndex === event.currentIndex) {
      return;
    }
    moveItemInArray(section.levels, event.previousIndex, event.currentIndex);
    this.normalizeLevels(section);
    this.emitChange();
  }

  onLevelDragStarted(): void {
    this.levelDrag = true;
  }

  onLevelDragEnded(): void {
    this.levelDrag = false;
  }

  // Метод больше не используется для выбора уровня, только для внутренней логики
  selectLevel(level: LevelState, event?: Event): void {
    if (event) {
      event.stopPropagation();
    }
    // Уровень больше не выбирается, только toggle для раскрытия/скрытия
    this.selectedLevelId = this.trackLevel(0, level);
  }

  getSelectedLevel(): LevelState | null {
    if (!this.selectedLevelId) {
      return null;
    }

    for (const section of this.sectionsState) {
      const level = section.levels.find(l => 
        this.trackLevel(0, l) === this.selectedLevelId
      );
      if (level) {
        return level;
      }
    }
    return null;
  }

  saveLevelTranslations(level: LevelState): void {
    if (!level.translations) {
      level.translations = [];
    }
    
    const currentLangId = this.activeLanguageId ?? this.languages[0]?.langId;
    if (currentLangId === undefined) {
      return;
    }

    if (!level.translations) {
      level.translations = [];
    }
    let translation = level.translations.find(t => t['langId'] === currentLangId);
    if (!translation) {
      translation = {
        langId: currentLangId,
        title: level.title || ''
      };
      level.translations.push(translation);
    } else {
      translation['title'] = level.title || '';
    }
  }

  editSection(section: SectionState, event: Event): void {
    event.stopPropagation();
    this.openSectionDialog(section);
  }

  deleteSection(section: SectionState, sectionIndex: number, event: Event): void {
    event.stopPropagation();
    this.removeSection(sectionIndex);
  }

  canTranslateSection(section: SectionState): boolean {
    const englishLang = this.getEnglishLanguage();
    if (!englishLang) {
      return false;
    }

    const targetLangId = englishLang.langId === 1 ? 2 : 1;
    const targetLang = this.languages.find(l => l.langId === targetLangId);
    if (!targetLang) {
      return false;
    }

    // Check if section has any English content
    const englishSectionTitle = section.translations.find(t => t['langId'] === 1)?.['title'] || section.title;
    if (!englishSectionTitle || englishSectionTitle.trim().length === 0) {
      return false;
    }

    // Check if there are any levels or sub-levels with English titles
    const hasEnglishContent = section.levels.some(level => {
      const englishLevelTitle = level.translations?.find(t => t['langId'] === 1)?.['title'] || level.title;
      if (englishLevelTitle && englishLevelTitle.trim().length > 0) {
        return true;
      }
      return level.subLevels?.some(subLevel => {
        const englishSubLevelTitle = subLevel.translations.find(t => t.langId === 1)?.title || subLevel.translations[0]?.title;
        return englishSubLevelTitle && englishSubLevelTitle.trim().length > 0;
      });
    });

    return hasEnglishContent;
  }

  translateSection(section: SectionState, event: Event): void {
    event.stopPropagation();
    
    const englishLang = this.getEnglishLanguage();
    if (!englishLang) {
      this.showInfoDialog('Translation', 'English language is required for translation.');
      return;
    }

    const targetLangId = englishLang.langId === 1 ? 2 : 1;
    const targetLang = this.languages.find(l => l.langId === targetLangId);
    if (!targetLang) {
      this.showInfoDialog('Translation', 'Target language not found.');
      return;
    }

    // Collect all titles from section in English
    const englishSectionTitle = section.translations.find(t => t['langId'] === 1)?.['title'] || section.title;
    
    const titlesToTranslate: Array<{ type: 'section' | 'level' | 'sublevel', id: string, title: string, levelIndex?: number, subLevelIndex?: number }> = [
      { type: 'section', id: String(this.getSectionIdentifier(section)), title: englishSectionTitle }
    ];

    section.levels.forEach((level, levelIdx) => {
      const englishLevelTitle = level.translations?.find(t => t['langId'] === 1)?.['title'] || level.title || `Level ${level.orderNum}`;
      titlesToTranslate.push({
        type: 'level',
        id: String(this.getLevelIdentifier(level)),
        title: englishLevelTitle,
        levelIndex: levelIdx
      });

      if (level.subLevels) {
        level.subLevels.forEach((subLevel, subLevelIdx) => {
          const englishSubLevelTitle = subLevel.translations.find(t => t.langId === 1)?.title || subLevel.translations[0]?.title || `Sub-Level ${subLevel.orderNum}`;
          titlesToTranslate.push({
            type: 'sublevel',
            id: String(this.getSubLevelIdentifier(subLevel)),
            title: englishSubLevelTitle,
            levelIndex: levelIdx,
            subLevelIndex: subLevelIdx
          });
        });
      }
    });

    if (titlesToTranslate.length === 0) {
      this.showInfoDialog('Translation', 'No titles to translate.');
      return;
    }

    // Open dialog to choose translation method
    const dialogRef = this.dialog.open(ImportSubLevelDialogComponent, {
      width: 'min(520px, 96vw)',
      maxWidth: '96vw',
      maxHeight: '90dvh',
      panelClass: ['custom-dialog-container', 'import-dialog-panel'],
      data: {
        subLevelId: 0,
        sourceLangId: 1,
        targetLangId: targetLangId
      }
    });

    dialogRef.afterClosed().subscribe((option: ImportOption | null) => {
      if (option === 'ai-translate') {
        this.translateSectionWithAI(section, titlesToTranslate, targetLangId);
      } else if (option === 'manual-import') {
        this.importSectionManually(section, titlesToTranslate, targetLangId);
      }
    });
  }

  private translateSectionWithAI(section: SectionState, titlesToTranslate: Array<{ type: string, id: string, title: string, levelIndex?: number, subLevelIndex?: number }>, targetLangId: number): void {
    const texts = titlesToTranslate.map(t => t.title);
    
    this.http.post(`${connLink}/api/ai-translate/section-structure`, {
      texts: texts,
      sourceLangId: 1,
      targetLangId: targetLangId
    }).subscribe({
      next: (response: any) => {
        if (response.success && response.data && response.data.translations) {
          const translations = response.data.translations;
          
          // Apply translations back
          translations.forEach((translatedText: string, index: number) => {
            const original = titlesToTranslate[index];
            if (original.type === 'section') {
              // Update section translation
              let sectionTranslation = section.translations.find(t => t['langId'] === targetLangId);
              if (!sectionTranslation) {
                sectionTranslation = { langId: targetLangId, title: '' } as any;
                section.translations.push(sectionTranslation);
              }
              sectionTranslation['title'] = translatedText;
            } else if (original.type === 'level' && original.levelIndex !== undefined) {
              // Update level translation
              const level = section.levels[original.levelIndex];
              if (level) {
                if (!level.translations) {
                  level.translations = [];
                }
                let levelTranslation = level.translations.find(t => t['langId'] === targetLangId);
                if (!levelTranslation) {
                  levelTranslation = { langId: targetLangId, title: '' };
                  level.translations.push(levelTranslation);
                }
                levelTranslation['title'] = translatedText;
              }
            } else if (original.type === 'sublevel' && original.levelIndex !== undefined && original.subLevelIndex !== undefined) {
              // Update sub-level translation
              const level = section.levels[original.levelIndex];
              if (level && level.subLevels) {
                const subLevel = level.subLevels[original.subLevelIndex];
                if (subLevel) {
                  let subLevelTranslation = subLevel.translations.find(t => t.langId === targetLangId);
                  if (!subLevelTranslation) {
                    subLevelTranslation = { langId: targetLangId, title: '', content: '', task: '' };
                    subLevel.translations.push(subLevelTranslation);
                  }
                  subLevelTranslation.title = translatedText;
                }
              }
            }
          });

          this.emitChange();
        } else {
          this.showInfoDialog('Translation', 'AI translation failed. Please try again.');
        }
      },
      error: (error) => {
        console.error('AI translation error:', error);
        let errorMessage = 'Error during AI translation';
        if (error.error?.message) {
          errorMessage = error.error.message;
        } else if (error.message) {
          errorMessage = error.message;
        }
        this.showInfoDialog('Translation error', errorMessage);
      }
    });
  }

  private importSectionManually(section: SectionState, titlesToTranslate: Array<{ type: string, id: string, title: string, levelIndex?: number, subLevelIndex?: number }>, targetLangId: number): void {
    // Copy English titles directly to target language
    titlesToTranslate.forEach(original => {
      if (original.type === 'section') {
        let sectionTranslation = section.translations.find(t => t['langId'] === targetLangId);
        if (!sectionTranslation) {
          sectionTranslation = { langId: targetLangId, title: '' } as any;
          section.translations.push(sectionTranslation);
        }
        sectionTranslation['title'] = original.title;
      } else if (original.type === 'level' && original.levelIndex !== undefined) {
        const level = section.levels[original.levelIndex];
        if (level) {
          if (!level.translations) {
            level.translations = [];
          }
          let levelTranslation = level.translations.find(t => t['langId'] === targetLangId);
          if (!levelTranslation) {
            levelTranslation = { langId: targetLangId, title: '' };
            level.translations.push(levelTranslation);
          }
          levelTranslation['title'] = original.title;
        }
      } else if (original.type === 'sublevel' && original.levelIndex !== undefined && original.subLevelIndex !== undefined) {
        const level = section.levels[original.levelIndex];
        if (level && level.subLevels) {
          const subLevel = level.subLevels[original.subLevelIndex];
          if (subLevel) {
            let subLevelTranslation = subLevel.translations.find(t => t.langId === targetLangId);
            if (!subLevelTranslation) {
              subLevelTranslation = { langId: targetLangId, title: '', content: '', task: '' };
              subLevel.translations.push(subLevelTranslation);
            }
            subLevelTranslation.title = original.title;
          }
        }
      }
    });

    this.emitChange();
  }

  editLevel(section: SectionState, level: LevelState, event: Event): void {
    event.stopPropagation();
    this.openLevelDialog(section, level);
  }

  isLevelEditing(level: LevelState): boolean {
    return this.editingLevelId === this.trackLevel(0, level);
  }

  onLevelInputBlur(level: LevelState): void {
    this.editingLevelId = null;
  }

  onLevelInputKeydown(level: LevelState, event: KeyboardEvent): void {
    if (event.key === 'Enter') {
      event.preventDefault();
      this.editingLevelId = null;
      (event.target as HTMLInputElement).blur();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      this.editingLevelId = null;
      (event.target as HTMLInputElement).blur();
    }
  }

  deleteLevel(section: SectionState, level: LevelState, levelIndex: number, event: Event): void {
    event.stopPropagation();
    this.removeLevel(section, levelIndex, event);
  }

  onSave(): void {
    // Обновляем валидацию всех элементов перед сохранением
    this.validateAllLevels();
    
    // Собираем все проблемы
    const allProblems = this.collectAllProblems();
    
    // Автоматически устанавливаем isActive: false для проблемных уровней
    this.markIncompleteLevelsAsInactive(allProblems);
    
    // Показываем список проблем, если они есть
    if (allProblems.length > 0) {
      const dialogRef = this.dialog.open(ValidationProblemsDialogComponent, {
        width: '800px',
        maxWidth: '90vw',
        maxHeight: '85vh',
        panelClass: 'validation-dialog-container',
        disableClose: true,
        data: { problems: allProblems }
      });

      dialogRef.afterClosed().pipe(take(1)).subscribe((confirmed: boolean) => {
        if (confirmed) {
          this.emitChange();
          this.save.emit();
        }
      });
      
      return;
    }
    
    this.emitChange();
    this.save.emit();
  }

  ngAfterViewInit(): void {
    // Убеждаемся, что swiper инициализирован
    setTimeout(() => {
      if (this.workspaceSwiper?.nativeElement?.swiper) {
        this.workspaceSwiper.nativeElement.swiper.update();
      }
    }, 100);
  }

  ngOnDestroy(): void {
    this.selectionSub?.unsubscribe();
  }

  changeWorkspaceMode(mode: 'content' | 'task' | 'editor'): void {
    if (mode === 'editor' && !this.canOpenCodeWorkspace()) {
      return;
    }
    const subLevel = this.getSelectedSubLevelEditorData();
    if ((mode === 'task' || mode === 'editor') && subLevel && subLevel.hasTask === false) {
      return; // Не переключаемся на task/editor если task отключен
    }
    this.currentWorkspaceMode = mode;
    this.navigateToWorkspaceSlide(mode);
  }


  navigateToWorkspaceSlide(mode: 'content' | 'task' | 'editor', speed?: number): void {
    if (!this.workspaceSwiper?.nativeElement?.swiper) {
      return;
    }

    const swiperInstance = this.workspaceSwiper.nativeElement.swiper;
    const subLevel = this.getSelectedSubLevelEditorData();
    
    // Если task отключен, переключаемся только на content
    if ((mode === 'task' || mode === 'editor') && subLevel && subLevel.hasTask === false) {
      mode = 'content';
    }
    
    // Всегда используем стандартные индексы: 0 = content, 1 = task, 2 = editor
    // Слайды всегда присутствуют, но их содержимое может быть скрыто
    let slideIndex = 0;
    if (mode === 'content') {
      slideIndex = 0;
    } else if (mode === 'task') {
      slideIndex = 1;
    } else if (mode === 'editor') {
      slideIndex = 2;
    }
    
    // Если speed не указан, используем дефолтную скорость (с анимацией)
    // Если speed = 0, переключение моментальное (без анимации)
    if (speed !== undefined) {
      swiperInstance.slideTo(slideIndex, speed);
    } else {
      swiperInstance.slideTo(slideIndex);
    }
  }

  onWorkspaceSlideChange(event: any): void {
    const activeIndex = event.target.activeIndex;
    const subLevel = this.getSelectedSubLevelEditorData();
    
    // Если task отключен, блокируем переключение на task/editor слайды
    if (subLevel && subLevel.hasTask === false) {
      if (activeIndex === 1 || activeIndex === 2) {
        // Возвращаемся на content слайд без анимации
        setTimeout(() => {
          if (this.workspaceSwiper?.nativeElement?.swiper) {
            this.workspaceSwiper.nativeElement.swiper.slideTo(0, 0);
          }
        }, 0);
        this.currentWorkspaceMode = 'content';
        return;
      }
    }
    
    // Определяем режим в зависимости от индекса
    // Индексы всегда: 0 = content, 1 = task, 2 = editor
    if (activeIndex === 0) {
      this.currentWorkspaceMode = 'content';
    } else if (activeIndex === 1) {
      this.currentWorkspaceMode = 'task';
    } else {
      this.currentWorkspaceMode = 'editor';
    }
  }

  onContinueToTask(): void {
    // Переключаемся на вкладку Code Workspace
    this.changeWorkspaceMode('editor');
  }

  canOpenCodeWorkspace(): boolean {
    const subLevel = this.getSelectedSubLevel();
    if (!subLevel) {
      return false;
    }
    return Array.isArray(subLevel.codingLangIds) && subLevel.codingLangIds.length > 0 && subLevel.hasCodeEditor;
  }

  get activeLanguageIds(): number[] {
    return (this.languages ?? []).map(lang => lang.langId);
  }

  onCancelClick(): void {
    // Cancel возвращает в basic-info (back), а не закрывает editor полностью
    this.back.emit();
  }

  private refreshContentEditor(): void {
    setTimeout(() => {
      if (this.contentEditor) {
        const newContent = this.getSelectedSubLevelContent();
        if (newContent !== null) {
          this.contentEditor.setContent(newContent);
        }
      }
    }, 0);
  }

  private emitChange(): void {
    const payload = this.sectionsState.map(section => ({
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
          codeEditorData: subLevel.codeEditorData || null
        }))
      })),
      tempId: section.tempId,
      translations: this.syncTranslations(section.translations, section.title)
    }));
    this.sectionsChange.emit(payload);
    this.ensureSelectionState();
  }

  private ensureSelectionState(): void {
    if (!this.sectionsState.length) {
      this.selectionService.reset();
      return;
    }

    const selection = this.selectionService.getSelection();
    const section = this.findSectionById(selection.sectionId) ?? this.sectionsState[0];
    const resolvedSectionId = this.getSectionIdentifier(section);
    if (selection.sectionId !== resolvedSectionId) {
      this.selectionService.setSection(resolvedSectionId);
      return;
    }

    const levels = section.levels ?? [];
    const level = this.findLevelById(section, selection.levelId) ?? levels[0];
    const resolvedLevelId = level ? this.getLevelIdentifier(level) : null;
    if (selection.levelId !== resolvedLevelId) {
      this.selectionService.setLevel(resolvedLevelId);
      return;
    }

    const subLevels = level?.subLevels ?? [];
    const subLevel = this.findSubLevelById(level, selection.subLevelId) ?? subLevels[0];
    const resolvedSubLevelId = subLevel ? this.getSubLevelIdentifier(subLevel) : null;
    if (selection.subLevelId !== resolvedSubLevelId) {
      this.selectionService.setSubLevel(resolvedSubLevelId);
    }
  }

  private findSubLevelTranslation(subLevel: SubLevelState, langId: number): SubLevelLangData | undefined {
    return subLevel.translations?.find(t => t.langId === langId)
      ?? subLevel.subLevelLangs?.find(t => t.langId === langId);
  }

  private ensureSubLevelTranslation(subLevel: SubLevelState, langId: number): SubLevelLangData {
    if (!Array.isArray(subLevel.translations)) {
      subLevel.translations = [];
    }
    return this.ensureTranslationEntry(subLevel.translations, langId);
  }

  private syncAdditionalLangCollections(
    subLevel: SubLevelState,
    langId: number,
    source: SubLevelLangData
  ): void {
    if (Array.isArray(subLevel.subLevelLangs)) {
      const entry = this.ensureTranslationEntry(subLevel.subLevelLangs, langId);
      entry.title = entry.title || source.title;
      entry.content = source.content;
      entry.task = source.task;
    }
  }

  private ensureTranslationEntry(collection: SubLevelLangData[], langId: number): SubLevelLangData {
    let entry = collection.find(item => item.langId === langId);
    if (!entry) {
      entry = { langId, title: '', content: '', task: '' };
      collection.push(entry);
    }
    return entry;
  }

  private hasCodeWorkspaceData(subLevel: SubLevelState, langId: number): boolean {
    return Array.isArray(subLevel.codeEditorData)
      ? subLevel.codeEditorData.some(task => this.getTaskLanguageId(task) === langId)
      : false;
  }

  private copyCodeWorkspaceData(
    subLevel: SubLevelState,
    sourceLangId: number,
    targetLangId: number,
    translateCode: boolean = false
  ): void {
    if (!Array.isArray(subLevel.codeEditorData)) {
      return;
    }
    const sourceTasks = subLevel.codeEditorData.filter(task => this.getTaskLanguageId(task) === sourceLangId);
    if (!sourceTasks.length) {
      return;
    }
    // Удаляем существующие задачи для целевого языка
    const remainingTasks = subLevel.codeEditorData.filter(task => this.getTaskLanguageId(task) !== targetLangId);
    
    // Клонируем задачи из исходного языка для целевого языка
    if (translateCode) {
      // Translate code in tasks
      Promise.all(sourceTasks.map(task => this.translateWorkspaceTask(task, targetLangId)))
        .then(clonedTasks => {
          subLevel.codeEditorData = [...remainingTasks, ...clonedTasks];
          this.updateCodingLangIds(subLevel);
          
          // Force UI update for code workspace - clear state for target language
          const editorData = subLevel as SubLevelEditorData;
          this.workspaceStateService.clear(editorData, targetLangId);
          
          // Get translated tasks for target language
          const translatedTasks = subLevel.codeEditorData.filter((t: any) => t.langId === targetLangId);
          
          // Force workspace state to reload with translated tasks
          // This ensures the component sees the new translated data
          if (translatedTasks.length > 0) {
            this.workspaceStateService.setTasks(editorData, targetLangId, translatedTasks);
          }
          
          this.updateSubLevelValidation(subLevel);
          
          // Update code workspace key BEFORE emitChange to force component recreation
          // This will cause sublevel-code-step to reinitialize and reload data
          const newKey = `${this.selectedSubLevelId}-${Date.now()}`;
          this.codeWorkspaceKey = newKey;
          
          this.emitChange();
          
          // Force content editor refresh after a small delay to ensure data is applied
          setTimeout(() => {
            this.refreshContentEditor();
            // Force change detection by updating the key again
            this.codeWorkspaceKey = `${this.selectedSubLevelId}-${Date.now()}`;
          }, 100);
        })
        .catch(error => {
          console.error('Error translating workspace code:', error);
          // Fallback to simple copy without translation
          const clonedTasks = sourceTasks.map(task => this.cloneWorkspaceTaskForLang(task, targetLangId));
          subLevel.codeEditorData = [...remainingTasks, ...clonedTasks];
          this.updateCodingLangIds(subLevel);
          this.emitChange();
        });
    } else {
      // Simple copy without translation
      const clonedTasks = sourceTasks.map(task => this.cloneWorkspaceTaskForLang(task, targetLangId));
      subLevel.codeEditorData = [...remainingTasks, ...clonedTasks];
      this.updateCodingLangIds(subLevel);
    }
  }

  private updateCodingLangIds(subLevel: SubLevelState): void {
    const allCodingLangIds = new Set<number>();
    subLevel.codeEditorData.forEach((task: any) => {
      if (typeof task?.codingLangId === 'number') {
        allCodingLangIds.add(task.codingLangId);
      }
    });
    subLevel.codingLangIds = Array.from(allCodingLangIds);
    if (subLevel.codeEditorData.length > 0) {
      subLevel.hasCodeEditor = true;
    }
  }

  private async translateWorkspaceTask(task: any, targetLangId: number): Promise<any> {
    const clonedTask = this.cloneWorkspaceTaskForLang(task, targetLangId);
    
    // Translate strokes using segment-based translation
    const translateStrokes = async (strokes: any[], strokeType: string): Promise<any[]> => {
      // Ensure strokes is an array
      const strokesArray = this.ensureArray(strokes);
      
      if (strokesArray.length === 0) {
        return strokesArray;
      }
      
      // Check if there are any strokes with text to translate
      const hasTextToTranslate = strokesArray.some(s => s && s.text && typeof s.text === 'string' && s.text.trim().length > 0);
      
      if (!hasTextToTranslate) {
        return strokesArray;
      }
      
      try {
        // Translate strokes using segment-based approach - send all strokes
        const response: any = await firstValueFrom(this.http.post(`${connLink}/api/ai-translate/code-strokes`, {
          strokes: strokesArray,
          codingLangId: task.codingLangId || 1,
          sourceLangId: 1, // English
          targetLangId: targetLangId
        }));
        
        if (response && response.success && response.data && Array.isArray(response.data.strokes)) {
          return response.data.strokes;
        }
      } catch (error) {
        console.error(`Error translating ${strokeType} code strokes:`, error);
      }
      
      return strokesArray; // Return original on error
    };
    
    // Translate correctStrokes and userStrokes
    clonedTask.correctStrokes = await translateStrokes(clonedTask.correctStrokes || [], 'correctStrokes');
    clonedTask.userStrokes = await translateStrokes(clonedTask.userStrokes || [], 'userStrokes');
    
    return clonedTask;
  }

  private cloneWorkspaceTaskForLang(task: any, langId: number): any {
    return {
      ...task,
      id: undefined,
      subLevelId: undefined,
      langId,
      codingLangId: task?.codingLangId ?? 1,
      correctStrokes: this.cloneWorkspaceArray(task?.correctStrokes),
      userStrokes: this.cloneWorkspaceArray(task?.userStrokes),
      availableBlocks: this.cloneWorkspaceArray(task?.availableBlocks),
      validationRules: task?.validationRules
        ? JSON.parse(JSON.stringify(task.validationRules))
        : undefined,
      userStrokesLocked: task?.userStrokesLocked ?? true
    };
  }

  private cloneWorkspaceArray(value: any): any[] {
    const source = this.ensureArray(value);
    return source.map(item => ({ ...item }));
  }

  private ensureArray(value: any): any[] {
    if (!value) {
      return [];
    }
    if (Array.isArray(value)) {
      return value;
    }
    if (typeof value === 'string') {
      try {
        const parsed = JSON.parse(value);
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    }
    return [];
  }

  private getTaskLanguageId(task: any): number | null {
    return typeof task?.langId === 'number' ? task.langId : null;
  }

  private findSectionById(id: string | number | null): SectionState | undefined {
    if (id === null || id === undefined) {
      return undefined;
    }
    return this.sectionsState.find(section => this.getSectionIdentifier(section) === id);
  }

  private findLevelById(section: SectionState | undefined, id: string | number | null): LevelState | undefined {
    if (!section || id === null || id === undefined) {
      return undefined;
    }
    return section.levels.find(level => this.getLevelIdentifier(level) === id);
  }

  private findSubLevelById(level: LevelState | undefined, id: string | number | null): SubLevelState | undefined {
    if (!level || !level.subLevels || id === null || id === undefined) {
      return undefined;
    }
    return level.subLevels.find(subLevel => this.getSubLevelIdentifier(subLevel) === id);
  }

  private normalizeSubLevelState(subLevel: any): SubLevelState {
    const translations: SubLevelLangData[] = subLevel.translations || subLevel.subLevelLangs || [];
    const codingLangIds: number[] = Array.isArray(subLevel.codingLangIds) ? subLevel.codingLangIds : [];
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
      codeEditorData: subLevel.codeEditorData || null
    };
  }

  private cloneSections(sections: CourseSectionStructure[]): SectionState[] {
    return sections.map(section => {
      const cloned: SectionState = {
        id: section.id,
        tempId: section.tempId ?? this.generateId('section'),
        orderNum: section.orderNum,
        title: section.title,
        collapsed: section.collapsed ?? false,
        levels: (section.levels ?? []).map(level => {
          const levelState: LevelState = {
            id: level.id,
            tempId: level.tempId ?? this.generateId('level'),
            orderNum: level.orderNum,
            title: level.title || `Level ${level.orderNum}`,
            translations: level.translations || [],
            isActive: (level as any).isActive !== false,
            subLevels: (level as any).subLevels?.map((subLevel: any) => this.normalizeSubLevelState(subLevel))
          };
          if (levelState.subLevels) {
            this.normalizeSubLevels(levelState);
          }
          return levelState;
        }),
        translations: this.syncTranslations(section.translations, section.title)
      };
      this.normalizeLevels(cloned);
      return cloned;
    });
  }

  private syncTranslations(translations: CourseSectionTranslation[] = [], fallbackTitle?: string): CourseSectionTranslation[] {
    if (!this.languages?.length) {
      return translations;
    }

    const map = new Map<number, string>();
    translations.forEach(t => map.set(t['langId'], t['title']));

    const primaryId = this.languages[0]?.langId;

    return this.languages.map(lang => ({
      langId: lang.langId,
      title: map.get(lang.langId) ?? (lang.langId === primaryId ? fallbackTitle ?? '' : '')
    }));
  }

  private normalizeLevels(section: SectionState): void {
    section.levels.forEach((lvl, index) => {
      lvl.orderNum = index + 1;
      const currentTitle = lvl.title || this.getLevelTitle(lvl);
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

  private normalizeSubLevels(level: LevelState): void {
    if (!level.subLevels) return;
    level.subLevels.forEach((subLvl, index) => {
      subLvl.orderNum = index + 1;
    });
  }

  private generateId(prefix: 'section' | 'level' | 'sublevel'): string {
    return `${prefix}-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;
  }

  // Validation methods
  validateAllLevels(): void {
    this.validationCache.clear();
    this.sectionsState.forEach(section => {
      // Validate sub-levels first
      section.levels.forEach(level => {
        if (level.subLevels) {
          level.subLevels.forEach(subLevel => {
            const subLevelId = this.getSubLevelIdentifier(subLevel);
            const subValidation = this.validateSubLevel(subLevel);
            this.validationCache.set(`sublevel:${subLevelId}`, subValidation);
          });
        }
      });
      
      // Validate levels (includes cascading from sub-levels)
      section.levels.forEach(level => {
        const levelId = this.getLevelIdentifier(level);
        const validation = this.validateLevel(level);
        this.validationCache.set(`level:${levelId}`, validation);
      });
      
      // Validate sections (includes cascading from levels)
      const sectionId = this.getSectionIdentifier(section);
      const sectionValidation = this.validateSection(section);
      this.validationCache.set(`section:${sectionId}`, sectionValidation);
    });
  }

  validateLevel(level: LevelState): { hasIssues: boolean; issues: string[] } {
    const issues: string[] = [];
    const activeLanguages = this.languages.filter(lang => lang.isActive !== false);
    
    if (activeLanguages.length === 0) {
      return { hasIssues: false, issues: [] };
    }

    // Проверка переводов самого уровня
    activeLanguages.forEach(lang => {
      const translation = level.translations?.find(t => t.langId === lang.langId);
      if (!translation || !translation.title || translation.title.trim().length === 0) {
        issues.push(`Missing ${this.getLanguageName(lang.langId)} translation`);
      }
    });

    // Проверка наличия sub-level: если их нет, это проблема
    if (!level.subLevels || level.subLevels.length === 0) {
      issues.push('No sub-levels found (level must have at least one sub-level)');
    }

    // Каскадная проверка: собираем проблемы из sub-levels
    if (level.subLevels && level.subLevels.length > 0) {
      level.subLevels.forEach(subLevel => {
        const subLevelId = this.getSubLevelIdentifier(subLevel);
        const cached = this.validationCache.get(`sublevel:${subLevelId}`);
        if (cached && cached.hasIssues) {
          // Добавляем проблемы из sub-level, но группируем по языкам
          const subLevelTitle = this.getSubLevelTitle(subLevel);
          cached.issues.forEach(issue => {
            issues.push(`${subLevelTitle}: ${issue}`);
          });
        }
      });
    }

    return { hasIssues: issues.length > 0, issues };
  }

  validateSection(section: SectionState): { hasIssues: boolean; issues: string[] } {
    const issues: string[] = [];
    const activeLanguages = this.languages.filter(lang => lang.isActive !== false);
    
    if (activeLanguages.length === 0) {
      return { hasIssues: false, issues: [] };
    }

    // Проверка переводов самой секции
    activeLanguages.forEach(lang => {
      const translation = section.translations?.find(t => t.langId === lang.langId);
      if (!translation || !translation.title || translation.title.trim().length === 0) {
        issues.push(`Missing ${this.getLanguageName(lang.langId)} translation`);
      }
    });

    // Каскадная проверка: собираем проблемы из levels
    section.levels.forEach(level => {
      const levelId = this.getLevelIdentifier(level);
      const cached = this.validationCache.get(`level:${levelId}`);
      if (cached && cached.hasIssues) {
        const levelTitle = this.getLevelTitle(level);
        cached.issues.forEach(issue => {
          issues.push(`${levelTitle}: ${issue}`);
        });
      }
    });

    return { hasIssues: issues.length > 0, issues };
  }

  validateSubLevel(subLevel: SubLevelState): { hasIssues: boolean; issues: string[] } {
    const issues: string[] = [];
    const activeLanguages = this.languages.filter(lang => lang.isActive !== false);
    
    if (activeLanguages.length === 0) {
      return { hasIssues: false, issues: [] };
    }

    const translations = subLevel.translations || subLevel.subLevelLangs || [];
    const hasTaskByLang = new Map<number, boolean>();
    const hasContentByLang = new Map<number, boolean>();

    activeLanguages.forEach(lang => {
      const translation = translations.find(t => t.langId === lang.langId);
      
      // Проверка content (обязателен)
      const hasContent = translation?.content && translation.content.trim().length > 0 && translation.content !== '<p></p>';
      hasContentByLang.set(lang.langId, hasContent);
      if (!hasContent) {
        issues.push(`Missing ${this.getLanguageName(lang.langId)} content`);
      }

      // Проверка task (не обязателен, но если есть на одном языке, должен быть на другом)
      const hasTask = translation?.task && translation.task.trim().length > 0;
      hasTaskByLang.set(lang.langId, hasTask);
    });

    // Проверка согласованности task между языками
    const taskLanguages = Array.from(hasTaskByLang.entries()).filter(([_, has]) => has).map(([langId]) => langId);
    if (taskLanguages.length > 0 && taskLanguages.length < activeLanguages.length) {
      const missingTaskLangs = activeLanguages
        .filter(lang => !taskLanguages.includes(lang.langId))
        .map(lang => this.getLanguageName(lang.langId));
      issues.push(`Task exists but missing for: ${missingTaskLangs.join(', ')}`);
    }

    // Проверка code workspace (обязателен если есть task и hasTask включен)
    if (taskLanguages.length > 0 && subLevel.hasTask !== false) {
      const hasCodeWorkspace = subLevel.hasCodeEditor && 
                               Array.isArray(subLevel.codeEditorData) && 
                               subLevel.codeEditorData.length > 0;
      
      if (!hasCodeWorkspace) {
        issues.push('Missing code workspace (required when task exists)');
      } else {
        // Проверка что code workspace есть для всех языков где есть task
        taskLanguages.forEach(langId => {
          const hasWorkspaceForLang = Array.isArray(subLevel.codeEditorData) &&
            subLevel.codeEditorData.some((task: any) => 
              typeof task?.langId === 'number' && task.langId === langId
            );
          if (!hasWorkspaceForLang) {
            issues.push(`Missing code workspace for ${this.getLanguageName(langId)}`);
          }
        });
      }
    }

    return { hasIssues: issues.length > 0, issues };
  }

  hasSectionIssues(section: SectionState): boolean {
    const sectionId = this.getSectionIdentifier(section);
    const cached = this.validationCache.get(`section:${sectionId}`);
    if (cached) {
      return cached.hasIssues;
    }
    const validation = this.validateSection(section);
    this.validationCache.set(`section:${sectionId}`, validation);
    return validation.hasIssues;
  }

  getSectionIssues(section: SectionState): string[] {
    const sectionId = this.getSectionIdentifier(section);
    const cached = this.validationCache.get(`section:${sectionId}`);
    if (cached) {
      return cached.issues;
    }
    const validation = this.validateSection(section);
    this.validationCache.set(`section:${sectionId}`, validation);
    return validation.issues;
  }

  hasLevelIssues(level: LevelState): boolean {
    const levelId = this.getLevelIdentifier(level);
    const cached = this.validationCache.get(`level:${levelId}`);
    if (cached) {
      return cached.hasIssues;
    }
    const validation = this.validateLevel(level);
    this.validationCache.set(`level:${levelId}`, validation);
    return validation.hasIssues;
  }

  getLevelIssues(level: LevelState): string[] {
    const levelId = this.getLevelIdentifier(level);
    const cached = this.validationCache.get(`level:${levelId}`);
    if (cached) {
      return cached.issues;
    }
    const validation = this.validateLevel(level);
    this.validationCache.set(`level:${levelId}`, validation);
    return validation.issues;
  }

  hasSubLevelIssues(subLevel: SubLevelState): boolean {
    const subLevelId = this.getSubLevelIdentifier(subLevel);
    const cached = this.validationCache.get(`sublevel:${subLevelId}`);
    if (cached) {
      return cached.hasIssues;
    }
    const validation = this.validateSubLevel(subLevel);
    this.validationCache.set(`sublevel:${subLevelId}`, validation);
    return validation.hasIssues;
  }

  getSubLevelIssues(subLevel: SubLevelState): string[] {
    const subLevelId = this.getSubLevelIdentifier(subLevel);
    const cached = this.validationCache.get(`sublevel:${subLevelId}`);
    if (cached) {
      return cached.issues;
    }
    const validation = this.validateSubLevel(subLevel);
    this.validationCache.set(`sublevel:${subLevelId}`, validation);
    return validation.issues;
  }

  // Методы для проверки проблем по конкретному языку (для индикаторов на кнопках EN/FR)
  hasLanguageIssues(langId: number): boolean {
    for (const section of this.sectionsState) {
      // Проверка секции
      const sectionTranslation = section.translations?.find(t => t.langId === langId);
      if (!sectionTranslation || !sectionTranslation.title || sectionTranslation.title.trim().length === 0) {
        return true;
      }

      // Проверка уровней и sub-levels
      for (const level of section.levels) {
        const levelTranslation = level.translations?.find(t => t.langId === langId);
        if (!levelTranslation || !levelTranslation.title || levelTranslation.title.trim().length === 0) {
          return true;
        }

        if (level.subLevels) {
          for (const subLevel of level.subLevels) {
            const subLevelTranslation = subLevel.translations?.find(t => t.langId === langId) ||
                                       subLevel.subLevelLangs?.find(t => t.langId === langId);
            
            // Проверка content
            const hasContent = subLevelTranslation?.content && 
                             subLevelTranslation.content.trim().length > 0 && 
                             subLevelTranslation.content !== '<p></p>';
            if (!hasContent) {
              return true;
            }

            // Проверка task и code workspace (если есть task на другом языке)
            const hasTask = subLevelTranslation?.task && subLevelTranslation.task.trim().length > 0;
            const activeLanguages = this.languages.filter(lang => lang.isActive !== false);
            const hasTaskOnOtherLang = activeLanguages.some(lang => {
              if (lang.langId === langId) return false;
              const otherTranslation = subLevel.translations?.find(t => t.langId === lang.langId) ||
                                      subLevel.subLevelLangs?.find(t => t.langId === lang.langId);
              return otherTranslation?.task && otherTranslation.task.trim().length > 0;
            });

            if (hasTaskOnOtherLang && !hasTask) {
              return true;
            }

            if (hasTask || hasTaskOnOtherLang) {
              const hasCodeWorkspace = subLevel.hasCodeEditor &&
                                      Array.isArray(subLevel.codeEditorData) &&
                                      subLevel.codeEditorData.length > 0 &&
                                      subLevel.codeEditorData.some((task: any) => 
                                        typeof task?.langId === 'number' && task.langId === langId
                                      );
              if (!hasCodeWorkspace) {
                return true;
              }
            }
          }
        }
      }
    }
    return false;
  }

  updateSectionValidation(section: SectionState): void {
    const sectionId = this.getSectionIdentifier(section);
    const validation = this.validateSection(section);
    this.validationCache.set(`section:${sectionId}`, validation);
    this.cdr.markForCheck();
  }

  updateLevelValidation(level: LevelState, section?: SectionState): void {
    const levelId = this.getLevelIdentifier(level);
    const validation = this.validateLevel(level);
    this.validationCache.set(`level:${levelId}`, validation);
    
    // Обновляем валидацию родительской секции
    if (section) {
      this.updateSectionValidation(section);
    } else {
      // Ищем секцию содержащую этот уровень
      for (const sect of this.sectionsState) {
        if (sect.levels.some(l => this.getLevelIdentifier(l) === levelId)) {
          this.updateSectionValidation(sect);
          break;
        }
      }
    }
    
    this.cdr.markForCheck();
  }

  updateSubLevelValidation(subLevel: SubLevelState, level?: LevelState, section?: SectionState): void {
    const subLevelId = this.getSubLevelIdentifier(subLevel);
    const validation = this.validateSubLevel(subLevel);
    this.validationCache.set(`sublevel:${subLevelId}`, validation);
    
    // Обновляем валидацию родительского уровня
    if (level) {
      this.updateLevelValidation(level, section);
    } else {
      // Ищем уровень и секцию содержащие этот sub-level
      for (const sect of this.sectionsState) {
        for (const lvl of sect.levels) {
          if (lvl.subLevels?.some(sl => this.getSubLevelIdentifier(sl) === subLevelId)) {
            this.updateLevelValidation(lvl, sect);
            return;
          }
        }
      }
    }
    
    this.cdr.markForCheck();
  }


  // Сбор всех проблем
  private collectAllProblems(): ValidationProblem[] {
    const problems: ValidationProblem[] = [];
    
    this.sectionsState.forEach(section => {
      const sectionId = this.getSectionIdentifier(section);
      const sectionCached = this.validationCache.get(`section:${sectionId}`);
      
      // Проблемы секции (только собственные, без каскадных)
      if (sectionCached && sectionCached.hasIssues) {
        const sectionOwnIssues = sectionCached.issues.filter(issue => !issue.includes(':'));
        if (sectionOwnIssues.length > 0) {
          problems.push({
            type: 'section',
            sectionTitle: this.getSectionTitle(section),
            issues: sectionOwnIssues
          });
        }
      }
      
      // Проблемы уровней и sub-levels
      section.levels.forEach(level => {
        const levelId = this.getLevelIdentifier(level);
        const levelCached = this.validationCache.get(`level:${levelId}`);
        
        // Проблемы самого уровня (только собственные, без каскадных из sub-levels)
        if (levelCached && levelCached.hasIssues) {
          const levelOwnIssues = levelCached.issues.filter(issue => !issue.includes(':'));
          if (levelOwnIssues.length > 0) {
            problems.push({
              type: 'level',
              sectionTitle: this.getSectionTitle(section),
              levelTitle: this.getLevelTitle(level),
              issues: levelOwnIssues
            });
          }
        }
        
        // Проблемы sub-levels
        if (level.subLevels) {
          level.subLevels.forEach(subLevel => {
            const subLevelId = this.getSubLevelIdentifier(subLevel);
            const subLevelCached = this.validationCache.get(`sublevel:${subLevelId}`);
            
            if (subLevelCached && subLevelCached.hasIssues) {
              problems.push({
                type: 'sublevel',
                sectionTitle: this.getSectionTitle(section),
                levelTitle: this.getLevelTitle(level),
                subLevelTitle: this.getSubLevelTitle(subLevel),
                issues: subLevelCached.issues
              });
            }
          });
        }
      });
    });
    
    return problems;
  }

  // Автоматически устанавливает isActive: false для проблемных уровней
  private markIncompleteLevelsAsInactive(problems: ValidationProblem[]): void {
    const levelsToMarkInactive = new Set<string | number>();
    
    // Собираем все уровни с проблемами (как прямые проблемы уровня, так и проблемы sub-levels)
    problems.forEach(problem => {
      if (problem.type === 'level' || problem.type === 'sublevel') {
        if (problem.levelTitle) {
          // Находим уровень по названию и секции
          for (const section of this.sectionsState) {
            if (this.getSectionTitle(section) === problem.sectionTitle) {
              const level = section.levels.find(l => this.getLevelTitle(l) === problem.levelTitle);
              if (level) {
                levelsToMarkInactive.add(this.getLevelIdentifier(level));
                break;
              }
            }
          }
        }
      }
    });
    
    // Также проверяем уровни без sub-level
    for (const section of this.sectionsState) {
      for (const level of section.levels) {
        if (!level.subLevels || level.subLevels.length === 0) {
          levelsToMarkInactive.add(this.getLevelIdentifier(level));
        }
      }
    }
    
    // Устанавливаем isActive: false для проблемных уровней
    levelsToMarkInactive.forEach(levelId => {
      for (const section of this.sectionsState) {
        const level = section.levels.find(l => this.getLevelIdentifier(l) === levelId);
        if (level && level.isActive !== false) {
          level.isActive = false;
          break;
        }
      }
    });
  }

  // Форматирование сообщения с проблемами
  private formatProblemsMessage(problems: ValidationProblem[]): string {
    let message = 'Найдены следующие проблемы:\n\n';
    
    const sectionProblems = problems.filter(p => p.type === 'section');
    const levelProblems = problems.filter(p => p.type === 'level');
    const subLevelProblems = problems.filter(p => p.type === 'sublevel');
    
    // Проблемы секций
    if (sectionProblems.length > 0) {
      message += 'SECTION:\n';
      sectionProblems.forEach(problem => {
        message += `\n${problem.sectionTitle}:\n`;
        problem.issues.forEach(issue => {
          const formattedIssue = this.formatIssue(issue);
          message += `  - ${formattedIssue}\n`;
        });
      });
      message += '\n';
    }
    
    // Проблемы уровней
    if (levelProblems.length > 0) {
      message += 'LEVEL:\n';
      levelProblems.forEach(problem => {
        message += `\n${problem.sectionTitle} > ${problem.levelTitle}:\n`;
        problem.issues.forEach(issue => {
          const formattedIssue = this.formatIssue(issue);
          message += `  - ${formattedIssue}\n`;
        });
      });
      message += '\n';
    }
    
    // Проблемы sub-levels
    if (subLevelProblems.length > 0) {
      message += 'SUB-LEVEL:\n';
      subLevelProblems.forEach(problem => {
        message += `\n${problem.sectionTitle} > ${problem.levelTitle} > ${problem.subLevelTitle}:\n`;
        problem.issues.forEach(issue => {
          const formattedIssue = this.formatIssue(issue);
          message += `  - ${formattedIssue}\n`;
        });
      });
    }
    
    return message;
  }

  // Форматирование отдельной проблемы
  private formatIssue(issue: string): string {
    // Сохраняем информацию о языке для сообщений о контенте
    return issue
      .replace(/^Missing (.+?) content$/i, (match, langName) => `missing content on ${langName}`)
      .replace(/^Missing (.+?) translation$/i, (match, langName) => `missing translation on ${langName}`)
      .replace(/^Missing code workspace for (.+?)$/i, (match, langName) => `missing code workspace on ${langName}`)
      .replace(/^Missing code workspace \(required when task exists\)$/i, 'missing code workspace (required when task exists)')
      .replace(/^Task exists but missing for: (.+)$/i, (match, langs) => `missing task on ${langs}`)
      .replace(/^No sub-levels found \(level must have at least one sub-level\)$/i, 'no sub-levels found (level must have at least one sub-level)')
      .replace(/^(.+?): missing (.+?)$/i, (match, subLevel, issueText) => {
        // Если проблема начинается с названия sub-level, убираем его (уже показано в заголовке)
        return `missing ${issueText}`;
      });
  }

  private showInfoDialog(title: string, message: string): void {
    const isError = /error|failed/i.test(title);
    presentSnackBar(
      `${title}: ${message}`,
      isError ? SnackBarColor.DANGER : SnackBarColor.WARNING,
      this.snackBar,
      undefined,
      3200
    );
  }
}
