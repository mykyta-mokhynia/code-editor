import { Component, Input, Output, EventEmitter, CUSTOM_ELEMENTS_SCHEMA, OnInit, ViewChild, ViewChildren, AfterViewInit, OnChanges, SimpleChanges, OnDestroy, ChangeDetectorRef, QueryList, ElementRef, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { Subject, forkJoin, of } from 'rxjs';
import { debounceTime, switchMap, map, catchError } from 'rxjs/operators';
import { MatSnackBar } from '@angular/material/snack-bar';
import { ContentComponent } from '../content/content.component';
import { CodeEditorComponent } from '../code-editor/code-editor.component';
import { Stroke } from 'src/app/types';
import { ResultComponent } from '../result/result.component';
import { EditComponent } from '../edit/edit.component';
import { CodingLanguages } from 'node/src/models/enums/coding-languages.enum';
import { SubLevelComplete } from 'node/src/types';
import { SubLevelService } from '../../services/api/user/sub-level.service';
import { LevelService } from '../../services/api/user/level.service';
import { presentSnackBar } from 'src/global';
import { SnackBarColor } from '../../types/enums/snackbar-color.enum';
import { AllLangAvailableData } from 'node/src/models/business/coding_languages';
import { CodeAssemblerService } from '../../services/result/code-assembler.service';
import { ValidationOrchestratorService } from '../../services/result/validation-orchestrator.service';
import { TaskCheckService, CheckTaskResponse, ValidationError } from '../../services/api/user/task-check.service';
import { AiAssistantAction, AiAssistantService, AiLevelHelpRequest, AiLevelHelpResult } from '../../services/api/user/ai-assistant.service';

export interface FlatSlide {
  subLevelIndex: number;
  mode: 'content' | 'editor' | 'result';
  subLevel: SubLevelComplete;
}

interface AiActionOption {
  id: AiAssistantAction;
  label: string;
}

const AI_LOADING_MIN_MS = 450;
const AI_SECRET_PATTERN = /(([A-Z0-9_]{2,}|api[_-]?key|secret|token|password|passwd|bearer|authorization|private[_-]?key)\s*[:=]\s*["']?[^\s"']{6,}["']?)|(sk-[a-zA-Z0-9_-]{12,}|AIza[0-9A-Za-z_-]{20,}|ghp_[0-9A-Za-z]{20,}|-----BEGIN [A-Z ]+ PRIVATE KEY-----)/i;

@Component({
  selector: 'level',
  templateUrl: './level.component.html',
  styleUrls: ['./level.component.scss'],
  standalone: true,
  imports: [CommonModule, FormsModule, ContentComponent, CodeEditorComponent, ResultComponent],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class LevelComponent implements OnInit, AfterViewInit, OnChanges, OnDestroy {
  @Input() levelId: number | null = null;
  @Input() levelOrderInSection: number | null = null;
  @Input() levelSectionOrder: number | null = null;
  @Input() levelSectionTitle: string | null = null;
  @Input() courseTitle: string | null = null;
  @Input() subLevels: SubLevelComplete[] | null = null;
  @Input() userId: number | null = null;
  @Input() isLevelCompleted: boolean = false;
  @Output() goBack = new EventEmitter<void>();
  @Output() levelCompleted = new EventEmitter<number>();

  @ViewChild('mainSwiper', { static: false }) mainSwiper!: ElementRef;
  @ViewChildren(CodeEditorComponent) codeEditors!: QueryList<CodeEditorComponent>;
  @ViewChild(ResultComponent) resultComponent!: ResultComponent;

  currentSubLevelIndex = 0;
  currentMode: 'content' | 'editor' | 'result' = 'content';
  public _currentCodeData: any[] = [];
  private lastLoadedSubLevelId: number | null = null;
  private lastLoadedSubLevelIndex: number | null = null;
  selectedLanguage: number = 1;
  isCurrentSubLevelValidated = false;
  canProceedToNext = false;

  codingLanguages = CodingLanguages;
  isTextMode = false;
  isShowcaseMode = false;

  flatSlides: FlatSlide[] = [];
  currentFlatIndex = 0;
  isSwiperReady = false;

  // Result component inputs - avoid calling heavy getters in template
  public htmlContentForResult = '';
  public cssContentForResult = '';
  public jsContentForResult = '';
  public previewVersion = 0;
  public currentCompilationOutput: any = null;
  public lastValidationResponse: CheckTaskResponse | null = null;

  // Edit modal properties
  isEditModalOpen = false;
  editingStroke: any = null;
  currentEditAllowData: any = null;

  private validationSubject = new Subject<void>();

  constructor(
    private http: HttpClient,
    private cdr: ChangeDetectorRef,
    private subLevelService: SubLevelService,
    private matSnackBar: MatSnackBar,
    private codeAssembler: CodeAssemblerService,
    private validator: ValidationOrchestratorService,
    private taskCheckService: TaskCheckService,
    private aiAssistantService: AiAssistantService,
  ) { }

  ngOnInit() {
    // Устанавливаем статус завершения уровня
    this.isLevelCompleted = this.isLevelCompleted;

    if (this.subLevels && this.subLevels.length > 0) {
      this.rebuildFlatSlides();
      // Инициализируем данные для первого sub-level
      this.updateCurrentSubLevelData();
      // Мы не вызываем updateUIAfterSlideChange здесь, 
      // чтобы дождаться готовности Swiper в AfterViewInit
      this.cdr.markForCheck();
    }

    // Add click listener to close popup when clicking outside
    document.addEventListener('click', this.handleDocumentClick);


  }

  private handleDocumentClick = (event: MouseEvent): void => {
    if (this.showTaskPopup && this.currentMode === 'editor') {
      const target = event.target as HTMLElement;
      const popup = document.querySelector('.task-popup');
      const taskBtn = document.querySelector('.task-btn');

      if (popup && taskBtn && !popup.contains(target) && !taskBtn.contains(target)) {
        this.closeTaskPopup();
      }
    }

    if (this.showAiPopup && this.currentMode === 'editor') {
      const target = event.target as HTMLElement;
      const popup = document.querySelector('.ai-popup');
      const hintBtn = document.querySelector('.hint-btn');

      if (popup && hintBtn && !popup.contains(target) && !hintBtn.contains(target)) {
        this.closeAiPopup();
      }
    }
  }

  ngAfterViewInit() {
    const swiperEl = this.mainSwiper?.nativeElement;

    // Функция инициализации после готовности Swiper
    const onSwiperReady = () => {
      if (this.isSwiperReady) return;

      this.isSwiperReady = true;
      if (this.subLevels && this.subLevels.length > 0) {
        this.updateUIAfterSlideChange();
        this.syncSwiperWithFlatIndex();
      }
      this.cdr.detectChanges();
    };

    if (swiperEl) {
      // Swiper Web Component может быть уже инициализирован
      if (swiperEl.swiper) {
        onSwiperReady();
      } else {
        // Слушаем событие инициализации
        swiperEl.addEventListener('swiperinit', onSwiperReady);
        // Фолбэк на случай, если событие не сработает
        setTimeout(() => onSwiperReady(), 500);
      }

      // Добавляем нативный слушатель для смены слайдов
      swiperEl.addEventListener('swiperslidechange', (e: any) => this.onFlatSlideChange(e));
    } else {
      // Если элемента нет, просто запускаем через задержку
      setTimeout(() => onSwiperReady(), 300);
    }
  }

  ngOnChanges(changes: SimpleChanges): void {
    // Обрабатываем изменения subLevels даже если компонент уже инициализирован
    if (changes['subLevels']) {
      const currentValue = changes['subLevels'].currentValue;

      if (currentValue && Array.isArray(currentValue) && currentValue.length > 0) {

        // Сохраняем текущее состояние для восстановления позиции
        const prevSubLevelIndex = this.currentSubLevelIndex;
        const prevMode = this.currentMode;

        this.rebuildFlatSlides();

        // Пытаемся найти тот же (subLevelIndex, mode) в новом наборе слайдов
        const matchingIndex = this.flatSlides.findIndex(
          s => s.subLevelIndex === prevSubLevelIndex && s.mode === prevMode
        );

        if (matchingIndex !== -1) {
          this.currentFlatIndex = matchingIndex;
        } else {
          // Фолбэк: тот же subLevel, но режим контента
          const fallbackIndex = this.flatSlides.findIndex(
            s => s.subLevelIndex === prevSubLevelIndex && s.mode === 'content'
          );
          this.currentFlatIndex = fallbackIndex !== -1 ? fallbackIndex : 0;
        }

        this.updateUIAfterSlideChange();

        // Синхронизируем Swiper если он готов
        if (this.isSwiperReady) {
          setTimeout(() => this.syncSwiperWithFlatIndex(), 0);
        }

        this.cdr.detectChanges();
      } else if (currentValue) {
        // Validation log removed
      }
    }

    // Также обрабатываем изменения других входных данных
    if (changes['isLevelCompleted']) {
      this.cdr.markForCheck();
    }
  }

  ngOnDestroy() {
    this._currentCodeData = [];
    this.flatSlides = [];
    this.lastLoadedSubLevelId = null;
    this.lastLoadedSubLevelIndex = null;
    this.closeEditModal();
    this.closeTaskModal();
    this.closeTaskPopup();
    this.closeAiPopup();
    // Удаляем слушатели событий
    document.removeEventListener('click', this.handleDocumentClick);
  }

  private rebuildFlatSlides(): void {
    if (!this.subLevels) {
      return;
    }

    this.flatSlides = [];
    this.subLevels.forEach((subLevel, index) => {
      const hasTask = this.hasTaskForSubLevel(subLevel);

      // Content slide - always present
      this.flatSlides.push({
        subLevelIndex: index,
        mode: 'content',
        subLevel: subLevel
      });

      // Editor and Result slides - only if task is enabled
      if (hasTask) {
        this.flatSlides.push({
          subLevelIndex: index,
          mode: 'editor',
          subLevel: subLevel
        });
        this.flatSlides.push({
          subLevelIndex: index,
          mode: 'result',
          subLevel: subLevel
        });
      }
    });
  }

  trackBySlide(index: number, slide: any): string {
    return `${slide.subLevelIndex}-${slide.mode}`;
  }

  // Edit Modal Methods
  openEditModal(stroke: any): void {
    if (this.isEditModalOpen) return;

    this.editingStroke = stroke;
    // Prepare allow data for edit component - используем _currentCodeData!
    const currentLangData = this._currentCodeData?.find(d => d.codingLangId === this.selectedLanguage);
    this.currentEditAllowData = this.getCodingAllowData(this.selectedLanguage, currentLangData);
    this.isEditModalOpen = true;
  }

  closeEditModal(): void {
    this.isEditModalOpen = false;
    this.editingStroke = null;
    this.currentEditAllowData = null;
  }

  saveEdit(data: any): void {
    if (this.editingStroke) {
      // Найти правильный редактор по selectedLanguage
      const currentEditor = this.getCurrentCodeEditor();

      if (currentEditor) {
        // Update the stroke with the new data
        if (data) {
          if (this.editingStroke.value) {
            Object.assign(this.editingStroke.value, data);
          } else {
            this.editingStroke.value = data;
          }
        }

        // currentEditor.updateStroke(this.editingStroke); // Method doesn't exist on CodeEditorComponent
        this.closeEditModal();
        // Sync result inputs and bump version after edit
        this.syncResultInputsFromCurrent();
        this.bumpPreviewVersion();
        this.cdr.markForCheck();
      }
    }
  }

  onEditCancel(): void {
    this.closeEditModal();
  }

  onEditDelete(): void {
    if (this.editingStroke) {
      const currentEditor = this.getCurrentCodeEditor();

      if (currentEditor) {
        // Find and delete the stroke from code editor
        const strokes = (currentEditor as any).strokes;
        if (strokes) {
          const index = strokes.findIndex((s: any) => s.id === this.editingStroke.id);
          if (index !== -1) {
            strokes.splice(index, 1);
            // currentEditor.getCurrentData(); // Trigger data update // Method doesn't exist on CodeEditorComponent
          }
        }
        this.closeEditModal();
        this.syncResultInputsFromCurrent();
        this.bumpPreviewVersion();
        this.cdr.markForCheck();
      }
    }
  }

  // Check if we're on the last sub-level
  get isLastSubLevel(): boolean {
    return this.subLevels ? this.currentSubLevelIndex >= this.subLevels.length - 1 : false;
  }

  // Check if current sub-level is completed and validated
  // Complete level should show:
  // - On last sub-level on content, only if it has no task
  // - On last sub-level on result, only if it has task
  get canCompleteLevel(): boolean {
    if (!this.isLastSubLevel) {
      return false;
    }

    const currentSubLevel = this.currentSubLevel;
    const hasTask = currentSubLevel ? this.hasTaskForSubLevel(currentSubLevel) : false;

    // If on content and no task - can complete
    if (this.currentMode === 'content' && !hasTask) {
      return true;
    }

    // If on result and has task - can complete (if validated)
    if (this.currentMode === 'result' && hasTask) {
      return this.canProceedToNext && this.isCurrentSubLevelValidated;
    }

    // Otherwise - cannot complete
    return false;
  }

  // Check if continue button should be enabled
  get canClickContinue(): boolean {
    if (!this.subLevels) {
      return false;
    }

    const currentSubLevel = this.currentSubLevel;
    const hasTask = currentSubLevel ? this.hasTaskForSubLevel(currentSubLevel) : false;

    // If last sub-level
    if (this.isLastSubLevel) {
      // - On content with task - always enabled (to show task modal)
      if (this.currentMode === 'content' && hasTask) {
        return true;
      }

      // - On editor with task - always enabled (to go to result)
      if (this.currentMode === 'editor' && hasTask) {
        return true;
      }

      // - On content without task - always enabled (to complete level)
      if (this.currentMode === 'content' && !hasTask) {
        return true;
      }

      // - On result with task - enabled only if validated (to complete level)
      if (this.currentMode === 'result' && hasTask) {
        return this.canProceedToNext && this.isCurrentSubLevelValidated;
      }

      // Otherwise - disabled
      return false;
    }

    // If not last sub-level:

    // If task is disabled, always allow continue
    if (!this.isTaskEnabled) {
      return true;
    }

    // - On content with task - always enabled (to show task modal)
    if (this.currentMode === 'content' && this.isTaskEnabled) {
      return true;
    }

    // - On editor with task - always enabled (to go to result)
    if (this.currentMode === 'editor' && this.isTaskEnabled) {
      return true;
    }

    // - Otherwise - enabled only if can proceed
    return this.canProceedToNext;
  }

  get currentSubLevel(): SubLevelComplete | null {
    if (!this.subLevels || this.subLevels.length === 0) {
      return null;
    }
    return this.subLevels[this.currentSubLevelIndex] ?? null;
  }

  // Проверка, включен ли task для текущего sub-level
  get isTaskEnabled(): boolean {
    const subLevel = this.currentSubLevel;
    if (!subLevel) {
      return false;
    }
    // includeTask может быть undefined (по умолчанию true), false (отключено), или true (включено)
    const includeTask = subLevel.subLevel.includeTask;
    // Если includeTask явно равен false, то task отключен
    // Если includeTask === true или undefined, то task включен (по умолчанию)
    return includeTask !== false;
  }

  // Проверка, есть ли task для конкретного sub-level (для использования в шаблоне)
  hasTaskForSubLevel(subLevel: SubLevelComplete): boolean {
    if (!subLevel) {
      return false;
    }
    // Проверяем includeTask и наличие задач
    const includeTask = subLevel.subLevel.includeTask;
    const hasTasks = subLevel.subLevelTasks && subLevel.subLevelTasks.length > 0;

    // Task включен если includeTask !== false И есть задачи
    return includeTask !== false && hasTasks;
  }

  describeCodingLanguages(tasks: any[]): string {
    if (!tasks || !tasks.length) {
      return 'Content only';
    }
    const enumMap = CodingLanguages as unknown as Record<number, string>;
    const labels = tasks
      .map(task => enumMap[task.codingLangId] || `Lang ${task.codingLangId}`)
      .filter(Boolean);
    return Array.from(new Set(labels)).join(', ');
  }

  selectLanguage(codingLangId: number): void {
    this.selectedLanguage = codingLangId;
    this.navigateToLanguageSlide(codingLangId);
    // Sync result inputs and bump version after language selection
    this.syncResultInputsFromCurrent();
    this.bumpPreviewVersion();
    this.cdr.markForCheck();
  }

  toggleTextMode(): void {
    this.isTextMode = !this.isTextMode;
    this.cdr.markForCheck();
  }

  private navigateToLanguageSlide(codingLangId: number): void {
    // Используем _currentCodeData вместо currentSubLevel.subLevelData!
    if (this._currentCodeData && this._currentCodeData.length > 0) {
      const languageIndex = this._currentCodeData.findIndex(
        lang => lang.codingLangId === codingLangId
      );

      if (languageIndex !== -1) {
        // Find the active editor-swiper in the DOM
        const editorSwiper = this.mainSwiper.nativeElement.querySelector('.swiper-slide-active .editor-swiper');
        if (editorSwiper && editorSwiper.swiper) {
          editorSwiper.swiper.slideTo(languageIndex);
        }
        // Sync result inputs and bump version after language change
        this.syncResultInputsFromCurrent();
        this.bumpPreviewVersion();
        this.cdr.markForCheck();
      }
    }
  }

  get progressPercentage(): number {
    if (!this.subLevels || this.subLevels.length === 0) return 0;
    return ((this.currentSubLevelIndex + 1) / this.subLevels.length) * 100;
  }

  onEditorSlideChange(event: any): void {
    const swiper = event.target.swiper || event.target;
    if (!swiper) return;

    // activeIndex corresponds to the language in _currentCodeData
    const activeIndex = swiper.activeIndex;

    if (this._currentCodeData && this._currentCodeData[activeIndex]) {
      this.selectedLanguage = this._currentCodeData[activeIndex].codingLangId;
      this.syncResultInputsFromCurrent();
      this.bumpPreviewVersion();
      this.cdr.markForCheck();
    }
  }

  private updateCurrentSubLevelData(force: boolean = false): void {
    const activeSubLevel = this.currentSubLevel;
    const currentId = activeSubLevel?.subLevel?.id;
    const currentIndex = this.currentSubLevelIndex;

    // Если данные для ЭТОГО sub-level уже загружены и мы не форсируем обновление, 
    // не трогаем их, чтобы не перезатереть введенный пользователем код
    // Проверяем и ID, и индекс для надежности
    if (this.lastLoadedSubLevelId === currentId &&
      this.lastLoadedSubLevelIndex === currentIndex &&
      !force && currentId !== undefined) {
      return;
    }

    const tasks = activeSubLevel?.subLevelTasks ?? [];

    if (!tasks.length) {
      this._currentCodeData = [];
      this.lastLoadedSubLevelId = currentId ?? null;
      this.lastLoadedSubLevelIndex = currentIndex;
      this.selectedLanguage = 1;
      this.compileCurrentCode();
      return;
    }

    this._currentCodeData = tasks.map(task => this.convertTaskToCodeData(task));
    this.lastLoadedSubLevelId = currentId ?? null;
    this.lastLoadedSubLevelIndex = currentIndex;
    this.selectedLanguage = this._currentCodeData[0]?.codingLangId ?? 1;
    this.compileCurrentCode();
    this.cdr.markForCheck();
  }

  // Преобразует задачу в структуру данных для компонента
  private convertTaskToCodeData(task: any): any {
    const userStrokes = this.parseJsonSafely(task.userStrokes, []);
    const correctStrokes = this.parseJsonSafely(task.correctStrokes, []);
    const availableBlocks = this.parseJsonSafely(task.availableBlocks, []);
    const validationRules = this.parseJsonSafely(task.validationRules, {});

    // Бэкенд может возвращать langId или codingLangId
    const langId = task.codingLangId ?? task.langId ?? 1;

    return {
      id: task.id,
      codingLangId: langId,
      langId: langId, // Для совместимости
      validationRules,
      userStrokes,      // Stroke[]
      correctStrokes,   // Stroke[]
      availableBlocks   // Stroke[]
    };
  }

  private parseJsonSafely(data: any, fallback: any): any {
    if (data === null || data === undefined) return fallback;
    if (typeof data === 'string') {
      try {
        const parsed = JSON.parse(data);
        return parsed ?? fallback;
      } catch (e) {
        console.error('LevelComponent: Failed to parse JSON field', e, data);
        return fallback;
      }
    }
    return data;
  }

  // Получает текущие strokes из редактора и обновляет _currentCodeData
  // Получает текущие strokes из редактора и обновляет _currentCodeData
  syncStrokesFromEditor(): void {
    if (!this.codeEditors || !this._currentCodeData) {
      return;
    }

    const allEditors = this.codeEditors.toArray();
    // Filter to only use editors for the current sub-level to avoid cross-sublevel data contamination
    const editors = allEditors.filter(e => e.subLevelIndex === this.currentSubLevelIndex);

    // Iterate over _currentCodeData and find matching editor by codingLangId
    this._currentCodeData.forEach((data) => {
      // Find strictly matching editor for this language within current sub-level
      const editor = editors.find(e => e.codingLangId === data.codingLangId);
      if (editor) {
        data.userStrokes = [...(editor.strokes || [])];
      }
    });

    // Компилируем обновленный код
    this.compileCurrentCode();
    this.bumpPreviewVersion();
    this.cdr.markForCheck();
  }

  /**
   * Получить текущий активный редактор по selectedLanguage
   */
  private getCurrentCodeEditor(): CodeEditorComponent | undefined {
    if (!this.codeEditors || this.codeEditors.length === 0) {
      return undefined;
    }

    // Найти редактор в текущем sub-level по выбранному языку
    const allEditors = this.codeEditors.toArray();
    const editorsInCurrentSubLevel = allEditors.filter(e => e.subLevelIndex === this.currentSubLevelIndex);

    return editorsInCurrentSubLevel.find(item => item.codingLangId === this.selectedLanguage);
  }

  // Компилирует код из strokes в строки кода
  private collectValidationRules(): any {
    const rules: any = { html: [], css: [], js: [] };

    if (!this._currentCodeData) return rules;

    this._currentCodeData.forEach(data => {
      let ruleData = data.validationRules;

      // Parse if string
      if (typeof ruleData === 'string') {
        try {
          ruleData = JSON.parse(ruleData);
        } catch (e) {
          console.warn('Failed to parse validation rules', e);
          return;
        }
      }

      if (!ruleData) return;

      if (ruleData.html) rules.html.push(...ruleData.html);
      if (ruleData.css) rules.css.push(...ruleData.css);
      if (ruleData.js) rules.js.push(...ruleData.js);
    });

    return rules;
  }

  private compileCurrentCode(): void {
    if (!this._currentCodeData || this._currentCodeData.length === 0) {
      this.htmlContentForResult = '';
      this.cssContentForResult = '';
      this.jsContentForResult = '';
      this.currentCompilationOutput = null;
      return;
    }

    // Helper to extract text from strokes
    const extractCode = (langId: number): string => {
      const langData = this._currentCodeData.find(d => d.codingLangId === langId);
      if (!langData || !langData.userStrokes) return '';

      return langData.userStrokes
        .map((s: any) => s.text || '')
        .join('\n');
    };

    const htmlCode = extractCode(CodingLanguages.HTML);
    const cssCode = extractCode(CodingLanguages.CSS);
    const jsCode = extractCode(CodingLanguages.JS);

    this.htmlContentForResult = htmlCode;
    this.cssContentForResult = cssCode;
    this.jsContentForResult = jsCode;

    // Collect validation rules
    const rules = this.collectValidationRules();

    const [syntaxValid, details] = this.validator.validateAll(htmlCode, cssCode, jsCode, rules);

    // Assemble final HTML with script injection
    const assembledHtml = this.codeAssembler.assemble(htmlCode, cssCode, jsCode);

    this.currentCompilationOutput = {
      success: syntaxValid,
      result: {
        html: { content: htmlCode, errors: details.htmlErrors },
        css: { content: cssCode, errors: details.cssErrors },
        js: { content: jsCode, errors: details.jsErrors },
        assembled: assembledHtml
      }
    };

    // Populate local preview into lastValidationResponse if backend hasn't responded yet
    // or if we're in 'draft' mode. This restores live preview.
    const localErrors: ValidationError[] = [];
    if (details.htmlErrors) localErrors.push(...details.htmlErrors.map((e: any) => ({ ...e, type: 'val-error' as any })));
    if (details.cssErrors) localErrors.push(...details.cssErrors.map((e: any) => ({ ...e, type: 'val-error' as any })));
    if (details.jsErrors) localErrors.push(...details.jsErrors.map((e: any) => ({ ...e, type: 'val-error' as any })));

    if (!this.lastValidationResponse || !this.lastValidationResponse.passed) {
      this.lastValidationResponse = {
        passed: false,
        errors: localErrors,
        outputs: {
          display: assembledHtml,
          console: []
        },
        meta: {
          projectType: 'html',
          langs: ['html', 'css', 'javascript']
        }
      };
    } else {
      // If we already have a passed backend response, just update the display to reflect live changes
      this.lastValidationResponse = {
        ...this.lastValidationResponse,
        outputs: {
          ...this.lastValidationResponse.outputs,
          display: assembledHtml
        }
      };
    }

    this.cdr.markForCheck();

    this.bumpPreviewVersion();

    // Trigger backend validation if syntax passes
    this.isCurrentSubLevelValidated = false;
    this.canProceedToNext = false;

    if (syntaxValid) {
      if (this.isTaskEnabled) {
        this.validateWithBackend();
      }
    }
    this.cdr.markForCheck();
  }

  // Validates all tasks with backend
  private validateWithBackend(): void {
    const taskId = this.currentSubLevel?.subLevelTasks?.[0]?.id;
    if (!taskId) return;

    // Collect all strokes from all active editors
    const allStrokes: any[] = [];
    this._currentCodeData.forEach(data => {
      if (data.userStrokes) {
        allStrokes.push(...data.userStrokes.map((s: any) => ({
          ...s,
          langId: data.codingLangId
        })));
      }
    });

    this.taskCheckService.checkTask(taskId, allStrokes).subscribe({
      next: (res) => {
        this.lastValidationResponse = res;
        this.isCurrentSubLevelValidated = res.passed;
        this.canProceedToNext = res.passed;
        this.cdr.markForCheck();
      },
      error: (err) => {
        console.error('Backend validation failed', err);
        presentSnackBar('Validation error. Please try again.', SnackBarColor.DANGER, this.matSnackBar);
      }
    });
  }

  // Синхронизирует данные для result component
  private syncResultInputsFromCurrent(): void {
    if (!this.codeEditors || !this._currentCodeData) {
      return;
    }

    const allEditors = this.codeEditors.toArray();
    // Filter to only use editors for the current sub-level
    const editors = allEditors.filter(e => e.subLevelIndex === this.currentSubLevelIndex);

    // Sync strokes from matching editors
    this._currentCodeData.forEach((data) => {
      const editor = editors.find(e => e.codingLangId === data.codingLangId);
      if (editor) {
        data.userStrokes = [...(editor.strokes || [])];
      }
    });

    this.compileCurrentCode();
    this.bumpPreviewVersion();
  }

  toggleMode(): void {
    if (this.currentMode === 'content') {
      this.goToSlideByMode('editor');
    } else if (this.currentMode === 'editor') {
      this.goToSlideByMode('result');
    } else {
      this.goToSlideByMode('content');
    }
  }

  toggleShowcaseMode(): void {
    this.isShowcaseMode = !this.isShowcaseMode;
    this.cdr.markForCheck();
  }

  goToNextSlide(): void {
    if (this.currentFlatIndex < this.flatSlides.length - 1) {
      this.currentFlatIndex++;
      this.syncSwiperWithFlatIndex();
    }
  }

  goToPreviousSlide(): void {
    if (this.currentFlatIndex > 0) {
      this.currentFlatIndex--;
      this.syncSwiperWithFlatIndex();
    }
  }

  private syncSwiperWithFlatIndex(): void {
    if (this.mainSwiper?.nativeElement?.swiper) {
      const swiper = this.mainSwiper.nativeElement.swiper;
      if (swiper.activeIndex !== this.currentFlatIndex) {
        swiper.slideTo(this.currentFlatIndex);
      }
      // ОБЯЗАТЕЛЬНО обновляем состояние, так как событие slidechange 
      // может не сработать при программном переключении или сработать не сразу
      this.updateUIAfterSlideChange();
    }
  }

  onFlatSlideChange(event: any): void {
    const swiper = event.target.swiper || event.detail?.[0]; // Разные способы доступа к swiper в событиях
    if (!swiper) return;

    if (this.currentFlatIndex !== swiper.activeIndex) {
      this.currentFlatIndex = swiper.activeIndex;
      this.updateUIAfterSlideChange();
      this.cdr.detectChanges();
    }
  }

  private updateUIAfterSlideChange(): void {
    const activeSlide = this.flatSlides[this.currentFlatIndex];
    if (activeSlide) {
      const oldIndex = this.currentSubLevelIndex;
      this.currentSubLevelIndex = activeSlide.subLevelIndex;
      this.currentMode = activeSlide.mode;

      // Сразу подгружаем данные для нового sub-level, даже если мы еще на слайде контента.
      // Это позволяет предзагруженным Swiper-ом редакторам получить данные заранее.
      if (this.currentSubLevelIndex !== oldIndex || (this.currentMode === 'editor' && !this._currentCodeData?.length)) {
        this.updateCurrentSubLevelData();
      }

      const currentSL = this.currentSubLevel;

      if (this.currentMode === 'editor' || this.currentMode === 'result') {
        const previousId = this.lastLoadedSubLevelId;
        const previousSubIndex = this.lastLoadedSubLevelIndex;

        this.updateCurrentSubLevelData();

        const newId = this.lastLoadedSubLevelId;
        const newSubIndex = this.lastLoadedSubLevelIndex;

        // Sync from UI only if we stay on the same sub-level
        if (previousId === newId && previousSubIndex === newSubIndex && newId !== null) {
          this.syncResultInputsFromCurrent();
        }
      }

      if (this.currentMode === 'result') {
        this.bumpPreviewVersion();
      }

      if (this.currentMode !== 'editor') {
        this.closeAiPopup();
      }
    } else {
      console.error('LevelComponent: No flat slide found at index', this.currentFlatIndex);
    }
  }

  goToSlideByMode(mode: 'content' | 'editor' | 'result'): void {
    const targetIndex = this.flatSlides.findIndex(
      s => s.subLevelIndex === this.currentSubLevelIndex && s.mode === mode
    );
    if (targetIndex !== -1) {
      this.currentFlatIndex = targetIndex;
      this.syncSwiperWithFlatIndex();
    }
  }

  goToNextSubLevel(): void {
    if (!this.subLevels || this.currentSubLevelIndex >= this.subLevels.length - 1) {
      // This is the last sub-level, complete the level
      if (this.canCompleteLevel) {
        this.completeLevel();
      } else {
        presentSnackBar('Please complete the current sub-level correctly before completing the level.', SnackBarColor.DANGER, this.matSnackBar);
      }
      return;
    }

    if (this.isTaskEnabled && !this.canProceedToNext) {
      presentSnackBar('Please complete the current sub-level correctly before proceeding to the next one.', SnackBarColor.DANGER, this.matSnackBar);
      return;
    }

    this.currentMode = 'content';

    // Потом переходим на следующий sub_level
    this.currentSubLevelIndex++;
    this.goToSlideByMode('content');

    setTimeout(() => {
      this.updateUIAfterNavigation();
      this.updateCurrentSubLevelData(true); // Форсируем обновление для НОВОГО sub-level
      this.bumpPreviewVersion();
      this.cdr.markForCheck();
    }, 100);
  }

  // Complete the current level
  // Просто эмитим событие - обработка с setLevelComplete происходит в родительском компоненте (home.page)
  private completeLevel(): void {
    if (!this.levelId) {
      console.error('Cannot complete level: missing levelId');
      presentSnackBar('Cannot complete level: missing required data', SnackBarColor.DANGER, this.matSnackBar);
      return;
    }

    // Эмитим событие - родительский компонент обработает обновление через setLevelComplete
    this.levelCompleted.emit(this.levelId);

    const displayLevelNumber = this.levelOrderInSection ?? this.levelId;
    const displaySectionNumber = this.levelSectionOrder ?? null;
    const completionText = displaySectionNumber !== null
      ? `Section ${displaySectionNumber} • Level ${displayLevelNumber} completed`
      : `Level ${displayLevelNumber} completed`;

    // Показываем сообщение об успехе
    presentSnackBar(
      `🎉 ${completionText}`,
      SnackBarColor.SUCCESS,
      this.matSnackBar,
      'Close',
      5000
    );
  }

  goToPreviousSubLevel(): void {
    if (this.currentSubLevelIndex <= 0) {
      presentSnackBar('This is the first sub-level in this level', SnackBarColor.DANGER, this.matSnackBar);
      return;
    }

    this.currentMode = 'content';

    // Потом переходим на предыдущий sub_level
    this.currentSubLevelIndex--;
    this.goToSlideByMode('content');

    setTimeout(() => {
      this.updateUIAfterNavigation();
      this.updateCurrentSubLevelData(true); // Форсируем обновление для НОВОГО sub-level
      this.bumpPreviewVersion();
      this.cdr.markForCheck();
    }, 100);
  }

  onCodeDataChanged(newData: any[]) {
    this.cdr.markForCheck();
  }

  getCodingStrokes(codingLangId: number, data: any): Stroke[] {
    if (!data?.userStrokes) return [];
    // userStrokes уже является массивом Stroke[]
    return Array.isArray(data.userStrokes) ? data.userStrokes : [];
  }

  getCodingAllowData(codingLangId: number, data: any): AllLangAvailableData[] {
    // availableBlocks с бэка уже является AllLangAvailableData[]
    if (!data?.availableBlocks || !Array.isArray(data.availableBlocks)) {
      return [];
    }

    return data.availableBlocks as AllLangAvailableData[];
  }




  private updateUIAfterNavigation(): void {
    this.isCurrentSubLevelValidated = false;
    this.canProceedToNext = false;
    this.lastValidationResponse = null;
  }

  // Cleanup: removed getCurrentSubLevelSwiper, goToMainSlide, and refreshSwipers

  private bumpPreviewVersion(): void {
    this.previewVersion++;
  }


  handleContinueClick(): void {
    if (this.canCompleteLevel) {
      this.completeLevel();
      return;
    }

    const currentSlide = this.flatSlides[this.currentFlatIndex];
    if (!currentSlide) return;

    if (currentSlide.mode === 'content' && this.hasTaskForSubLevel(currentSlide.subLevel)) {
      this.showTask();
    } else if (currentSlide.mode === 'editor') {
      this.syncStrokesFromEditor();
      // Start validation but transition regardless (Result will show local preview until backend finishes)
      this.validateWithBackend();
      this.goToNextSlide();
    } else {
      this.goToNextSlide();
    }
  }

  handleBackClick(): boolean {
    this.closeTaskModal();
    this.closeTaskPopup();
    this.closeAiPopup();

    if (this.currentFlatIndex === 0) {
      return false; // Go back to levels
    }

    this.goToPreviousSlide();
    return true;
  }

  // Task modal state
  showTaskModal = false;
  showTaskPopup = false;
  showAiPopup = false;
  isAiLoading = false;
  aiPrompt = '';
  aiResponse: AiLevelHelpResult | null = null;
  aiError: string | null = null;
  private aiCachedResponses = new Map<string, AiLevelHelpResult>();
  selectedAiAction: AiAssistantAction = 'next_step';
  readonly aiActions: AiActionOption[] = [
    { id: 'explain_task', label: 'Explain task' },
    { id: 'next_step', label: 'Next step' },
    { id: 'explain_error', label: 'Explain error' },
    { id: 'tiny_example', label: 'Tiny example' }
  ];
  readonly aiSafetyNotice = 'Do not paste real secrets, .env values, API keys, tokens, or passwords.';
  readonly aiSecretWarning = 'This looks like a real secret or credential value. Remove it before sending anything to AI.';

  // Extract task instructions from validationRules
  private extractTaskInstructions(raw: any): string | null {
    if (!raw) return null;
    if (typeof raw === 'string') {
      try {
        const parsed = JSON.parse(raw);
        return this.extractTaskInstructions(parsed);
      } catch {
        return null;
      }
    }
    if (typeof raw === 'object') {
      const value = (raw as any)['taskInstructions'];
      if (typeof value === 'string') {
        const trimmed = value.trim();
        return trimmed.length ? trimmed : null;
      }
    }
    return null;
  }

  getTaskText(): string | null {
    const subLevel = this.currentSubLevel;
    if (!subLevel?.subLevelTasks || subLevel.subLevelTasks.length === 0) {
      return null;
    }

    const task = subLevel.subLevelTasks.find(
      (t: any) => (t.codingLangId === this.selectedLanguage || t.langId === this.selectedLanguage)
    ) || subLevel.subLevelTasks[0];

    if (!task) {
      return null;
    }

    // 1. Try direct taskInstructions field
    if ((task as any)['taskInstructions']) {
      return (task as any)['taskInstructions'];
    }

    // 2. Try validationRules (object or string)
    const rules = task.validationRules;
    if (rules) {
      if (typeof rules === 'object' && (rules as any)['taskInstructions']) {
        return (rules as any)['taskInstructions'];
      }
      const fromRules = this.extractTaskInstructions(rules);
      if (fromRules) return fromRules;
    }

    // 3. Fallback to subLevel content if it looks like instructions
    // (In many early levels, content is the instructions)
    const content = (subLevel as any).subLevelLangs?.[0]?.content;
    if (content && content.length > 0) {
      return content;
    }

    return null;
  }

  showHint(): void {
    if (this.showAiPopup) {
      this.closeAiPopup();
      return;
    }

    this.closeTaskPopup();
    this.showAiPopup = true;
    this.aiError = null;
    this.selectedAiAction = this.getSuggestedAiAction();
    this.requestAiHelp(this.selectedAiAction);
    this.cdr.markForCheck();
  }

  showTask(): void {
    this.closeAiPopup();
    if (this.currentMode === 'content') {
      this.showTaskModal = true;
    } else if (this.currentMode === 'editor') {
      this.showTaskPopup = !this.showTaskPopup;
    }
    this.cdr.markForCheck();
  }

  closeTaskPopup(): void {
    this.showTaskPopup = false;
    this.cdr.markForCheck();
  }

  closeTaskModal(): void {
    this.showTaskModal = false;
    this.cdr.markForCheck();
  }

  closeAiPopup(): void {
    this.showAiPopup = false;
    this.cdr.markForCheck();
  }

  get hasSensitiveAiPrompt(): boolean {
    return AI_SECRET_PATTERN.test(this.aiPrompt);
  }

  requestAiHelp(action: AiAssistantAction = this.selectedAiAction): void {
    this.selectedAiAction = action;
    this.aiError = null;
    this.showAiPopup = true;

    if (this.currentMode === 'editor') {
      this.syncResultInputsFromCurrent();
    }

    const request = this.buildAiRequest(action);
    const signature = this.buildAiRequestSignature(request);

    const cachedResponse = this.aiCachedResponses.get(signature);
    if (cachedResponse) {
      this.aiResponse = cachedResponse;
      this.isAiLoading = false;
      this.cdr.markForCheck();
      return;
    }

    const requestStartedAt = Date.now();
    this.aiResponse = null;
    this.isAiLoading = true;
    this.aiAssistantService.getLevelHelp(request).subscribe({
      next: (response) => {
        this.finishAiRequest(requestStartedAt, () => {
          this.aiCachedResponses.set(signature, response.data);
          this.aiResponse = response.data;
          this.isAiLoading = false;
          this.cdr.markForCheck();
        });
      },
      error: (error: any) => {
        this.finishAiRequest(requestStartedAt, () => {
          this.aiError = error?.error?.message || error?.message || 'Unable to get AI help right now.';
          this.isAiLoading = false;
          this.cdr.markForCheck();
        });
      }
    });
  }

  private finishAiRequest(requestStartedAt: number, callback: () => void): void {
    const elapsed = Date.now() - requestStartedAt;
    const remaining = Math.max(0, AI_LOADING_MIN_MS - elapsed);
    window.setTimeout(callback, remaining);
  }

  onEditorDragInteraction(): void {
    this.closeAiPopup();
  }

  private getSuggestedAiAction(): AiAssistantAction {
    if (this.lastValidationResponse?.errors?.length) {
      return 'explain_error';
    }

    if (this.getTaskText()) {
      return 'next_step';
    }

    return 'explain_task';
  }

  private buildAiRequest(action: AiAssistantAction): AiLevelHelpRequest {
    return {
      levelId: this.levelId,
      subLevelId: this.currentSubLevel?.subLevel?.id ?? null,
      courseTitle: this.courseTitle,
      selectedLanguage: this.selectedLanguage,
      taskText: this.getTaskText(),
      userPrompt: this.aiPrompt.trim() || undefined,
      action,
      code: {
        html: this.htmlContentForResult,
        css: this.cssContentForResult,
        js: this.jsContentForResult
      },
      validation: this.lastValidationResponse ? {
        passed: this.lastValidationResponse.passed,
        errors: this.lastValidationResponse.errors.map(error => ({
          type: error.type,
          category: error.category,
          text: error.text,
          hint: error.hint,
          strokeNum: error.strokeNum
        }))
      } : null
    };
  }

  private buildAiRequestSignature(request: AiLevelHelpRequest): string {
    return JSON.stringify({
      action: request.action,
      selectedLanguage: request.selectedLanguage,
      taskText: request.taskText ?? '',
      userPrompt: request.userPrompt ?? '',
      code: {
        html: request.code.html ?? '',
        css: request.code.css ?? '',
        js: request.code.js ?? ''
      },
      validation: request.validation ? {
        passed: request.validation.passed,
        errors: request.validation.errors.map(error => ({
          type: error.type,
          category: error.category ?? '',
          text: error.text,
          hint: error.hint ?? '',
          strokeNum: error.strokeNum ?? null
        }))
      } : null
    });
  }

  onGotItClick(): void {
    this.closeTaskModal();
    this.goToNextSlide();
  }
}
