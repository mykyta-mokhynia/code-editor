import { Component, Input, Output, EventEmitter, OnDestroy, OnInit, ViewChild, ElementRef, ChangeDetectorRef, OnChanges, SimpleChanges, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subject, Subscription } from 'rxjs';
import { debounceTime, distinctUntilChanged, map } from 'rxjs/operators';
import { MatDialog } from '@angular/material/dialog';
import { CdkDragDrop, DragDropModule } from '@angular/cdk/drag-drop';

import { AllLangAvailableData } from 'node/src/models/business/coding_languages';
import { LangId } from 'src/app/types/enums/coding-languages.enum';
import { Stroke, StrokeWithLine, StrokeType, StrokeFlags } from 'src/app/types';
import { presentAlertConfirm } from 'src/global';

// Services
import { CollapseManagerService, StrokeRendererService, AvailableDataService, NodeEditService, TextToEditModeService, NormalizeResult, NormalizeContext, AutoCompleteService } from 'src/app/services/code-editor-services';
import { AvailableBlockUsage } from 'src/app/services/code-editor-services/available-data.service';
import { HighlightPipe } from 'src/app/pipes/highlight.pipe';
import { HighlightCacheService } from 'src/app/services/code-editor-services/highlight-cache.service';
import { EditComponent } from '../edit/edit.component';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';

@Component({
  selector: 'code-editor',
  templateUrl: './code-editor.component.html',
  styleUrls: ['./code-editor.component.scss'],
  providers: [CollapseManagerService, StrokeRendererService, AvailableDataService, NodeEditService],
  standalone: true,
  imports: [CommonModule, HighlightPipe, FormsModule, DragDropModule],
})
export class CodeEditorComponent implements OnInit, OnDestroy, OnChanges {
  @ViewChild('scrollContainer', { static: false }) scrollContainer!: ElementRef<HTMLDivElement>;

  private activeLineIdToScroll: number | null = null;
  @Input() codingLangId!: LangId;                 // язык (HTML, CSS, JS)
  @Input() strokes: Stroke[] = [];                 // strokes от бэка
  @Input() codeAvailableData!: AllLangAvailableData[]; // разрешённые действия (AllLangAvailableData[])
  @Input() textMode: boolean = false;
  @Input() editorKey: string = '';                 // Ключ для принудительного пересоздания редактора при смене sub-level/языка
  @Input() subLevelIndex: number | null = null;    // Индекс sub-level для фильтрации при синхронизации
  @Output() textModeNormalization = new EventEmitter<NormalizeResult>();
  @Output() strokesChange = new EventEmitter<Stroke[]>(); // Событие изменения strokes (для любого режима)
  @Output() dragInteraction = new EventEmitter<void>();

  visibleStrokes: StrokeWithLine[] = [];          // видимые stroke для UI
  activeLineId: number | null = null;             // активная строка для показа кнопок
  availableBlocks: any[] = [];                   // доступные блоки для UI
  filteredBlocks: any[] = [];                    // отфильтрованные блоки для UI
  searchQuery: string = '';                      // поисковый запрос
  private initialStrokesCounted = false;          // флаг для подсчета начальных тегов
  private dragHiddenIds = new Set<number>();
  private readonly voidHtmlTags = new Set([
    'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr'
  ]);
  private readonly spacesPerDepth = 2;
  isEditorDrag = false;
  dragOriginIsPalette = false;
  private textModeOriginals = new Map<number, string>();
  private focusedStrokeId: number | null = null; // Флаг для отслеживания редактируемого stroke
  private textModeInitialized = new Set<number>(); // Отслеживание инициализированных элементов
  private textModePendingUpdates = new Map<number, string>();
  private textModeHighlightKey: string | null = null;
  private textModeHighlightLines: string[] = [];
  private suppressStrokesEmit = 0;
  private textModeFlushScheduled = false;
  private isFlushingTextMode = false;
  private pendingCaretRestore: { strokeId: number; offset: number } | null = null;
  private textModePreferredColumn: number | null = null;

  /**
   * Создает пустой stroke для text mode
   */
  private createEmptyStroke(): Stroke {
    const current = this.strokeRenderer.currentStrokes;
    let maxId = 0;
    for (const stroke of current) {
      if (stroke.id > maxId) {
        maxId = stroke.id;
      }
    }
    return {
      id: maxId + 1,
      type: StrokeType.TEXT,
      text: '',
      depth: 0,
      flags: 0
    };
  }

  // Expose StrokeType to template
  StrokeType = StrokeType;

  private subVisible?: Subscription;
  private subStrokes?: Subscription;
  private subBlocks?: Subscription;

  constructor(
    private collapseManager: CollapseManagerService,
    private dialog: MatDialog,
    private strokeRenderer: StrokeRendererService,
    private availableDataService: AvailableDataService,
    public nodeEdit: NodeEditService,
    private cdr: ChangeDetectorRef,
    private textToEditMode: TextToEditModeService,
    private autoComplete: AutoCompleteService,
    private highlightCache: HighlightCacheService,
    private sanitizer: DomSanitizer
  ) { }

  ngOnChanges(changes: SimpleChanges): void {
    // КРИТИЧНО: При изменении editorKey полностью пересоздаем редактор
    // Это необходимо, когда переключается sub-level или язык
    // Angular не видит изменения в массивах при использовании replaceArray
    if (changes['editorKey'] && !changes['editorKey'].firstChange) {
      this.resetEditor();
    }

    if (changes['textMode']) {
      const prev = changes['textMode'].previousValue as boolean | undefined;
      const current = changes['textMode'].currentValue as boolean;

      if (prev && !current) {
        this.handleTextModeExit();
        this.textModeOriginals.clear();
        this.textModeInitialized.clear();
        this.textModePendingUpdates.clear();
        this.invalidateTextModeHighlightCache();
      }

      if (current && !prev) {
        // При включении text-mode очищаем кеши для переинициализации
        this.textModeInitialized.clear();
        this.textModePendingUpdates.clear();
        this.invalidateTextModeHighlightCache();
      }
    }

    // Обрабатываем изменения codeAvailableData - обновляем available data service
    if (changes['codeAvailableData']) {
      const newAvailableData = changes['codeAvailableData'].currentValue as AllLangAvailableData[];
      if (newAvailableData && Array.isArray(newAvailableData)) {
        const currentStrokes = this.strokeRenderer.currentStrokes;
        if (currentStrokes && currentStrokes.length > 0) {
          // Обновляем available data с текущими strokes
          this.availableDataService.setAvailableData(newAvailableData, currentStrokes);
        } else {
          // Обновляем только available data без strokes
          this.availableDataService.setAvailableData(newAvailableData);
        }
        // Сбрасываем флаг, чтобы пересчитать начальные теги
        this.initialStrokesCounted = false;
      }
    }

    if (changes['strokes']) {
      const newStrokes = changes['strokes'].currentValue as Stroke[];
      if (Array.isArray(newStrokes)) {
        const strokesToUse = newStrokes.length === 0 && this.textMode
          ? [this.createEmptyStroke()]
          : [...newStrokes];

        this.strokeRenderer.updateStrokes(strokesToUse);
        this.textModePendingUpdates.clear();
        this.invalidateTextModeHighlightCache();

        if ((!this.initialStrokesCounted || changes['codeAvailableData']) && this.codeAvailableData && this.codeAvailableData.length > 0 && strokesToUse.length > 0) {
          this.availableDataService.setAvailableData(this.codeAvailableData, strokesToUse);
          this.initialStrokesCounted = true;
        }
      }
    } else if (changes['codeAvailableData']) {
      const newAvailableData = changes['codeAvailableData'].currentValue as AllLangAvailableData[];
      if (newAvailableData && Array.isArray(newAvailableData)) {
        const currentStrokes = this.strokeRenderer.currentStrokes;
        if (currentStrokes && currentStrokes.length > 0) {
          this.availableDataService.setAvailableData(newAvailableData, currentStrokes);
          this.initialStrokesCounted = true;
        } else {
          this.availableDataService.setAvailableData(newAvailableData);
          this.initialStrokesCounted = false;
        }
      }
    }
  }

  ngOnInit(): void {
    // 🔹 устанавливаем язык для collapseManager
    this.collapseManager.setLanguage(this.codingLangId);

    // 🔹 инициализируем available data
    // availableBlocks (codeAvailableData) - это Stroke[], которые нужно использовать для палитры
    if (this.codeAvailableData && this.codeAvailableData.length > 0) {
      if (this.strokes && this.strokes.length > 0) {
        this.availableDataService.setAvailableData(this.codeAvailableData, this.strokes);
        this.initialStrokesCounted = true;
      } else {
        this.availableDataService.setAvailableData(this.codeAvailableData);
      }
    }

    // 🔹 инициализируем strokes из input
    if (this.strokes && this.strokes.length > 0) {
      this.strokeRenderer.updateStrokes([...this.strokes]);
    }

    // 🔹 слушаем поток строк из renderer (главный источник)
    this.subStrokes = this.strokeRenderer.strokes$
      .pipe(
        map(strokes => strokes.map(stroke => ({ ...stroke }))),
        distinctUntilChanged((prev, curr) => this.areStrokesEqual(prev, curr))
      )
      .subscribe(strokes => {
        const prevStrokes = this.strokes;
        const changed = JSON.stringify(prevStrokes) !== JSON.stringify(strokes);

        this.strokes = strokes;
        if (this.suppressStrokesEmit > 0) {
          this.suppressStrokesEmit -= 1;
        } else {
          // Эмитим изменения strokes - это передается в sublevel-code-step
          this.strokesChange.emit(strokes);
        }
        // В text-mode не обновляем если строка в фокусе
        if (!this.textMode || this.focusedStrokeId === null) {
          this.cdr.markForCheck();
        }
      });

    // 🔹 слушаем поток видимых Stroke'ов (с lineNumber)
    this.subVisible = this.collapseManager.visible$
      .pipe(
        map(strokes => strokes.map(stroke => ({ ...stroke }))),
        distinctUntilChanged((prev, curr) => this.areStrokeWithLineArraysEqual(prev, curr))
      )
      .subscribe(visible => {
        // В обычном режиме (не text-mode) не обновляем список, если строка в фокусе, чтобы не терять caret
        if (this.focusedStrokeId !== null && !this.textMode) {
          return;
        }

        const prevVisibleLength = this.visibleStrokes.length;
        const structureChanged = prevVisibleLength !== visible.length;

        // Логируем только если структура изменилась
        if (this.textMode) {
          // перед заменой массива сохраняем текст и флаги текущего фокуса
          const focusedId = this.focusedStrokeId;
          const focusedElement = focusedId
            ? document.querySelector<HTMLElement>(
              `.stroke-text.text-mode[data-stroke-id="${focusedId}"]`
            )
            : null;
          const focusedContent = focusedElement?.textContent ?? null;
          const hasFocus = focusedElement ? document.activeElement === focusedElement : false;

          this.visibleStrokes = visible.map(stroke => ({
            ...stroke,
            text: focusedId === stroke.id && focusedContent !== null ? focusedContent : stroke.text
          }));
          this.invalidateTextModeHighlightCache();

          // Очищаем флаги для удалённых элементов
          const currentIds = new Set(visible.map(s => s.id));
          const toRemove: number[] = [];
          this.textModeInitialized.forEach(id => {
            if (!currentIds.has(id)) {
              toRemove.push(id);
            }
          });
          toRemove.forEach(id => {
            this.textModeInitialized.delete(id);
          });

          // OVERLAY ARCHITECTURE: Инициализируем textContent для новых элементов
          // Это нужно только для первого рендера - после этого contenteditable управляет текстом сам
          if (structureChanged || toRemove.length > 0) {
            requestAnimationFrame(() => {
              this.initializeTextModeTextContent();
            });
          }

          if (focusedId !== null && hasFocus) {
            const pendingOffset =
              this.pendingCaretRestore?.strokeId === focusedId
                ? this.pendingCaretRestore.offset
                : null;
            requestAnimationFrame(() => {
              const element = document.querySelector<HTMLElement>(
                `.stroke-text.text-mode[data-stroke-id="${focusedId}"]`
              );
              if (element && document.activeElement === element) {
                if (pendingOffset !== null) {
                  this.setCaretPosition(element, pendingOffset);
                  this.pendingCaretRestore = null;
                } else if (!this.hasSelectionInside(element)) {
                  const fallbackOffset = this.textMode
                    ? (element.textContent?.length ?? 0)
                    : (element.innerText?.length ?? 0);
                  this.setCaretPosition(element, fallbackOffset);
                }
              }
            });
          }
        } else {
          this.visibleStrokes = visible;
          this.invalidateTextModeHighlightCache();
        }

        this.cdr.markForCheck();
      });

    // 🔹 слушаем available blocks
    this.subBlocks = this.availableDataService.blocks$.subscribe(blocks => {
      this.availableBlocks = blocks;
      this.filterBlocks(); // Применяем текущий фильтр
    });

    // Text mode flush теперь использует queueMicrotask вместо RxJS debounce
  }

  private handleTextModeExit(): void {
    // При выходе из text mode делаем синхронный flush
    this.flushTextModeSafe();
    this.textModePendingUpdates.clear();
    const currentStrokes = this.strokeRenderer.getStrokes();
    const context = this.buildNormalizeContext();
    const result = this.textToEditMode.normalize(currentStrokes, context);

    if (!this.areStrokesEqual(currentStrokes, result.strokes) && result.strokes.length) {
      this.strokeRenderer.updateStrokes(result.strokes);
    }

    this.textModeNormalization.emit(result);
  }

  /**
   * Полностью пересоздает редактор при изменении editorKey
   * Это необходимо, когда переключается sub-level или язык
   * КРИТИЧНО: Только очищает состояние, обновление strokes происходит в ngOnChanges после resetEditor
   */
  private resetEditor(): void {
    // Очищаем все внутренние состояния
    this.visibleStrokes = [];
    this.activeLineId = null;
    this.focusedStrokeId = null;
    this.textModeOriginals.clear();
    this.textModeInitialized.clear();
    this.textModePendingUpdates.clear();
    this.invalidateTextModeHighlightCache();

    // Сбрасываем флаги
    this.initialStrokesCounted = false;

    // Очищаем strokeRenderer - он будет обновлен в ngOnChanges после resetEditor
    this.strokeRenderer.updateStrokes([]);

    // Очищаем available data service - он будет обновлен в ngOnChanges после resetEditor
    this.availableDataService.setAvailableData([]);
  }

  private buildNormalizeContext(): NormalizeContext {
    if (this.codingLangId !== LangId.HTML) {
      return { language: this.codingLangId, indentSize: this.spacesPerDepth };
    }

    const blocks = this.availableDataService.getAvailableBlocks();
    const tags = blocks
      .filter(block => block.type === 'html')
      .map(block => block.tagName);

    const available = tags.length ? { tags: new Set(tags) } : undefined;
    return {
      language: this.codingLangId,
      available,
      indentSize: this.spacesPerDepth,
    };
  }

  /** Start edit session for a stroke (except CLOSE) - Fast, direct system */
  editStroke(stroke: StrokeWithLine): void {
    if (stroke.type === StrokeType.CLOSE) return;

    // Calculate anchor id to ensure we always edit the owning OPEN/SELF stroke
    const anchorId =
      stroke.type === StrokeType.OPEN || stroke.type === StrokeType.SELF
        ? stroke.id
        : this.nodeEdit.getAnchorIdForStroke(stroke.id);

    // Open edit session - NodeEditService creates EditDraft directly from anchor stroke
    this.nodeEdit.open(anchorId);

    // Remove focus from button before opening dialog to avoid aria-hidden conflict
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }

    // Open dialog - pass NodeEditService through data
    setTimeout(() => {
      const ref = this.dialog.open(EditComponent, {
        width: '100vw',
        height: '100vh',
        maxWidth: '100vw',
        panelClass: 'edit-fullscreen-dialog',
        hasBackdrop: true,
        backdropClass: 'edit-fullscreen-backdrop',
        disableClose: true,
        autoFocus: true,
        restoreFocus: false,
        data: {
          nodeEditService: this.nodeEdit,
          codeAvailableData: this.codeAvailableData,
          codingLangId: this.codingLangId,
          anchorStrokeId: anchorId
        }
      });

      ref.afterClosed().subscribe(() => {
        // Дополнительная очистка не требуется — EditComponent сам вызывает commit/cancel
      });
    }, 0);
  }

  /** Toggle collapse/expand on stroke click */
  toggleCollapse(stroke: StrokeWithLine): void {
    // Check if already collapsed (COLLAPSED flag is set)
    const isCurrentlyCollapsed = (stroke.flags & StrokeFlags.COLLAPSED) !== 0;

    if (isCurrentlyCollapsed) {
      // Разворачиваем collapsed блок
      this.collapseManager.expand(stroke.id);
    } else {
      // Проверяем тип:
      // 1. OPEN → можно сворачивать
      // 2. SELF → можно разворачивать (на OPEN + [TEXT] + CLOSE)
      if (stroke.type === StrokeType.OPEN) {
        this.collapseManager.collapse(stroke.id);
      } else if (stroke.type === StrokeType.SELF) {
        // Разъединяем SELF-тег на OPEN + CLOSE (или + TEXT, если есть содержимое)
        this.collapseManager.expand(stroke.id);
      }
    }
  }

  /** Check if stroke is collapsed */
  isCollapsed(stroke: Stroke): boolean {
    return (stroke.flags & StrokeFlags.COLLAPSED) !== 0;
  }

  /** TrackBy function for *ngFor performance optimization */
  trackById(index: number, stroke: StrokeWithLine): number {
    // В text-mode обновляем DOM вручную, поэтому достаточно ID для стабильного трекера
    return stroke.id;
  }

  /** TrackBy function for available blocks */
  trackByTagName(index: number, block: any): string {
    return block.tagName;
  }

  /** Обработка изменения поискового запроса */
  onSearchChange(): void {
    this.filterBlocks();
  }

  /** Фильтрация блоков по поисковому запросу */
  private filterBlocks(): void {
    if (!this.searchQuery.trim()) {
      this.filteredBlocks = this.availableBlocks;
      return;
    }

    const query = this.searchQuery.toLowerCase().trim();
    this.filteredBlocks = this.availableBlocks.filter(block =>
      block.displayName.toLowerCase().includes(query)
    );
  }

  onEditorDrop(event: CdkDragDrop<StrokeWithLine[]>): void {
    if (event.previousContainer !== event.container) {
      this.handleExternalDrop(event);
      return;
    }

    const currentView = this.getActiveVisibleStrokes();
    const draggedStroke: StrokeWithLine | undefined = event.item?.data as StrokeWithLine ?? currentView[event.previousIndex];
    if (!draggedStroke) {
      return;
    }

    const movingIds = this.resolveStrokeIdsForDrag(draggedStroke);
    if (!movingIds.length) {
      return;
    }

    const movingSet = new Set(movingIds);

    // Если фактически не меняем позицию – выходим
    if (event.previousIndex === event.currentIndex) {
      return;
    }

    const availableTargets = currentView.filter(s => !movingSet.has(s.id));
    const targetIndex = Math.min(event.currentIndex, availableTargets.length);
    const beforeStroke = availableTargets[targetIndex];
    const beforeId = beforeStroke ? beforeStroke.id : null;

    if (beforeId !== null && movingSet.has(beforeId)) {
      return;
    }

    this.activeLineId = null;
    this.strokeRenderer.moveStrokes(movingIds, beforeId);
  }

  onAvailableDrop(event: CdkDragDrop<any[]>): void {
    // КРИТИЧНО: Предотвращаем обработку drop внутри палитры чтобы избежать краша Chrome
    // Когда drop происходит в той же палитре, CDK пытается манипулировать DOM что вызывает краш
    // Палитра должна оставаться статичной - элементы не должны перемещаться
    if (event.previousContainer === event.container) {
      // ВАЖНО: Восстанавливаем исходное состояние массива, так как CDK мог попытаться изменить его
      // Это критично для предотвращения краша - нужно принудительно восстановить порядок
      this.filterBlocks(); // Пересчитываем filteredBlocks из availableBlocks
      this.cdr.markForCheck();
      return;
    }

    // Если drop происходит из другого контейнера (например, из редактора),
    // это тоже не должно происходить для палитры - палитра только источник, не приемник
    return;
  }

  onPaletteDragEntered(): void {
    this.dragOriginIsPalette = true;
  }

  getDropLineNumber(): number {
    if (!this.visibleStrokes.length) {
      return 1;
    }
    const last = this.visibleStrokes[this.visibleStrokes.length - 1];
    return (last.lineNumber ?? this.visibleStrokes.length) + 1;
  }

  onPaletteDragStarted(block: AvailableBlockUsage): void {
    this.isEditorDrag = true;
    this.dragOriginIsPalette = true;
    this.availableDataService.draggedBlock = block;
    this.dragInteraction.emit();
    this.cdr.markForCheck();
    // Принудительно убираем фокус с любого элемента, чтобы избежать проблем с Swiper/Keyboard
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }

  onPaletteDragEnded(): void {
    this.isEditorDrag = false;
    this.dragOriginIsPalette = false;
    this.availableDataService.draggedBlock = null;
    this.cdr.markForCheck();
  }

  onEditorDragEntered(): void {
    // Метод нужен для события cdkDropListEntered в шаблоне
  }

  private handleExternalDrop(event: CdkDragDrop<any[]>): void {
    this.isEditorDrag = false;
    this.dragOriginIsPalette = false;

    // Пытаемся получить блок из события или из сервиса
    const block = (event.item?.data as AvailableBlockUsage | undefined) ?? this.availableDataService.draggedBlock;

    if (!block || !block.tagName) {
      return;
    }

    if (!this.availableDataService.canUseTag(block.tagName)) {
      return;
    }

    const currentStrokes = this.strokeRenderer.currentStrokes;
    const view = this.getActiveVisibleStrokes();
    const targetIndex = Math.min(event.currentIndex, view.length);

    const beforeStroke = view[targetIndex];
    const beforeId = beforeStroke ? beforeStroke.id : null;

    const insertIndex =
      beforeId !== null
        ? currentStrokes.findIndex(s => s.id === beforeId)
        : currentStrokes.length;

    const depth = this.calculateInsertionDepth(currentStrokes, insertIndex);
    const newStroke = this.createSelfStroke(block, depth);

    const updated = [...currentStrokes];
    updated.splice(insertIndex, 0, newStroke);
    this.strokeRenderer.updateStrokes(updated);

    this.availableDataService.incrementUsage(block.tagName);
    this.filterBlocks();
    const active = this.getActiveVisibleStrokes();
    this.collapseManager.updateVisibleLineNumbers(active);

    this.activeLineId = newStroke.id;
    this.cdr.markForCheck();
  }


  onStrokeItemPointerDown(event: PointerEvent, stroke: StrokeWithLine): void {
    // Для CLOSE тегов в textMode вызываем setActiveLine и не блокируем событие
    if (stroke.type === StrokeType.CLOSE && this.textMode) {
      this.setActiveLine(stroke, event);
      return;
    }

    // Для CLOSE тегов в не-textMode не делаем ничего (они не drag-аются)
    if (stroke.type === StrokeType.CLOSE) {
      return;
    }

    // Проверяем, не кликнули ли на textMode элементах
    const target = event.target as HTMLElement;
    const isTextModeElement =
      this.textMode ||
      target.closest('.text-mode-container') !== null ||
      target.closest('.stroke-text.text-mode') !== null ||
      target.closest('.stroke-text-overlay') !== null;

    if (isTextModeElement) {
      // Если кликнули на textMode элементах, вызываем setActiveLine напрямую
      // и не блокируем событие, чтобы браузер мог установить позицию курсора
      if (this.textMode) {
        this.setActiveLine(stroke, event);
      }
      return;
    }

    // Для drag режима предотвращаем Swiper от перехвата событий
    event.stopPropagation();
  }

  onStrokeItemMouseDown(event: MouseEvent, stroke: StrokeWithLine): void {
    // Для CLOSE тегов в textMode вызываем setActiveLine и не блокируем событие
    if (stroke.type === StrokeType.CLOSE && this.textMode) {
      this.setActiveLine(stroke, event);
      return;
    }

    // Для CLOSE тегов в не-textMode не делаем ничего (они не drag-аются)
    if (stroke.type === StrokeType.CLOSE) {
      return;
    }

    // Проверяем, не кликнули ли на textMode элементах
    const target = event.target as HTMLElement;
    const isTextModeElement =
      this.textMode ||
      target.closest('.text-mode-container') !== null ||
      target.closest('.stroke-text.text-mode') !== null ||
      target.closest('.stroke-text-overlay') !== null;

    if (isTextModeElement) {
      // Если кликнули на textMode элементах, вызываем setActiveLine напрямую
      // и не блокируем событие, чтобы браузер мог установить позицию курсора
      if (this.textMode) {
        this.setActiveLine(stroke, event);
      }
      return;
    }

    // Для drag режима предотвращаем Swiper от перехвата событий
    event.stopPropagation();
  }

  onDragStarted(stroke: StrokeWithLine): void {
    this.isEditorDrag = true;
    this.dragOriginIsPalette = false;
    this.dragInteraction.emit();
    if (stroke.type === StrokeType.OPEN) {
      const range = this.collapseManager.findRange(stroke.id);
      if (range) {
        const strokes = this.strokeRenderer.currentStrokes;
        for (let idx = range.start + 1; idx <= range.end; idx++) {
          const child = strokes[idx];
          if (child) {
            this.dragHiddenIds.add(child.id);
          }
        }
      }
    }

    const active = this.getActiveVisibleStrokes();
    this.collapseManager.updateVisibleLineNumbers(active);

    this.cdr.markForCheck();
    this.cdr.detectChanges();
  }

  onDragEnded(): void {
    this.isEditorDrag = false;
    if (this.dragHiddenIds.size) {
      this.dragHiddenIds.clear();
      this.cdr.markForCheck();
      this.cdr.detectChanges();
    }
  }

  getLineNumber(stroke: StrokeWithLine, fallbackIndex: number): number {
    if (this.dragHiddenIds.size) {
      const active = this.getActiveVisibleStrokes();
      const idx = active.findIndex(item => item.id === stroke.id);
      if (idx !== -1) {
        return idx + 1;
      }
    }
    return stroke.lineNumber ?? fallbackIndex + 1;
  }

  onTextModeFocus(stroke: StrokeWithLine, event?: FocusEvent): void {
    if (!this.textMode) {
      return;
    }

    if (event?.isTrusted) {
      this.textModePreferredColumn = null;
    }

    if (event) {
      const element = event.target as HTMLElement;

      // Устанавливаем флаг что этот stroke редактируется
      this.focusedStrokeId = stroke.id;
      this.textModeOriginals.set(stroke.id, stroke.text);

      // Получаем чистый текст для редактирования
      const cleanText = this.getTextModeDisplay(stroke);

      // Если элемент пустой или содержит HTML, заменяем на чистый текст
      // Это важно для корректного редактирования
      if (element.innerHTML !== cleanText && element.textContent !== cleanText) {
        element.textContent = cleanText;
      }

      // Восстанавливаем курсор в конец после небольшой задержки
      const hadSelection = this.hasSelectionInside(element);
      requestAnimationFrame(() => {
        if (document.activeElement === element) {
          const pending =
            this.pendingCaretRestore?.strokeId === stroke.id
              ? this.pendingCaretRestore.offset
              : null;
          if (pending !== null) {
            this.setCaretPosition(element, pending);
            this.pendingCaretRestore = null;
          } else if (!hadSelection) {
            const fallbackOffset = this.textMode
              ? (element.textContent?.length ?? 0)
              : (element.innerText?.length ?? 0);
            this.setCaretPosition(element, fallbackOffset);
          }
        }
      });
    } else {
      // Если event не передан, просто устанавливаем флаг
      this.focusedStrokeId = stroke.id;
      this.textModeOriginals.set(stroke.id, stroke.text);
    }
  }

  onTextModeInput(event: Event, stroke: StrokeWithLine): void {
    if (!this.textMode) return;
    if (this.isFlushingTextMode) return; // Guard against re-entrancy

    event.stopPropagation();
    this.textModePreferredColumn = null;

    const element = event.target as HTMLElement;
    const text = element.textContent ?? '';
    const caretOffset = this.getCaretOffset(element);
    this.pendingCaretRestore = { strokeId: stroke.id, offset: caretOffset };

    stroke.text = text;
    this.textModePendingUpdates.set(stroke.id, text);

    this.scheduleTextModeFlush();
    this.invalidateTextModeHighlightCache();
    this.textModeInitialized.delete(stroke.id);
  }

  private applyTextModeAutoCompletion(
    stroke: StrokeWithLine,
    element: HTMLElement,
    newText: string,
    caretOffset: number
  ): void {
    this.textModePreferredColumn = null;
    element.textContent = newText;
    this.pendingCaretRestore = { strokeId: stroke.id, offset: caretOffset };
    stroke.text = newText;
    this.textModePendingUpdates.set(stroke.id, newText);
    this.scheduleTextModeFlush();
    this.invalidateTextModeHighlightCache();
    // Инвалидируем overlay кеш при изменении текста
    this.highlightOverlayCache.delete(stroke.id);
    this.highlightOverlayText.delete(stroke.id);
    this.textModeInitialized.delete(stroke.id);
    this.setCaretPosition(element, caretOffset);
  }

  private tryHandleAutoComplete(
    event: KeyboardEvent,
    stroke: StrokeWithLine,
    element: HTMLElement
  ): boolean {
    const content = element.textContent ?? '';
    const { start, end } = this.getSelectionOffsets(element);
    const beforeText = content.slice(0, start);
    const afterText = content.slice(end);
    const selectionText = content.slice(start, end);

    const autoCompleteResult = this.autoComplete.getAutoComplete({
      key: event.key,
      langId: this.codingLangId,
      beforeText,
      afterText,
      selectionText,
    });

    if (!autoCompleteResult) {
      return false;
    }

    const newText = beforeText + autoCompleteResult.insertedText + afterText;
    const caretOffset = beforeText.length + autoCompleteResult.caretOffset;
    this.applyTextModeAutoCompletion(stroke, element, newText, caretOffset);
    event.preventDefault();
    return true;
  }

  private tryHandleAutoCompleteEnter(stroke: StrokeWithLine, element: HTMLElement): boolean {
    const content = element.textContent ?? '';
    const { start, end } = this.getSelectionOffsets(element);
    if (start !== end) {
      return false;
    }

    const beforeText = content.slice(0, start);
    const afterText = content.slice(end);

    // Проверяем границу в текущей строке
    const boundaryResult = this.detectAutoCompleteBoundary(beforeText, afterText);
    if (!boundaryResult) {
      return false;
    }

    // Если закрывающий тег найден в текущей строке - используем стандартную логику
    if (boundaryResult.inCurrentLine) {
      this.applyTextModeAutoCompletion(stroke, element, beforeText, beforeText.length);

      this.textModePreferredColumn = null;
      const parentDepth = stroke.depth ?? 0;
      const segments = [beforeText, '', afterText];
      const depths = [parentDepth, parentDepth + 1, parentDepth];
      const originalId = stroke.id;

      this.replaceStrokeWithTextSegments(stroke, segments, depths);
      this.invalidateTextModeHighlightCache();

      const strokes = this.strokeRenderer.currentStrokes;
      const startIndex = strokes.findIndex(s => s.id === originalId);
      if (startIndex === -1) {
        return false;
      }

      const middleStroke = strokes[startIndex + 1];
      if (!middleStroke) {
        return false;
      }

      const middleId = middleStroke.id;
      this.activeLineId = middleId;
      this.activeLineIdToScroll = middleId;
      this.pendingCaretRestore = { strokeId: middleId, offset: 0 };

      this.cdr.detectChanges();
      requestAnimationFrame(() => {
        this.handlePendingFocus(middleId);
        this.performScrollToActiveLine();
      });

      return true;
    }

    // МНОГОСТРОЧНАЯ ЛОГИКА: закрывающий тег найден в других строках
    // Разбиваем текущую строку и вставляем новую строку между открывающим и закрывающим тегом
    if (boundaryResult.tagName) {
      this.applyTextModeAutoCompletion(stroke, element, beforeText, beforeText.length);

      this.textModePreferredColumn = null;
      const parentDepth = stroke.depth ?? 0;
      // Разбиваем только на две части: beforeText и пустая строка
      // Закрывающий тег остается в других строках
      const segments = [beforeText, ''];
      const depths = [parentDepth, parentDepth + 1];
      const originalId = stroke.id;

      this.replaceStrokeWithTextSegments(stroke, segments, depths);
      this.invalidateTextModeHighlightCache();

      const strokes = this.strokeRenderer.currentStrokes;
      const startIndex = strokes.findIndex(s => s.id === originalId);
      if (startIndex === -1) {
        return false;
      }

      const middleStroke = strokes[startIndex + 1];
      if (!middleStroke) {
        return false;
      }

      const middleId = middleStroke.id;
      this.activeLineId = middleId;
      this.activeLineIdToScroll = middleId;
      this.pendingCaretRestore = { strokeId: middleId, offset: 0 };

      this.cdr.detectChanges();
      requestAnimationFrame(() => {
        this.handlePendingFocus(middleId);
        this.performScrollToActiveLine();
      });

      return true;
    }

    return false;
  }

  private detectAutoCompleteBoundary(beforeText: string, afterText: string): { inCurrentLine: boolean; tagName?: string } | null {
    // Проверяем HTML теги
    const htmlMatch = beforeText.match(/<([a-zA-Z][\w-]*)([^<>]*)>$/);
    if (htmlMatch) {
      const tagName = htmlMatch[1].toLowerCase();
      const closing = `</${tagName}>`;

      // Проверяем закрывающий тег в текущей строке
      if (afterText.startsWith(closing)) {
        return { inCurrentLine: true, tagName };
      }

      // МНОГОСТРОЧНАЯ ЛОГИКА: ищем закрывающий тег в следующих строках
      const currentStrokes = this.strokeRenderer.currentStrokes;
      const currentIndex = currentStrokes.findIndex(s => s.id === this.focusedStrokeId);

      if (currentIndex >= 0) {
        // Ищем закрывающий тег в следующих строках
        for (let i = currentIndex + 1; i < currentStrokes.length; i++) {
          const nextStroke = currentStrokes[i];
          if (!nextStroke) break;

          const nextText = this.toEditorView(nextStroke.text ?? '', nextStroke.type);

          // Если нашли закрывающий тег
          if (nextText.includes(closing)) {
            return { inCurrentLine: false, tagName };
          }

          // Если встретили другой открывающий тег на том же уровне - прекращаем поиск
          const nextDepth = nextStroke.depth ?? 0;
          const currentDepth = currentStrokes[currentIndex]?.depth ?? 0;
          if (nextDepth <= currentDepth && nextText.match(/<[a-zA-Z][\w-]*[^>]*>/)) {
            break;
          }
        }
      }
    }

    // Проверяем парные символы (скобки, фигурные скобки)
    const trimmedBefore = beforeText.replace(/\s+$/g, '');
    const lastChar = trimmedBefore.charAt(trimmedBefore.length - 1);
    const pairs: Record<string, string> = {
      '{': '}',
      '[': ']',
      '(': ')',
    };

    const expectedClosing = pairs[lastChar];
    if (expectedClosing && afterText.startsWith(expectedClosing)) {
      return { inCurrentLine: true };
    }

    return null;
  }

  /**
   * Планирует отложенный flush обновлений text mode
   * Использует queueMicrotask для оптимальной производительности
   */
  private scheduleTextModeFlush(): void {
    if (!this.textMode) {
      return;
    }
    if (this.textModeFlushScheduled) {
      return; // Уже запланирован
    }
    this.textModeFlushScheduled = true;
    queueMicrotask(() => this.flushTextModeSafe());
  }

  /**
   * Безопасный flush с защитой от повторного входа
   */
  private flushTextModeSafe(): void {
    if (this.isFlushingTextMode) {
      return; // Guard against re-entrancy
    }

    this.textModeFlushScheduled = false;
    this.isFlushingTextMode = true;

    try {
      this.flushPendingTextModeUpdates();
    } finally {
      this.isFlushingTextMode = false;
    }
  }

  /**
   * Чистый, простой flush без параметров
   * Обрабатывает все pending updates
   */
  private flushPendingTextModeUpdates(): void {
    if (!this.textModePendingUpdates.size) {
      return;
    }

    const updates = [...this.textModePendingUpdates.entries()]
      .map(([id, text]) => ({ id, text }));

    this.textModePendingUpdates.clear();
    this.strokeRenderer.bulkUpdateStrokes(updates);
    this.invalidateTextModeHighlightCache();
  }

  /**
   * Позволяет внешнему компоненту обновить strokes без пересоздания редактора
   */
  setExternalStrokes(strokes: Stroke[]): void {
    if (!Array.isArray(strokes)) {
      return;
    }

    const prepared =
      strokes.length === 0 && this.textMode
        ? [this.createEmptyStroke()]
        : strokes.map(stroke => ({ ...stroke }));

    this.suppressStrokesEmit += 1;
    this.strokeRenderer.updateStrokes(prepared);
    if (this.codeAvailableData && this.codeAvailableData.length > 0) {
      this.availableDataService.recalculateUsage(prepared);
    }
    this.textModeOriginals.clear();
    this.textModeInitialized.clear();
    this.invalidateTextModeHighlightCache();
    // Используем detectChanges вместо markForCheck для немедленного обновления
    // это необходимо при синхронной загрузке данных из внешнего источника
    this.cdr.detectChanges();
  }

  getCurrentStrokesSnapshot(): Stroke[] {
    return this.strokeRenderer.getStrokes().map(stroke => ({ ...stroke }));
  }

  applyExternalStrokePatch(updates: Stroke[]): void {
    if (!Array.isArray(updates) || !updates.length) {
      return;
    }
    const prepared = updates.map(stroke => ({ ...stroke }));
    this.suppressStrokesEmit += 1;
    this.strokeRenderer.bulkUpdateStrokes(prepared.map(stroke => ({
      id: stroke.id,
      text: stroke.text,
      type: stroke.type,
      depth: stroke.depth,
      flags: stroke.flags,
      closeId: stroke.closeId
    })));
    const refreshed = this.strokeRenderer.getStrokes();
    if (this.codeAvailableData && this.codeAvailableData.length > 0) {
      this.availableDataService.recalculateUsage(refreshed);
    }
    this.cdr.markForCheck();
  }


  onTextModeKeydown(event: KeyboardEvent, stroke: StrokeWithLine): void {
    if (!this.textMode) {
      return;
    }

    const element = event.target as HTMLElement | null;
    if (!element) {
      return;
    }

    if (this.tryHandleAutoComplete(event, stroke, element)) {
      return;
    }

    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      if (event.shiftKey || event.altKey || event.metaKey || event.ctrlKey) {
        this.textModePreferredColumn = null;
        return;
      }

      event.preventDefault();
      const direction = event.key === 'ArrowUp' ? -1 : 1;
      const element = event.target as HTMLElement;
      this.handleTextModeVerticalNavigation(direction, stroke, element);
      return;
    }

    this.textModePreferredColumn = null;

    if (event.key === 'Enter') {
      event.preventDefault();

      if (this.tryHandleAutoCompleteEnter(stroke, element)) {
        return;
      }

      const caretOffset = this.getCaretOffset(element);
      const currentText = element.textContent ?? '';
      const beforeText = currentText.slice(0, caretOffset);
      const afterText = currentText.slice(caretOffset);
      element.textContent = beforeText;

      const focusId = this.replaceStrokeWithTextSegments(stroke, [beforeText, afterText]);
      if (focusId !== null) {
        this.activeLineIdToScroll = focusId;
        this.cdr.detectChanges();
        requestAnimationFrame(() => {
          this.handlePendingFocus(focusId);
          this.performScrollToActiveLine();
        });
      }
      return;
    }

    if (event.key === 'Tab') {
      event.preventDefault();
      const caretOffset = this.getCaretOffset(element);
      const newDepth = (stroke.depth ?? 0) + 1;

      this.strokeRenderer.updateStroke(stroke.id, { depth: newDepth });
      this.updateLocalStroke(stroke.id, { depth: newDepth });
      stroke.depth = newDepth;

      requestAnimationFrame(() => {
        const target = this.scrollContainer?.nativeElement.querySelector<HTMLElement>(
          `.stroke-text.text-mode[data-stroke-id="${stroke.id}"]`
        ) ?? element;
        this.setCaretPosition(target, caretOffset);
      });
      return;
    }

    if (event.key === 'Backspace') {
      const selection = window.getSelection();
      const caretOffset = this.getCaretOffset(element);

      if (caretOffset === 0 && selection && selection.isCollapsed) {
        event.preventDefault();
        const strokes = this.strokeRenderer.currentStrokes;
        const index = strokes.findIndex(s => s.id === stroke.id);

        if ((stroke.depth ?? 0) > 0) {
          const strokesCopy = [...strokes];
          const indices: number[] = [];

          for (let i = index; i < strokesCopy.length; i++) {
            const candidate = strokesCopy[i];
            if (!candidate) break;
            if (candidate.depth === undefined || candidate.depth < (stroke.depth ?? 0)) break;
            indices.push(i);
            if (candidate.type === StrokeType.CLOSE && candidate.depth === (stroke.depth ?? 0)) break;
          }

          const newDepthValue = Math.max(0, (stroke.depth ?? 0) - 1);
          const updates: { id: number; depth: number }[] = [];

          for (const idx of indices) {
            const targetStroke = strokesCopy[idx];
            if (!targetStroke || targetStroke.depth === undefined) continue;
            const depth = Math.max(0, targetStroke.depth - 1);
            updates.push({ id: targetStroke.id, depth });
          }

          for (const update of updates) {
            this.strokeRenderer.updateStroke(update.id, { depth: update.depth });
            this.updateLocalStroke(update.id, { depth: update.depth });
          }

          const focusTarget = this.scrollContainer?.nativeElement.querySelector<HTMLElement>(
            `.stroke-text.text-mode[data-stroke-id="${stroke.id}"]`
          ) ?? element;

          requestAnimationFrame(() => this.setCaretPosition(focusTarget, 0));

          return;
        }

        if (index <= 0) {
          return;
        }

        const prevStroke = strokes[index - 1];
        if (!prevStroke) {
          return;
        }

        const prevDisplay = this.toEditorView(prevStroke.text, prevStroke.type);
        const currentDisplay = element.innerText ?? '';
        const mergedSegments = [prevDisplay + currentDisplay];

        const focusId = this.replaceStrokeWithTextSegments(prevStroke as StrokeWithLine, mergedSegments);
        if (focusId !== null) {
          this.strokeRenderer.deleteStroke(stroke.id);
          this.textModeOriginals.delete(stroke.id);
          this.activeLineIdToScroll = focusId;
          this.cdr.detectChanges();
          requestAnimationFrame(() => {
            const target = this.scrollContainer?.nativeElement.querySelector<HTMLElement>(
              `.stroke-text.text-mode[data-stroke-id="${focusId}"]`
            );
            if (target) {
              target.focus();
              this.setCaretPosition(target, prevDisplay.length);
            }
            this.performScrollToActiveLine();
          });
        }
      }

      return;
    }

    if (event.key === 'Escape') {
      event.preventDefault();
      const original = this.textModeOriginals.get(stroke.id);
      if (original !== undefined) {
        const element = event.target as HTMLElement;
        element.innerText = this.toEditorView(original, stroke.type);
      }
      (event.target as HTMLElement)?.blur();
    }
  }

  onTextModePaste(event: ClipboardEvent, stroke: StrokeWithLine): void {
    if (!this.textMode) {
      return;
    }

    this.scheduleTextModeFlush();
    const clipboardData = event.clipboardData ?? (window as any).clipboardData;
    const pastedText = clipboardData?.getData?.('text/plain') ?? '';
    if (!pastedText) {
      return;
    }

    event.preventDefault();

    const element = event.target as HTMLElement;
    const { start, end } = this.getSelectionOffsets(element);
    const currentContent = element.innerText ?? '';

    const beforeText = currentContent.slice(0, start);
    const afterText = currentContent.slice(end);

    const lines = pastedText.split(/\r?\n/);
    if (!lines.length) {
      return;
    }

    const baseDepth = stroke.depth ?? 0;
    const currentLineSpaces = beforeText.length;
    const lineLeadingSpaces = lines.map((line: string) => (line.match(/^\s*/) || [''])[0].length);
    const minTrailingSpaces =
      lines.length > 1
        ? Math.min(...lineLeadingSpaces.slice(1), Number.MAX_SAFE_INTEGER)
        : lineLeadingSpaces[0];

    const segments: string[] = [];
    const depths: number[] = [];

    lines.forEach((line: string, index: number) => {
      const trimmed = line.replace(/^\s+/, '');
      const rawLeadingSpaces = lineLeadingSpaces[index];

      let depth = baseDepth;
      if (index === 0) {
        depth = baseDepth;
      } else {
        const effectiveSpaces = Math.max(0, rawLeadingSpaces - minTrailingSpaces);
        depth = baseDepth + Math.floor(effectiveSpaces / this.spacesPerDepth);
      }

      let segmentText = trimmed;
      if (index === 0) {
        segmentText = beforeText + trimmed;
      } else if (index === lines.length - 1) {
        segmentText = trimmed + afterText;
      }

      segments.push(segmentText);
      depths.push(Math.max(0, depth));
    });

    const focusId = this.replaceStrokeWithTextSegments(stroke, segments, depths);
    if (focusId !== null) {
      this.activeLineIdToScroll = focusId;
      this.cdr.detectChanges();
      requestAnimationFrame(() => {
        this.handlePendingFocus(focusId);
        this.performScrollToActiveLine();
      });
    }
  }

  onTextModeBlur(stroke: StrokeWithLine, event: FocusEvent): void {
    if (!this.textMode) {
      return;
    }

    const element = event.target as HTMLElement;

    // Текст уже сохранен в input, просто очищаем и обновляем подсветку
    this.textModeOriginals.delete(stroke.id);
    this.scheduleTextModeFlush();

    if (this.focusedStrokeId === stroke.id) {
      this.focusedStrokeId = null;
    }
  }

  getTextModeDisplay(stroke: StrokeWithLine): string {
    return this.toEditorView(stroke.text ?? '', stroke.type);
  }


  private getOrBuildTextModeHighlightLines(): string[] {
    if (!this.textMode || !this.visibleStrokes.length) {
      this.textModeHighlightKey = null;
      this.textModeHighlightLines = [];
      return [];
    }

    const snapshotKey = this.getTextModeSnapshotKey();
    if (
      this.textModeHighlightKey === snapshotKey &&
      this.textModeHighlightLines.length === this.visibleStrokes.length
    ) {
      return this.textModeHighlightLines;
    }

    const language = this.getLanguageForHighlight(this.codingLangId);

    // Используем специальный маркер для переносов строк, чтобы они не разрывали HTML теги подсветки
    // Это позволяет правильно обрабатывать разорванные теги (<p на одной строке, >text</p> на другой)
    // Используем Unicode Private Use Area символ, который не обрабатывается HTML парсером
    const LINE_BREAK_MARKER = '\uE000';
    const documentText = this.visibleStrokes
      .map(s => this.toEditorView(s.text ?? '', s.type))
      .join(LINE_BREAK_MARKER);

    const highlighted = this.highlightCache.highlight(documentText, language);

    // Разбиваем по маркеру, а не по \n, чтобы сохранить структуру подсветки
    this.textModeHighlightLines = highlighted.split(LINE_BREAK_MARKER);
    this.textModeHighlightKey = snapshotKey;
    return this.textModeHighlightLines;
  }

  private getTextModeSnapshotKey(): string {
    return this.visibleStrokes
      .map(stroke => `${stroke.id}:${stroke.text ?? ''}`)
      .join('\n');
  }

  private invalidateTextModeHighlightCache(): void {
    this.textModeHighlightKey = null;
    this.textModeHighlightLines = [];
    // Инвалидируем overlay кеш при изменении структуры
    this.highlightOverlayCache.clear();
    this.highlightOverlayText.clear();
  }

  /**
   * Преобразует LangId в строку для highlight-cache
   */
  private getLanguageForHighlight(langId: LangId): string {
    switch (langId) {
      case LangId.HTML:
        return 'html';
      case LangId.CSS:
        return 'css';
      case LangId.JS:
        return 'javascript';
      default:
        return 'html';
    }
  }

  /**
   * Проверяет, находится ли stroke в фокусе (редактируется)
   */
  isStrokeFocused(strokeId: number): boolean {
    return this.focusedStrokeId === strokeId;
  }

  /**
   * OVERLAY ARCHITECTURE: Кеш для overlay подсветки
   */
  private highlightOverlayCache = new Map<number, SafeHtml>();
  private highlightOverlayText = new Map<number, string>();

  /**
   * OVERLAY ARCHITECTURE: Получает HTML для overlay подсветки
   * Использует многострочную подсветку для правильного контекста
   * НЕ трогает DOM, НЕ знает про caret, работает только с stroke.text
   */
  getHighlightOverlay(stroke: StrokeWithLine): SafeHtml {
    const currentText = stroke.text || '';
    const cachedText = this.highlightOverlayText.get(stroke.id);

    // Проверяем кеш - если текст не изменился, возвращаем закешированный HTML
    if (cachedText === currentText && this.highlightOverlayCache.has(stroke.id)) {
      return this.highlightOverlayCache.get(stroke.id)!;
    }

    // МНОГОСТРОЧНАЯ ПОДСВЕТКА: Подсвечиваем весь документ, затем извлекаем нужную строку
    // Это важно для правильного контекста (например, незакрытые теги)
    const highlightedLines = this.getOrBuildTextModeHighlightLines();
    const currentIndex = this.visibleStrokes.findIndex(s => s.id === stroke.id);

    let highlighted: string;
    if (currentIndex >= 0 && currentIndex < highlightedLines.length) {
      // Используем строку из многострочной подсветки
      highlighted = highlightedLines[currentIndex];
    } else {
      // Fallback: подсвечиваем только текущую строку (если stroke не найден)
      const displayText = this.toEditorView(currentText, stroke.type);
      const language = this.getLanguageForHighlight(this.codingLangId);
      highlighted = this.highlightCache.highlight(displayText, language);
    }

    // Кешируем результат
    const html = this.sanitizer.bypassSecurityTrustHtml(highlighted);
    this.highlightOverlayCache.set(stroke.id, html);
    this.highlightOverlayText.set(stroke.id, currentText);

    return html;
  }

  /**
   * OVERLAY ARCHITECTURE: Инициализирует textContent для новых text-mode элементов
   * Вызывается только при первом рендере - после этого contenteditable управляет текстом сам
   */
  private initializeTextModeTextContent(): void {
    if (!this.textMode || !this.scrollContainer) return;

    this.visibleStrokes.forEach(stroke => {
      // Пропускаем элементы в фокусе и уже инициализированные
      if (this.focusedStrokeId === stroke.id || this.textModeInitialized.has(stroke.id)) {
        return;
      }

      const element = this.scrollContainer.nativeElement.querySelector<HTMLElement>(
        `.stroke-text.text-mode[data-stroke-id="${stroke.id}"]`
      );

      if (element && element !== document.activeElement) {
        const cleanText = this.getTextModeDisplay(stroke);
        // Устанавливаем textContent только если элемент пустой
        if (!element.textContent || element.textContent.trim().length === 0) {
          element.textContent = cleanText;
        }
        this.textModeInitialized.add(stroke.id);
      }
    });
  }


  private toEditorView(text: string, type: StrokeType): string {
    return text ?? '';
  }

  private fromEditorView(text: string, type: StrokeType): string {
    if (type === StrokeType.TEXT) {
      return text.replace(/\r?\n/g, '');
    }
    return text;
  }

  private getSelectionOffsets(element: HTMLElement): { start: number; end: number } {
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) {
      const length = element.innerText?.length ?? 0;
      return { start: length, end: length };
    }

    const range = selection.getRangeAt(0);
    if (!element.contains(range.startContainer) || !element.contains(range.endContainer)) {
      const length = element.innerText?.length ?? 0;
      return { start: length, end: length };
    }

    const startRange = range.cloneRange();
    startRange.selectNodeContents(element);
    startRange.setEnd(range.startContainer, range.startOffset);
    const start = startRange.toString().length;

    const endRange = range.cloneRange();
    endRange.selectNodeContents(element);
    endRange.setEnd(range.endContainer, range.endOffset);
    const end = endRange.toString().length;

    return { start, end };
  }

  private hasSelectionInside(element: HTMLElement): boolean {
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) {
      return false;
    }
    const range = selection.getRangeAt(0);
    return element.contains(range.startContainer);
  }


  private getCaretOffset(element: HTMLElement): number {
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) {
      // В text-mode используем textContent, иначе innerText
      return this.textMode ? (element.textContent?.length ?? 0) : (element.innerText?.length ?? 0);
    }

    const range = selection.getRangeAt(0);
    if (!element.contains(range.startContainer)) {
      // В text-mode используем textContent, иначе innerText
      return this.textMode ? (element.textContent?.length ?? 0) : (element.innerText?.length ?? 0);
    }

    const preRange = range.cloneRange();
    preRange.selectNodeContents(element);
    preRange.setEnd(range.startContainer, range.startOffset);
    // В text-mode используем textContent для более точного подсчета
    if (this.textMode) {
      // Для text-mode используем textContent напрямую
      const textContent = element.textContent ?? '';
      const rangeText = preRange.toString();
      // Проверяем, что rangeText соответствует началу textContent
      if (textContent.startsWith(rangeText)) {
        return rangeText.length;
      }
      // Fallback: используем стандартный метод
      return preRange.toString().length;
    }
    return preRange.toString().length;
  }

  private handleTextModeVerticalNavigation(
    direction: -1 | 1,
    stroke: StrokeWithLine,
    currentElement: HTMLElement | null
  ): void {
    if (!currentElement || !this.scrollContainer) {
      return;
    }

    this.scheduleTextModeFlush();

    const activeStrokes = this.getActiveVisibleStrokes();
    const currentIndex = activeStrokes.findIndex(item => item.id === stroke.id);
    if (currentIndex === -1) {
      return;
    }

    const targetIndex = currentIndex + direction;
    if (targetIndex < 0 || targetIndex >= activeStrokes.length) {
      return;
    }

    const caretOffset = this.getCaretOffset(currentElement);
    const currentColumn = (stroke.depth ?? 0) * this.spacesPerDepth + caretOffset;
    if (this.textModePreferredColumn === null) {
      this.textModePreferredColumn = currentColumn;
    }

    const targetStroke = activeStrokes[targetIndex];
    const targetElement = this.scrollContainer.nativeElement.querySelector<HTMLElement>(
      `.stroke-text.text-mode[data-stroke-id="${targetStroke.id}"]`
    );
    if (!targetElement) {
      return;
    }

    const preferredColumn = this.textModePreferredColumn ?? currentColumn;
    const targetIndent = (targetStroke.depth ?? 0) * this.spacesPerDepth;
    const targetTextLength = targetElement.textContent?.length ?? 0;
    const maxColumn = targetIndent + targetTextLength;
    const appliedColumn = Math.min(preferredColumn, maxColumn);
    const caretForTarget = Math.max(0, appliedColumn - targetIndent);

    this.pendingCaretRestore = { strokeId: targetStroke.id, offset: caretForTarget };
    this.activeLineId = targetStroke.id;
    this.activeLineIdToScroll = targetStroke.id;

    requestAnimationFrame(() => {
      targetElement.focus({ preventScroll: true });
      this.setCaretPosition(targetElement, caretForTarget);
      this.performScrollToActiveLine();
    });
  }



  getDragPreviewText(stroke: StrokeWithLine): string {
    if (stroke.type === StrokeType.OPEN) {
      const preview = this.collapseManager.getOpenBlockPreview(stroke.id);
      if (preview) {
        return preview;
      }
    }
    return stroke.text;
  }

  private resolveStrokeIdsForDrag(stroke: StrokeWithLine): number[] {
    const strokes = this.strokeRenderer.currentStrokes;
    if (!strokes || strokes.length === 0) {
      return [];
    }

    if (stroke.type === StrokeType.OPEN) {
      const range = this.collapseManager.findRange(stroke.id);
      if (range) {
        return strokes.slice(range.start, range.end + 1).map(s => s.id);
      }
    }

    return [stroke.id];
  }

  isHiddenDuringDrag(strokeId: number): boolean {
    return this.dragHiddenIds.has(strokeId);
  }

  private getActiveVisibleStrokes(): StrokeWithLine[] {
    if (this.dragHiddenIds.size === 0) {
      return this.visibleStrokes;
    }
    return this.visibleStrokes.filter(stroke => !this.dragHiddenIds.has(stroke.id));
  }

  getBlockPreviewText(block: AvailableBlockUsage): string {
    return this.buildSelfText(block);
  }

  getBlockPreviewLang(block: AvailableBlockUsage): LangId {
    if (block.type === 'css') {
      return LangId.CSS;
    }
    if (block.type === 'html') {
      return LangId.HTML;
    }
    if (block.type === 'js') {
      return LangId.JS;
    }
    return this.codingLangId;
  }

  private calculateInsertionDepth(strokes: Stroke[], insertIndex: number): number {
    const previousStroke = insertIndex > 0 ? strokes[insertIndex - 1] : undefined;
    const nextStroke = insertIndex < strokes.length ? strokes[insertIndex] : undefined;
    return this.resolveTargetDepth(previousStroke, nextStroke);
  }

  private resolveTargetDepth(previousStroke?: Stroke, nextStroke?: Stroke): number {
    if (previousStroke?.type === StrokeType.OPEN) {
      const parentDepth = previousStroke.depth ?? 0;
      if (!nextStroke) {
        return parentDepth + 1;
      }
      if (nextStroke.depth > parentDepth) {
        return parentDepth + 1;
      }
      if (nextStroke.type === StrokeType.CLOSE && nextStroke.depth === parentDepth) {
        return parentDepth + 1;
      }
    }

    if (previousStroke) {
      return previousStroke.depth ?? 0;
    }

    if (nextStroke) {
      return nextStroke.depth ?? 0;
    }

    return 0;
  }

  private createSelfStroke(block: AvailableBlockUsage, depth: number): Stroke {
    const id = this.generateStrokeId();
    const text = this.buildSelfText(block);
    return {
      id,
      type: StrokeType.SELF,
      text,
      flags: 0,
      depth,
    };
  }

  private generateStrokeId(): number {
    const current = this.strokeRenderer.currentStrokes;
    let maxId = 0;
    for (const stroke of current) {
      if (stroke.id > maxId) {
        maxId = stroke.id;
      }
    }
    return maxId + 1;
  }

  private getNextStrokeIds(count: number): number[] {
    const current = this.strokeRenderer.currentStrokes;
    let maxId = 0;
    for (const stroke of current) {
      if (stroke.id > maxId) {
        maxId = stroke.id;
      }
    }
    return Array.from({ length: count }, (_, index) => maxId + index + 1);
  }

  private areStrokesEqual(left: Stroke[], right: Stroke[]): boolean {
    if (left.length !== right.length) {
      return false;
    }

    for (let index = 0; index < left.length; index += 1) {
      const a = left[index];
      const b = right[index];

      if (
        a.id !== b.id ||
        a.type !== b.type ||
        a.text !== b.text ||
        (a.depth ?? 0) !== (b.depth ?? 0) ||
        (a.flags ?? 0) !== (b.flags ?? 0) ||
        (a.closeId ?? null) !== (b.closeId ?? null)
      ) {
        return false;
      }
    }

    return true;
  }

  private areStrokeWithLineArraysEqual(left: StrokeWithLine[], right: StrokeWithLine[]): boolean {
    if (left.length !== right.length) {
      return false;
    }

    for (let index = 0; index < left.length; index += 1) {
      const a = left[index];
      const b = right[index];

      if (
        a.id !== b.id ||
        a.type !== b.type ||
        a.text !== b.text ||
        (a.depth ?? 0) !== (b.depth ?? 0) ||
        (a.flags ?? 0) !== (b.flags ?? 0) ||
        (a.closeId ?? null) !== (b.closeId ?? null) ||
        a.lineNumber !== b.lineNumber
      ) {
        return false;
      }
    }

    return true;
  }

  private normalizeEditorSegment(segment: string | undefined): string {
    if (!segment) {
      return '';
    }
    // Заменяем non-breaking spaces на обычные пробелы
    // НЕ удаляем обычные пробелы - они важны для форматирования кода
    const normalized = this.fromEditorView(segment, StrokeType.TEXT).replace(/\u00A0/g, ' ');
    // Возвращаем как есть - не обрезаем пробелы, чтобы сохранить форматирование
    return normalized;
  }

  private replaceStrokeWithTextSegments(
    stroke: StrokeWithLine,
    segments: string[],
    depths?: number[]
  ): number | null {
    this.scheduleTextModeFlush();
    if (segments.length === 0) {
      return null;
    }

    const currentStrokes = this.strokeRenderer.currentStrokes;
    const strokeIndex = currentStrokes.findIndex(s => s.id === stroke.id);
    if (strokeIndex === -1) {
      return null;
    }

    const normalizedSegments = segments.map(segment => this.normalizeEditorSegment(segment));
    const newIds = [stroke.id, ...this.getNextStrokeIds(normalizedSegments.length - 1)];
    const baseDepth = stroke.depth ?? 0;

    const newStrokes: Stroke[] = normalizedSegments.map((text, index) => {
      const strokeId = newIds[index];
      const depth = depths?.[index] ?? baseDepth;
      return {
        id: strokeId,
        type: StrokeType.TEXT,
        text,
        flags: 0,
        depth,
      };
    });

    const updated = [...currentStrokes];
    updated.splice(strokeIndex, 1, ...newStrokes);
    this.strokeRenderer.updateStrokes(updated);

    newStrokes.forEach(item => this.textModeOriginals.set(item.id, item.text));

    return newStrokes[newStrokes.length - 1].id;
  }

  private updateLocalStroke(strokeId: number, updates: Partial<StrokeWithLine>): void {
    const index = this.visibleStrokes.findIndex(s => s.id === strokeId);
    if (index === -1) {
      return;
    }
    const updated = [...this.visibleStrokes];
    updated[index] = { ...updated[index], ...updates };
    this.visibleStrokes = updated;
    this.invalidateTextModeHighlightCache();
  }

  private setCaretPosition(element: HTMLElement, offset: number): void {
    const selection = window.getSelection();
    if (!selection) {
      return;
    }

    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    let remaining = offset;
    let targetNode: Text | null = null;

    while (true) {
      const node = walker.nextNode() as Text | null;
      if (!node) {
        break;
      }
      const length = node.textContent?.length ?? 0;
      if (remaining <= length) {
        targetNode = node;
        break;
      }
      remaining -= length;
    }

    const range = document.createRange();
    if (targetNode) {
      range.setStart(targetNode, Math.max(0, remaining));
    } else {
      range.selectNodeContents(element);
      range.collapse(false);
    }

    selection.removeAllRanges();
    selection.addRange(range);
  }

  private buildSelfText(block: AvailableBlockUsage): string {
    const tag = block.tagName;
    if (block.type === 'css') {
      if (block.cssType === 'declaration') {
        return `${tag}: ;`;
      }
      return `${tag} {}`;
    }

    if (block.type === 'html') {
      if (this.voidHtmlTags.has(tag.toLowerCase())) {
        return `<${tag} />`;
      }
      return `<${tag}></${tag}>`;
    }

    return tag;
  }

  /** Set active line for showing action buttons */

  setActiveLine(stroke: StrokeWithLine, event?: Event): void {
    if (this.textMode) {
      // В textMode НЕ вызываем stopPropagation() - позволяем браузеру обработать событие для установки позиции курсора
      if (stroke.id === this.focusedStrokeId && document.activeElement?.getAttribute?.('data-stroke-id') === String(stroke.id)) {
        return;
      }

      this.activeLineId = stroke.id;
      const element = document.querySelector<HTMLElement>(
        `.stroke-text.text-mode[data-stroke-id="${stroke.id}"]`
      );
      if (element) {
        const isDirectTextTarget =
          event?.target instanceof HTMLElement &&
          event.target.classList.contains('stroke-text');
        element.focus({ preventScroll: true });
        if (!isDirectTextTarget) {
          const fallbackOffset = element.textContent?.length ?? 0;
          this.setCaretPosition(element, fallbackOffset);
        }
      }
      return;
    }

    // Для не-textMode вызываем stopPropagation() для предотвращения Swiper
    event?.stopPropagation();

    this.activeLineId = this.activeLineId === stroke.id ? null : stroke.id;
    if (this.activeLineId === stroke.id) {
      this.activeLineIdToScroll = stroke.id;
      requestAnimationFrame(() => {
        this.performScrollToActiveLine();
      });
    } else {
      this.activeLineIdToScroll = null;
    }
  }

  /** Check if line is active */
  isLineActive(strokeId: number): boolean {
    return this.activeLineId === strokeId;
  }

  /** Get collapse button icon based on stroke type and state */
  getCollapseButtonIcon(stroke: StrokeWithLine): string {
    const isCurrentlyCollapsed = (stroke.flags & StrokeFlags.COLLAPSED) !== 0;

    // Если collapsed - показываем expand
    if (isCurrentlyCollapsed) {
      return '⬇️';
    }

    // Если SELF - значит это уже collapsed версия, но показываем expand для разворачивания
    if (stroke.type === StrokeType.SELF) {
      return '⬇️';
    }

    // Если OPEN - можно свернуть
    if (stroke.type === StrokeType.OPEN) {
      return '⬆️';
    }

    return '⬇️';
  }

  /** Get collapse button title based on stroke type and state */
  getCollapseButtonTitle(stroke: StrokeWithLine): string {
    const isCurrentlyCollapsed = (stroke.flags & StrokeFlags.COLLAPSED) !== 0;

    // Если collapsed - показываем expand
    if (isCurrentlyCollapsed) {
      return 'Expand';
    }

    // Если SELF - значит это уже collapsed версия, но показываем expand для разворачивания
    if (stroke.type === StrokeType.SELF) {
      return 'Expand';
    }

    // Если OPEN - можно свернуть
    if (stroke.type === StrokeType.OPEN) {
      return 'Collapse';
    }

    return 'Collapse';
  }

  /** Delete stroke with range checking for block elements */
  async deleteStroke(stroke: StrokeWithLine): Promise<void> {
    // SELF тег - это самозакрывающийся тег (уже свернутый или void)
    if (stroke.type === StrokeType.SELF) {
      const confirmed = await presentAlertConfirm(
        '⚠️ Delete Line',
        'Are you sure you want to delete this line?',
        this.dialog
      );

      if (confirmed) {
        // Обновляем счетчики ПЕРЕД удалением
        this.updateUsageOnDelete(stroke);
        this.strokeRenderer.deleteStroke(stroke.id);
        this.activeLineId = null;
        this.cdr.detectChanges();
      }
    } else if (stroke.type === StrokeType.OPEN) {
      // Для блочных элементов нужно показать предупреждение
      const range = this.collapseManager.findRange(stroke.id);
      if (range) {
        const linesToDelete = range.end - range.start + 1;
        const confirmed = await presentAlertConfirm(
          '⚠️ Delete Code',
          `Are you sure? This will delete ${linesToDelete} lines of code.`,
          this.dialog
        );

        if (confirmed) {
          // Обновляем счетчики ПЕРЕД удалением (т.к. нужен исходный массив)
          this.updateUsageOnDelete(stroke);
          this.strokeRenderer.deleteBlock(stroke.id);
          this.activeLineId = null;
          this.cdr.detectChanges();
        }
      }
    } else {
      // Для обычных строк (TEXT, CLOSE) просто удаляем
      const confirmed = await presentAlertConfirm(
        '⚠️ Delete Line',
        'Are you sure you want to delete this line?',
        this.dialog
      );

      if (confirmed) {
        // Обновляем счетчики ПЕРЕД удалением
        this.updateUsageOnDelete(stroke);
        this.strokeRenderer.deleteStroke(stroke.id);
        this.activeLineId = null;
        this.cdr.detectChanges();
      }
    }
  }

  /**
   * Извлекает имя тега из текста stroke
   * Согласно HTML правилам: парсер идёт по символам, встречает <, затем пытается понять тип
   * Пробелы/переносы строк разрешены внутри тега, но нельзя разрывать имя тега
   * Поддерживает: <div>, <div class="x">, <p\n  class="x"\n>, </p>, <br/>
   */
  private extractTagName(text: string): string | null {
    if (!text) {
      return null;
    }

    // Нормализуем whitespace (переносы строк становятся пробелами для парсинга)
    // Это важно для разорванных тегов (<p на одной строке, > на другой)
    const normalizedText = text.replace(/[\r\n\t\f\v]/g, ' ');

    // Ищем начало тега: < или </, затем пробелы (опционально), затем имя тега
    // Имя тега начинается с буквы (ASCII letter) и может содержать буквы, цифры, дефисы
    // После имени тега могут быть пробелы, атрибуты, или сразу >
    const match = normalizedText.match(/<(\s*\/)?\s*([a-zA-Z][\w-]*)/);

    if (match && match[2]) {
      // Возвращаем имя тега (в нижнем регистре для консистентности)
      return match[2].toLowerCase();
    }

    return null;
  }

  /**
   * Обновляет счетчики использования при удалении stroke
   * 
   * При удалении блока (OPEN-CLOSE) обрабатывает ВСЕ вложенные теги рекурсивно.
   * Например: при удалении <div><p></p></div> уменьшит счетчики и для div, и для p.
   */
  private updateUsageOnDelete(stroke: StrokeWithLine): void {
    // Если это OPEN тег с закрывающим CLOSE, нужно обработать весь блок
    if (stroke.type === StrokeType.OPEN && stroke.closeId) {
      // Находим диапазон для удаленного блока [OPEN, ... content ..., CLOSE]
      const startIdx = this.strokes.findIndex(s => s.id === stroke.id);
      const endIdx = this.strokes.findIndex(s => s.id === stroke.closeId);

      if (startIdx !== -1 && endIdx !== -1) {
        // Обрабатываем все теги в диапазоне (включая вложенные)
        const range = this.strokes.slice(startIdx, endIdx + 1);

        for (const item of range) {
          // Обрабатываем только OPEN и SELF теги (CLOSE и TEXT пропускаем)
          if (item.type === StrokeType.OPEN || item.type === StrokeType.SELF) {
            const tagName = this.extractTagName(item.text);
            if (tagName) {
              this.availableDataService.decrementUsage(tagName);
            }
          }
        }
      }
    } else {
      // Для SELF тегов и отдельных строк - просто уменьшаем счетчик
      const tagName = this.extractTagName(stroke.text);
      if (tagName) {
        this.availableDataService.decrementUsage(tagName);
      }
    }
  }

  /**
   * Выполняет скролл к активной строке
   */
  private performScrollToActiveLine(): void {
    if (!this.scrollContainer || this.activeLineIdToScroll === null) {
      return;
    }

    const activeElement = document.querySelector('.stroke-item.active');
    if (!activeElement || !this.scrollContainer.nativeElement) {
      return;
    }

    const scrollContainer = this.scrollContainer.nativeElement;
    const buttons = activeElement.querySelector('.action-buttons-inline');

    // Если есть кнопки, проверяем видимость по горизонтали
    if (buttons) {
      const buttonRect = buttons.getBoundingClientRect();
      const containerRect = scrollContainer.getBoundingClientRect();

      // Прокручиваем по горизонтали если кнопки не видны справа
      if (buttonRect.right > containerRect.right) {
        const scrollLeft = buttonRect.right - containerRect.right + scrollContainer.scrollLeft;
        scrollContainer.scrollTo({
          left: scrollLeft,
          behavior: 'smooth'
        });
      }
      // Прокручиваем по горизонтали если кнопки не видны слева
      else if (buttonRect.left < containerRect.left) {
        const scrollLeft = buttonRect.left - containerRect.left + scrollContainer.scrollLeft;
        scrollContainer.scrollTo({
          left: scrollLeft,
          behavior: 'smooth'
        });
      }
    }

    // Также проверяем вертикальную видимость
    const containerRect = scrollContainer.getBoundingClientRect();
    const elementRect = activeElement.getBoundingClientRect();

    if (elementRect.top < containerRect.top || elementRect.bottom > containerRect.bottom) {
      const scrollOffset = elementRect.top - containerRect.top + scrollContainer.scrollTop - 50;
      scrollContainer.scrollTo({
        top: Math.max(0, scrollOffset),
        behavior: 'smooth'
      });
    }
  }

  /**
   * Обрабатывает ожидающий фокус для text-mode
   */
  private handlePendingFocus(strokeId: number): void {
    if (!this.textMode || !this.scrollContainer) {
      return;
    }

    const target = this.scrollContainer.nativeElement.querySelector<HTMLElement>(
      `.stroke-text.text-mode[data-stroke-id="${strokeId}"]`
    );
    if (target) {
      // Не меняем caret, просто убеждаемся что элемент в фокусе
      target.focus({ preventScroll: true });
      requestAnimationFrame(() => target.scrollIntoView({ block: 'nearest' }));
    }
  }

  ngOnDestroy(): void {
    // При уничтожении компонента делаем синхронный flush
    this.flushTextModeSafe();
    this.subVisible?.unsubscribe();
    this.subStrokes?.unsubscribe();
    this.subBlocks?.unsubscribe();
  }
}
