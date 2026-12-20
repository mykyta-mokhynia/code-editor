import { Component, Input, Output, EventEmitter, OnInit, OnChanges, OnDestroy, SimpleChanges, ChangeDetectorRef, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { SubLevelEditorData, SubLevelTaskDraft, createDefaultTaskValidationRules } from '../../course-editor.component';
import { SubLevelWorkspaceStateService, WorkspaceState } from 'src/app/services/course-editor-services/sublevel-workspace-state.service';
import { SubLevelCodeSyncService, CodeSyncMirrorResult } from 'src/app/services/course-editor-services/sublevel-code-sync.service';
import { SubLevelAvailableDataService } from 'src/app/services/course-editor-services/sublevel-available-data.service';
import { Subscription } from 'rxjs';
import { CodeEditorComponent } from 'src/app/components/code-editor/code-editor.component';
import { Stroke } from 'src/app/types';
import { AllLangAvailableData } from 'node/src/models/business/coding_languages';
import { LangId } from 'src/app/types/enums/coding-languages.enum';

interface CodingLanguageOption {
  id: number;
  label: string;
  description: string;
}

interface WorkspacePanelState {
  codingLangId: number;
  label: string;
  task: SubLevelTaskDraft;
}

@Component({
  selector: 'sublevel-code-step',
  templateUrl: './sublevel-code-step.component.html',
  styleUrls: ['./sublevel-code-step.component.scss'],
  standalone: true,
  imports: [CommonModule, FormsModule, CodeEditorComponent]
})
export class SubLevelCodeStepComponent implements OnInit, OnChanges, OnDestroy {
  @Input() subLevel!: SubLevelEditorData;
  @Input() hideActions: boolean = false; // Скрывать нижнее меню при использовании в course-structure-editor
  @Input() activeLanguageId: number | null = null;
  @Output() complete = new EventEmitter<SubLevelEditorData>(); // Эмитим обновленные данные
  @Output() back = new EventEmitter<void>();
  @Output() cancel = new EventEmitter<void>();

  codingLanguageOptions: CodingLanguageOption[] = [
    { id: 1, label: 'HTML', description: 'Structural strokes' },
    { id: 2, label: 'CSS', description: 'Styling strokes' },
    { id: 3, label: 'JavaScript', description: 'Behaviour strokes' }
  ];

  languageWorkspaces: WorkspacePanelState[] = [];
  private currentTask: SubLevelTaskDraft | null = null;
  selectedLanguageId: number | null = null;
  showAddLanguageDropdown: boolean = false;
  activeCodePane: 'correct' | 'user' = 'correct';
  private workspaceStateSub?: Subscription;
  private workspaceSnapshot?: WorkspaceState;
  private prevSelectedCodingLangIdInState: number | null = null; // Отслеживаем изменение selectedCodingLangId в state
  
  // Данные для code-editor компонентов
  correctStrokes: Stroke[] = [];
  userStrokes: Stroke[] = [];
  availableData: AllLangAvailableData[] = [];
  private previousCorrectStrokes: Stroke[] = []; // Для отслеживания изменений
  private isEditorInitializing = false;
  private isWorkspaceSwitching = false;
  private editorInitTimeout: any = null;
  private workspaceInitialized = false;
  private correctEditor?: CodeEditorComponent;
  private userEditor?: CodeEditorComponent;
  private pendingUserEditorSnapshot: Stroke[] | null = null;
  @ViewChild('userEditor', { static: false })
  set userEditorRef(component: CodeEditorComponent | undefined) {
    this.userEditor = component;
    if (component) {
      this.syncUserEditorComponent();
    }
  }
  @ViewChild('correctEditor', { static: false })
  set correctEditorRef(component: CodeEditorComponent | undefined) {
    this.correctEditor = component;
    if (component) {
      this.syncCorrectEditorComponent();
    }
  }
  private userStrokesLocked = false;

  /**
   * Заменяет содержимое массива без пересоздания ссылки
   * КРИТИЧНО: Сохраняет ссылочную идентичность для strokeRenderer и collapseManager
   */
  private replaceArray<T>(target: T[], source: T[]): void {
    target.length = 0;
    for (const item of source) {
      target.push(item);
    }
  }

  private createWorkspaceState(codingLangId: number, existingTask?: SubLevelTaskDraft): WorkspacePanelState {
    const task = existingTask ?? this.createEmptyTask(codingLangId);

    return {
      codingLangId,
      label: this.getLanguageLabel(codingLangId),
      task
    };
  }

  private createEmptyTask(codingLangId: number): SubLevelTaskDraft {
    return {
      codingLangId,
      langId: this.getWorkspaceLangId(),
      correctStrokes: [],
      userStrokes: [],
      availableBlocks: [],
      validationRules: createDefaultTaskValidationRules(),
      userStrokesLocked: false
    };
  }

  private cloneStrokes(strokes: Stroke[]): Stroke[] {
    return strokes.map(stroke => ({
      ...stroke,
      flags: stroke.flags ?? 0,
      depth: stroke.depth ?? 0
    }));
  }

  private cloneAvailable(data: AllLangAvailableData[]): AllLangAvailableData[] {
    return data.map(item => ({ ...item }));
  }

  private cloneTask(task: SubLevelTaskDraft): SubLevelTaskDraft {
    return {
      codingLangId: task.codingLangId,
      langId: task.langId,
      correctStrokes: this.cloneStrokes(task.correctStrokes),
      userStrokes: this.cloneStrokes(task.userStrokes),
      availableBlocks: this.cloneAvailable(task.availableBlocks),
      validationRules: { ...(task.validationRules ?? createDefaultTaskValidationRules()) },
      userStrokesLocked: task.userStrokesLocked ?? false
    };
  }

  // Экспортируем LangId для шаблона
  LangId = LangId;

  constructor(
    private cdr: ChangeDetectorRef,
    private workspaceState: SubLevelWorkspaceStateService,
    private codeSyncService: SubLevelCodeSyncService,
    private availableDataService: SubLevelAvailableDataService
  ) {}

  ngOnInit(): void {
    // Закрываем dropdown при клике вне его
    document.addEventListener('click', this.handleDocumentClick);
    this.initializeWorkspaceState();
  }
  
  ngOnDestroy(): void {
    document.removeEventListener('click', this.handleDocumentClick);
    this.workspaceStateSub?.unsubscribe();
  }
  
  private handleDocumentClick = (event: MouseEvent): void => {
    const target = event.target as HTMLElement;
    if (!target.closest('.add-language-dropdown')) {
      this.showAddLanguageDropdown = false;
    }
  };

  ngOnChanges(changes: SimpleChanges): void {
    const subLevelChanged = !!changes['subLevel'] && changes['subLevel'].currentValue;
    const languageChanged = !!changes['activeLanguageId'] && !changes['activeLanguageId'].firstChange;
    if (subLevelChanged || languageChanged) {
      this.initializeWorkspaceState();
    }
  }

  onBack(): void {
    this.back.emit();
  }

  onComplete(): void {
    this.saveCurrentWorkspaceData();

    const state = this.getWorkspaceState();
    const codingLangIds = Array.from(new Set(state.tasks.map(task => task.codingLangId)));
    const tasksSnapshot = state.tasks.map(task => this.cloneTask(task));

    const updatedSubLevel: SubLevelEditorData = {
      ...this.subLevel,
      codingLangIds,
      hasCodeEditor: tasksSnapshot.length > 0,
      codeEditorData: tasksSnapshot
    };

    this.complete.emit(updatedSubLevel);
  }

  onCancel(): void {
    this.cancel.emit();
  }

  selectLanguage(id: number): void {
    // КРИТИЧНО: Сохраняем данные текущего языка ПЕРЕД переключением
    // Это гарантирует, что данные не потеряются при переключении между языками
    if (this.currentTask) {
      // Сохраняем данные синхронно в currentTask и workspace state
      this.currentTask.correctStrokes = this.cloneStrokes(this.correctStrokes);
      this.currentTask.userStrokes = this.cloneStrokes(this.userStrokes);
      this.currentTask.availableBlocks = this.cloneAvailable(this.availableData);
      this.currentTask.userStrokesLocked = this.userStrokesLocked;
      // Сохраняем синхронно в workspace state - это критично для сохранения данных
      this.workspaceState.updateTask(this.subLevel, this.getWorkspaceLangId(), this.currentTask);
    }
    // КРИТИЧНО: НЕ устанавливаем selectedLanguageId здесь, пусть subscribe callback обновит его
    // Это гарантирует, что shouldReload правильно определит изменение targetLangId
    this.workspaceState.setSelectedCodingLang(this.subLevel, this.getWorkspaceLangId(), id);
    this.showAddLanguageDropdown = false;
  }
  
  /**
   * Добавляет новый язык программирования
   */
  addLanguage(codingLangId: number): void {
    // Проверяем, не добавлен ли уже этот язык
    if (this.languageWorkspaces.some(w => w.codingLangId === codingLangId)) {
      this.showAddLanguageDropdown = false;
      return;
    }

    // КРИТИЧНО: Сохраняем данные текущего языка ПЕРЕД добавлением нового
    // Это гарантирует, что данные не потеряются при создании новой вкладки
    if (this.currentTask) {
      this.currentTask.correctStrokes = this.cloneStrokes(this.correctStrokes);
      this.currentTask.userStrokes = this.cloneStrokes(this.userStrokes);
      this.currentTask.availableBlocks = this.cloneAvailable(this.availableData);
      this.currentTask.userStrokesLocked = this.userStrokesLocked;
      // Сохраняем синхронно в workspace state - это критично для сохранения данных
      this.workspaceState.updateTask(this.subLevel, this.getWorkspaceLangId(), this.currentTask);
    }

    const state = this.getWorkspaceState();
    if (state.tasks.some(task => task.codingLangId === codingLangId)) {
      this.workspaceState.setSelectedCodingLang(this.subLevel, this.getWorkspaceLangId(), codingLangId);
      this.showAddLanguageDropdown = false;
      return;
    }

    const newTask = this.createEmptyTask(codingLangId);
    this.codeSyncService.register(this.getSyncKey(newTask), false, newTask.correctStrokes);
    this.workspaceState.setTasks(this.subLevel, this.getWorkspaceLangId(), [...state.tasks, newTask]);
    this.workspaceState.setSelectedCodingLang(this.subLevel, this.getWorkspaceLangId(), codingLangId);
    this.showAddLanguageDropdown = false;
    
    // Обновляем codingLangIds в subLevel
    if (!this.subLevel.codingLangIds) {
      this.subLevel.codingLangIds = [];
    }
    if (!this.subLevel.codingLangIds.includes(codingLangId)) {
      this.subLevel.codingLangIds = [...this.subLevel.codingLangIds, codingLangId];
      this.subLevel.hasCodeEditor = true;
    }
    
  }
  
  /**
   * Удаляет язык программирования
   * КРИТИЧНО: Удаляет язык программирования во ВСЕХ локалях для синхронизации данных
   */
  removeLanguage(codingLangId: number): void {
    // Не удаляем последний язык
    if (this.languageWorkspaces.length <= 1) {
      return;
    }
    
    // КРИТИЧНО: Сохраняем данные текущего языка ПЕРЕД удалением
    // Это гарантирует, что данные не потеряются
    if (this.currentTask) {
      this.currentTask.correctStrokes = this.cloneStrokes(this.correctStrokes);
      this.currentTask.userStrokes = this.cloneStrokes(this.userStrokes);
      this.currentTask.availableBlocks = this.cloneAvailable(this.availableData);
      this.currentTask.userStrokesLocked = this.userStrokesLocked;
      // Сохраняем синхронно в workspace state - это критично для сохранения данных
      this.workspaceState.updateTask(this.subLevel, this.getWorkspaceLangId(), this.currentTask);
    }
    
    // КРИТИЧНО: Получаем список всех локалей для синхронизации
    // Используем subLevelLangs или извлекаем уникальные langId из codeEditorData
    const allLangIds = new Set<number>();
    if (this.subLevel.subLevelLangs && this.subLevel.subLevelLangs.length > 0) {
      this.subLevel.subLevelLangs.forEach(lang => {
        if (typeof lang.langId === 'number') {
          allLangIds.add(lang.langId);
        }
      });
    }
    // Также добавляем langId из существующих задач в codeEditorData
    if (Array.isArray(this.subLevel.codeEditorData)) {
      this.subLevel.codeEditorData.forEach((task: any) => {
        if (task?.langId && typeof task.langId === 'number') {
          allLangIds.add(task.langId);
        }
      });
    }
    // Если нет локалей, используем текущую локаль
    if (allLangIds.size === 0) {
      allLangIds.add(this.getWorkspaceLangId());
    }
    
    // КРИТИЧНО: Удаляем задачи с указанным codingLangId из ВСЕХ локалей
    allLangIds.forEach(langId => {
      const state = this.workspaceState.getSnapshot(this.subLevel, langId);
      const remaining = state.tasks.filter(task => task.codingLangId !== codingLangId);
      this.workspaceState.setTasks(this.subLevel, langId, remaining);
      
      // Обновляем выбранный язык программирования для этой локали
      const nextLangId = remaining[0]?.codingLangId ?? null;
      this.workspaceState.setSelectedCodingLang(this.subLevel, langId, nextLangId);
    });
    
    // Удаляем задачи из codeEditorData напрямую (для всех локалей)
    if (Array.isArray(this.subLevel.codeEditorData)) {
      this.subLevel.codeEditorData = this.subLevel.codeEditorData.filter(
        (task: any) => task?.codingLangId !== codingLangId
      );
    }
    
    // Отменяем регистрацию в codeSyncService для удаленного workspace
    const removedWorkspace = this.languageWorkspaces.find(w => w.codingLangId === codingLangId);
    if (removedWorkspace) {
      this.codeSyncService.unregister(this.getSyncKey(removedWorkspace.task));
    }
    
    // Обновляем codingLangIds в subLevel
    if (this.subLevel.codingLangIds) {
      this.subLevel.codingLangIds = this.subLevel.codingLangIds.filter(id => id !== codingLangId);
      this.subLevel.hasCodeEditor = this.subLevel.codingLangIds.length > 0;
    }
    
    // Обновляем UI для текущей локали
    const currentState = this.getWorkspaceState();
    const remainingForCurrent = currentState.tasks.filter(task => task.codingLangId !== codingLangId);
    const nextLangId = remainingForCurrent[0]?.codingLangId ?? null;
    if (nextLangId === null) {
      this.correctStrokes = [];
      this.setUserStrokesProgrammatically([], false, false);
      this.availableData = [];
    }
  }
  
  /**
   * Получает список доступных языков для добавления (не добавленные еще)
   */
  getAvailableLanguages(): CodingLanguageOption[] {
    const addedIds = this.languageWorkspaces.map(w => w.codingLangId);
    return this.codingLanguageOptions.filter(option => !addedIds.includes(option.id));
  }
  
  /**
   * Переключает показ dropdown для добавления языка
   */
  toggleAddLanguageDropdown(): void {
    this.showAddLanguageDropdown = !this.showAddLanguageDropdown;
  }
  
  
  /**
   * Обработчик изменений correctStrokes из первого code-editor
   * КРИТИЧНО: Используем replaceArray для сохранения ссылочной идентичности
   */
  onCorrectStrokesChange(strokes: Stroke[]): void {
    if (this.isWorkspaceSwitching || !this.currentTask) {
      return;
    }
    if (this.isEditorInitializing) {
      this.restoreEditorInputsFromTask();
      return;
    }

    this.replaceArray(this.correctStrokes, strokes);
    this.replaceArray(this.previousCorrectStrokes, strokes);

    this.updateAvailableDataFromCorrect(strokes, this.currentTask.codingLangId);

    const mirrorResult = this.codeSyncService.mirrorCorrectChange(this.getSyncKey(), this.correctStrokes);
    this.applyMirrorResult(mirrorResult);

    this.syncUiToCurrentTask();
  }

  /**
   * Фиксирует результат text-mode нормализации (Enter разбивает stroke на новые строки)
   */
  onCorrectTextModeNormalization(strokes: Stroke[]): void {
    if (this.isWorkspaceSwitching || !this.currentTask || !Array.isArray(strokes)) {
      return;
    }

    if (this.isEditorInitializing) {
      this.restoreEditorInputsFromTask();
      return;
    }

    this.replaceArray(this.correctStrokes, strokes);
    this.replaceArray(this.previousCorrectStrokes, strokes);

    this.updateAvailableDataFromCorrect(strokes, this.currentTask.codingLangId);

    const mirrorResult = this.codeSyncService.mirrorCorrectChange(this.getSyncKey(), this.correctStrokes);
    this.applyMirrorResult(mirrorResult);

    this.syncUiToCurrentTask();
      this.cdr.markForCheck();
      return;
  }
  
  /**
   * Обработчик изменений userStrokes из второго code-editor
   * КРИТИЧНО: Используем replaceArray для сохранения ссылочной идентичности
   */
  onUserStrokesChange(strokes: Stroke[]): void {
    if (this.isWorkspaceSwitching || !this.currentTask) {
      return;
    }
    if (this.isEditorInitializing) {
      this.restoreEditorInputsFromTask();
      return;
    }

    this.replaceArray(this.userStrokes, strokes);
    this.setLockState(true);
    this.syncUiToCurrentTask();
  }

  /**
   * Сохраняет данные текущего workspace в его внутреннее состояние
   * КРИТИЧНО: Вызывается ТОЛЬКО перед onComplete() для сохранения последних изменений
   * Сохраняет данные даже если массивы пустые - это валидное состояние
   */
  private saveCurrentWorkspaceData(): void {
    this.syncUiToCurrentTask();
  }

  /**
   * Сбрасывает userStrokes из correctStrokes (кнопка Reset)
   * Загружает эталонное решение в пользовательский редактор
   */
  resetUserStrokes(): void {
    if (!this.currentTask || !this.correctStrokes || this.correctStrokes.length === 0) {
      console.warn('Cannot reset: no workspace or correctStrokes is empty');
      return;
    }
    
    // Копируем correctStrokes в userStrokes - используем клонирование только здесь (явное действие пользователя)
    const newUserStrokes = this.cloneStrokes(this.correctStrokes);
    
    // Обновляем previousCorrectStrokes, чтобы синхронизация снова работала
    this.replaceArray(this.previousCorrectStrokes, this.correctStrokes);
    
    // Перегенерируем availableBlocks на основе эталона
    this.setUserStrokesProgrammatically(newUserStrokes, true);
    
    // Обновляем список доступных блоков новой ссылкой, чтобы Angular пересчитал биндинги
    this.updateAvailableDataFromCorrect(this.correctStrokes, this.currentTask.codingLangId);
    
    this.syncUiToCurrentTask();
    this.cdr.markForCheck();
  }

  /**
   * Получает текущий LangId для code-editor
   */
  getCurrentLangId(): LangId {
    if (!this.selectedLanguageId) {
      // Если нет выбранного языка, возвращаем HTML по умолчанию
      return LangId.HTML;
    }
    
    switch (this.selectedLanguageId) {
      case 1: return LangId.HTML;
      case 2: return LangId.CSS;
      case 3: return LangId.JS;
      default: return LangId.HTML;
    }
  }

  /**
   * Генерирует уникальный ключ для редактора
   * Изменение этого ключа заставляет Angular пересоздать CodeEditorComponent
   */
  getEditorKey(): string {
    const subLevelId = this.subLevel?.id ?? (this.subLevel as any)?.tempId ?? 'new';
    const langId = this.selectedLanguageId ?? 0;
    return `${subLevelId}-${langId}`;
  }

  get currentWorkspace(): WorkspacePanelState | null {
    if (!this.selectedLanguageId) {
      return this.languageWorkspaces.length ? this.languageWorkspaces[0] : null;
    }
    return this.languageWorkspaces.find(state => state.codingLangId === this.selectedLanguageId) ?? null;
  }

  trackByLanguage(_: number, state: WorkspacePanelState): number {
    return state.codingLangId;
  }

  private getWorkspaceKey(): string | number {
    return this.workspaceSnapshot?.key ?? this.subLevel?.id ?? (this.subLevel as any)?.tempId ?? 'new';
  }

  private getSyncKey(task: SubLevelTaskDraft | null = this.currentTask): string {
    const workspaceKey = this.getWorkspaceKey();
    const codingLangId = task?.codingLangId ?? this.selectedLanguageId ?? 0;
    const langId = task?.langId ?? 0;
    return `${workspaceKey}-${codingLangId}-${langId}`;
  }

  private applyMirrorResult(result: CodeSyncMirrorResult | null): void {
    if (!result) {
      return;
    }
    if (result.type === 'full') {
      this.setUserStrokesProgrammatically(result.strokes);
      return;
    }
    this.applyUserStrokesPatch(result.strokes);
  }

  private applyUserStrokesPatch(patch: Stroke[]): void {
    if (!patch?.length) {
      return;
    }

    const updatesMap = new Map<number, Stroke>();
    patch.forEach(stroke => updatesMap.set(stroke.id, { ...stroke }));

    this.userStrokes = this.userStrokes.map(stroke => {
      const patchStroke = updatesMap.get(stroke.id);
      return patchStroke ? { ...patchStroke } : stroke;
    });

    if (this.userEditor?.applyExternalStrokePatch) {
      this.userEditor.applyExternalStrokePatch(patch);
    } else {
      this.pendingUserEditorSnapshot = this.userStrokes.map(stroke => ({ ...stroke }));
      this.syncUserEditorComponent();
    }

    this.syncUiToCurrentTask();
  }

  private updateAvailableDataFromCorrect(strokes: Stroke[], codingLangId: number): void {
    const resolved = this.availableDataService.update(this.getWorkspaceKey(), codingLangId, strokes);
    this.availableData = this.cloneAvailable(resolved);
    if (this.currentTask) {
      this.currentTask.availableBlocks = this.cloneAvailable(resolved);
    }
  }

  private applyLockFromService(syncKey: string): void {
    const locked = this.codeSyncService.isLocked(syncKey);
    this.userStrokesLocked = locked;
    if (this.currentTask) {
      this.currentTask.userStrokesLocked = locked;
    }
  }

  private setLockState(locked: boolean): void {
    if (!this.currentTask) {
      return;
    }
    const syncKey = this.getSyncKey();
    if (!syncKey) {
      return;
    }
    if (locked) {
      this.codeSyncService.lock(syncKey);
    } else {
      this.codeSyncService.unlock(syncKey);
    }
    this.userStrokesLocked = locked;
    this.currentTask.userStrokesLocked = locked;
  }

  private getWorkspaceState(): WorkspaceState {
    // КРИТИЧНО: Не кешируем snapshot, всегда получаем актуальный из сервиса
    // Это гарантирует, что мы получаем самые свежие данные при переключении между sub-level
    return this.workspaceState.getSnapshot(this.subLevel, this.getWorkspaceLangId());
  }

  private initializeWorkspaceState(): void {
    // Prevent editor callbacks from flushing into a new workspace while the input changes
    this.isWorkspaceSwitching = true;
    this.isEditorInitializing = true;
    this.workspaceStateSub?.unsubscribe();
    this.workspaceInitialized = false;
    // Сбрасываем отслеживание предыдущего selectedCodingLangId при инициализации нового workspace
    this.prevSelectedCodingLangIdInState = null;
    // КРИТИЧНО: Не сбрасываем workspaceSnapshot, чтобы сохранить данные при переключении sub-level
    // Вместо этого всегда получаем актуальный snapshot через getWorkspaceState()
    this.workspaceStateSub = this.workspaceState
      .register$(this.subLevel, this.getWorkspaceLangId())
      .subscribe(state => {
      // Обновляем snapshot для использования в других методах
      this.workspaceSnapshot = state;
      state.tasks.forEach(task => {
        this.codeSyncService.register(this.getSyncKey(task), task.userStrokesLocked ?? true, task.correctStrokes);
      });
      // КРИТИЧНО: Пересоздаем languageWorkspaces из актуальных state.tasks
      // Это гарантирует, что workspace.task содержит самые свежие данные
      this.languageWorkspaces = state.tasks.map(task => this.createWorkspaceState(task.codingLangId, task));
      const targetLangId = state.selectedCodingLangId ?? state.tasks[0]?.codingLangId ?? null;
      // КРИТИЧНО: Проверяем изменение selectedCodingLangId в state, а не в компоненте
      // Это позволяет правильно определить, нужно ли загружать данные при переключении вкладок
      // ПРОБЛЕМА: Когда updateTask() вызывается перед setSelectedCodingLang(), callback эмитится
      // с тем же selectedCodingLangId, и если мы используем this.selectedLanguageId для проверки,
      // shouldReload становится false, и мы пропускаем загрузку данных.
      // РЕШЕНИЕ: Используем prevSelectedCodingLangIdInState для отслеживания изменений selectedCodingLangId в state
      const selectedLangIdChangedInState = this.prevSelectedCodingLangIdInState !== targetLangId;
      const shouldReload = !this.workspaceInitialized || selectedLangIdChangedInState;
      // Обновляем отслеживаемые значения
      this.prevSelectedCodingLangIdInState = targetLangId;
      this.selectedLanguageId = targetLangId;
      if (shouldReload) {
        // КРИТИЧНО: Загружаем данные синхронно, используя переданный targetLangId
        // для явного поиска workspace вместо использования getter
        // languageWorkspaces уже обновлен выше, так что workspace.task содержит актуальные данные
        this.loadCurrentTaskData(targetLangId);
      }
      this.workspaceInitialized = true;
      this.cdr.markForCheck();
    });
  }

  private loadCurrentTaskData(targetLangId: number | null = null): void {
    this.isEditorInitializing = true;
    // КРИТИЧНО: Получаем актуальный state напрямую из сервиса, чтобы гарантировать свежие данные
    // Это особенно важно при переключении между sub-level
    const currentState = this.workspaceState.getSnapshot(this.subLevel, this.getWorkspaceLangId());
    
    // КРИТИЧНО: Используем переданный targetLangId или selectedLanguageId для поиска task
    const langIdToLoad = targetLangId ?? this.selectedLanguageId;
    const task = langIdToLoad
      ? currentState.tasks.find(t => t.codingLangId === langIdToLoad)
      : currentState.tasks[0] ?? null;
    
    if (!task) {
      this.currentTask = null;
      this.correctStrokes = [];
      this.setUserStrokesProgrammatically([], false, false);
      this.availableData = [];
      this.previousCorrectStrokes = [];
      this.isEditorInitializing = false;
      this.isWorkspaceSwitching = false;
      return;
    }

    // КРИТИЧНО: Клонируем task, чтобы получить актуальные данные напрямую из state
    // Это гарантирует, что мы получаем самые свежие данные при переключении между sub-level
    this.currentTask = this.cloneTask(task);
    // КРИТИЧНО: Загружаем данные из task, проверяя что они не пустые
    const correctSource = this.currentTask.correctStrokes && this.currentTask.correctStrokes.length > 0
      ? this.currentTask.correctStrokes
      : [this.createEmptyStroke()];
    const clonedCorrect = this.cloneStrokes(correctSource);
    this.correctStrokes = clonedCorrect;
    this.previousCorrectStrokes = this.cloneStrokes(clonedCorrect);
    
    const syncKey = this.getSyncKey();
    this.codeSyncService.register(syncKey, this.currentTask.userStrokesLocked ?? true, this.correctStrokes);

    // КРИТИЧНО: Если userStrokes это массив (даже пустой), используем его
    // Это означает, что пользователь явно установил/удалил strokes
    // Если userStrokes это null/undefined, используем correctStrokes как fallback
    const userSource = Array.isArray(this.currentTask.userStrokes)
      ? this.currentTask.userStrokes
      : correctSource;
    this.applyLockFromService(syncKey);
    
    const calculatedAvailable = this.availableDataService.update(
      this.getWorkspaceKey(),
      this.currentTask.codingLangId,
      this.correctStrokes
    );
    // КРИТИЧНО: Загружаем availableBlocks из task, проверяя что они не пустые
    const availableSource = this.currentTask.availableBlocks && this.currentTask.availableBlocks.length > 0
      ? this.currentTask.availableBlocks
      : calculatedAvailable;
    const clonedAvailable = this.cloneAvailable(availableSource);
    this.availableData = clonedAvailable;
    this.currentTask.availableBlocks = clonedAvailable;
    
    // КРИТИЧНО: Принудительно обновляем UI после загрузки данных
    // Это гарантирует, что Angular обновит binding'и и компоненты code-editor получат новые данные
    this.cdr.detectChanges();
    
    // КРИТИЧНО: Синхронизируем компоненты после detectChanges
    // Это необходимо, потому что при изменении editorKey компоненты пересоздаются,
    // и синхронизация должна произойти после их полной инициализации
    // Используем setTimeout для гарантии, что компоненты полностью инициализированы
    setTimeout(() => {
      // Синхронизируем correct editor
      this.syncCorrectEditorComponent();
      // Синхронизируем user editor с клонированными user strokes
      this.setUserStrokesProgrammatically(this.cloneStrokes(userSource), false, false);
      this.scheduleEditorInitializationComplete();
    }, 0);
  }

  private syncUiToCurrentTask(): void {
    if (!this.currentTask) {
      return;
    }
    this.currentTask.correctStrokes = this.cloneStrokes(this.correctStrokes);
    this.currentTask.userStrokes = this.cloneStrokes(this.userStrokes);
    this.currentTask.availableBlocks = this.cloneAvailable(this.availableData);
    this.currentTask.userStrokesLocked = this.userStrokesLocked;
    this.workspaceState.updateTask(this.subLevel, this.getWorkspaceLangId(), this.currentTask);
  }

  private createEmptyStroke(): Stroke {
    return {
      id: Date.now(),
      type: 3,
      text: '',
      depth: 0,
      flags: 0
    };
  }

  private scheduleEditorInitializationComplete(): void {
    if (this.editorInitTimeout) {
      clearTimeout(this.editorInitTimeout);
    }
    this.editorInitTimeout = setTimeout(() => {
      this.isEditorInitializing = false;
      this.isWorkspaceSwitching = false;
      this.editorInitTimeout = null;
    }, 0);
  }

  private restoreEditorInputsFromTask(): void {
    if (!this.currentTask) {
      return;
    }
    this.replaceArray(this.correctStrokes, this.cloneStrokes(this.currentTask.correctStrokes));
    this.replaceArray(this.previousCorrectStrokes, this.cloneStrokes(this.correctStrokes));
    this.syncCorrectEditorComponent();
    // КРИТИЧНО: Если userStrokes это массив (даже пустой), используем его
    // Это означает, что пользователь явно установил/удалил strokes
    // Если userStrokes это null/undefined, используем correctStrokes как fallback
    const userSource = Array.isArray(this.currentTask.userStrokes)
      ? this.currentTask.userStrokes
      : this.currentTask.correctStrokes;
    const syncKey = this.getSyncKey();
    this.codeSyncService.register(syncKey, this.currentTask.userStrokesLocked ?? true, this.correctStrokes);
    this.applyLockFromService(syncKey);
    this.setUserStrokesProgrammatically(this.cloneStrokes(userSource), false, false);
    const calculatedAvailable = this.availableDataService.update(
      this.getWorkspaceKey(),
      this.currentTask.codingLangId,
      this.correctStrokes
    );
    const availableSource = this.currentTask.availableBlocks.length
      ? this.currentTask.availableBlocks
      : calculatedAvailable;
    this.availableData = this.cloneAvailable(availableSource);
    this.currentTask.availableBlocks = this.cloneAvailable(availableSource);
    this.cdr.markForCheck();
  }

  private setUserStrokesProgrammatically(
    source: Stroke[],
    unlock: boolean = false,
    persistSnapshot: boolean = true
  ): void {
    const cloned = this.cloneStrokes(source);
    this.userStrokes = cloned;
    if (unlock) {
      this.setLockState(false);
    }
    this.pendingUserEditorSnapshot = cloned.map(stroke => ({ ...stroke }));
    this.syncUserEditorComponent();
    if (persistSnapshot) {
      this.syncUiToCurrentTask();
    }
  }

  private syncUserEditorComponent(): void {
    if (this.userEditor) {
      const snapshot =
        this.pendingUserEditorSnapshot ?? this.userStrokes.map(stroke => ({ ...stroke }));
      this.userEditor.setExternalStrokes(snapshot);
      this.pendingUserEditorSnapshot = null;
    }
  }

  private syncCorrectEditorComponent(): void {
    if (this.correctEditor) {
      this.correctEditor.setExternalStrokes(this.correctStrokes);
    }
  }

  private areStrokesEqual(left: Stroke[], right: Stroke[]): boolean {
    if (left.length !== right.length) {
      return false;
    }
    return left.every((stroke, index) => {
      const other = right[index];
      if (!other) {
        return false;
      }
      return (
        stroke.id === other.id &&
        stroke.type === other.type &&
        stroke.text === other.text &&
        (stroke.depth ?? 0) === (other.depth ?? 0) &&
        (stroke.flags ?? 0) === (other.flags ?? 0) &&
        (stroke.closeId ?? null) === (other.closeId ?? null)
      );
    });
  }
  

  private getLanguageLabel(id: number): string {
    return this.codingLanguageOptions.find(option => option.id === id)?.label || `Lang ${id}`;
  }

  private getWorkspaceLangId(): number {
    if (typeof this.activeLanguageId === 'number' && !isNaN(this.activeLanguageId)) {
      return this.activeLanguageId;
    }
    const fallback = this.subLevel?.subLevelLangs?.[0]?.langId;
    if (typeof fallback === 'number' && !isNaN(fallback)) {
      return fallback;
    }
    return 1;
  }
}





