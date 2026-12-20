import { Injectable } from "@angular/core";
import { BehaviorSubject } from "rxjs";
import { CollapsedData, CollapseResult, SubtreeRange } from "src/app/types/code-editor/collapsed.types";
import { Stroke, StrokeType, StrokeFlags, StrokeWithLine } from "src/app/types/code-editor/stroke.types";
import { LangId } from "src/app/types/enums/coding-languages.enum";

interface CollapseRenderContext {
  open: Stroke;
  close: Stroke;
  hidden: Stroke[];
  textStrokes: Stroke[];
  hiddenCount: number;
  isTextOnly: boolean;
}

@Injectable()
export class CollapseManagerService {
  private strokes: Stroke[] = [];
  private visibleStrokes: StrokeWithLine[] = [];
  private collapsed: CollapsedData[] = [];
  private cache = new Map<number, Stroke[]>();
  private langId: LangId = LangId.HTML;
  private idToIndex: Map<number, number> = new Map();
  private lineNumbersMap = new Map<number, number>(); // Кэш lineNumber по strokeId - пересчитывается только при необходимости

  private visibleSubject = new BehaviorSubject<StrokeWithLine[]>([]);
  public visible$ = this.visibleSubject.asObservable();

  setLanguage(lang: LangId): void {
    this.langId = lang;
  }

  private getCollapseRenderer(): (context: CollapseRenderContext) => string | null {
    const renderersCollapse: Record<LangId, (context: CollapseRenderContext) => string | null> = {
      [LangId.HTML]: this.renderCollapseHtml.bind(this),
      [LangId.CSS]: this.renderCollapseCss.bind(this),
      [LangId.JS]: this.renderCollapseJs.bind(this),
    };
    return renderersCollapse[this.langId] ?? renderersCollapse[LangId.HTML];
  }

  private buildIdIndexMap(): void {
    this.idToIndex.clear();
    this.strokes.forEach((stroke, index) => {
      this.idToIndex.set(stroke.id, index);
    });
  }

  setStrokes(strokes: Stroke[]): void {
    this.strokes = strokes;
    this.buildIdIndexMap();
    this.lineNumbersMap.clear();
    this.visibleStrokes = [];
    this.collapsed = [];
    this.cache.clear();
    this.emitVisible();
  }

  /**
   * Обновляет strokes без сброса collapsed состояния
   */
  updateStrokes(strokes: Stroke[]): void {
    const oldLength = this.strokes.length;
    this.strokes = strokes;
    
    // ВСЕГДА пересобираем карту при обновлении (даже если длина не изменилась)
    // Это важно, так как объекты stroke могут быть новыми (при точечном обновлении)
    // и нужно убедиться, что idToIndex актуален
    this.buildIdIndexMap();
    
    // Обновляем индексы в collapsed данных (теперь O(1))
    this.collapsed.forEach(c => {
      const startIndex = this.idToIndex.get(c.nodeId);
      const endIndex = this.idToIndex.get(c.closeId);
      if (startIndex === undefined) {
        c.start = -1;
        c.end = -1;
      } else {
        c.start = startIndex;
        c.end = endIndex ?? startIndex;
        c.originalStartIndex = startIndex;
      }
    });
    
    // Фильтруем недействительные collapsed записи
    this.collapsed = this.collapsed.filter(c => c.start !== -1);
    
    // Очищаем кэш lineNumbers для пересчета в emitVisible
    this.lineNumbersMap.clear();
    
    this.emitVisible();
  }
  
  /** Создание отображаемого списка */
  private emitVisible(): void {
    const visible: StrokeWithLine[] = [];

    for (let i = 0; i < this.strokes.length; i++) {
      const stroke = this.strokes[i];
      const currentIndex = this.idToIndex.get(stroke.id) ?? -1;
      
      // Проверяем, находится ли строка в collapsed блоке
      const isInCollapsed = this.collapsed.some(c => {
        const startIndex = this.idToIndex.get(c.nodeId) ?? -1;
        const endIndex = this.idToIndex.get(c.closeId) ?? -1;
        
        // Если строка находится между OPEN и CLOSE (исключая сам OPEN)
        return currentIndex > startIndex && currentIndex <= endIndex;
      });

      if (isInCollapsed) continue;

      // Определяем lineNumber
      let lineNumber: number;
      
      // Проверяем, является ли элемент collapsed (SELF с превью)
      const collapsed = this.collapsed.find(c => c.nodeId === stroke.id);
      if (collapsed) {
        // Для collapsed элемента используем originalStartIndex
        lineNumber = collapsed.originalStartIndex + 1;
      } else {
        // Для обычных элементов ВСЕГДА пересчитываем с учетом всех collapsed блоков
        // Это гарантирует правильность после любых collapse/expand операций
        
        // Подсчитываем скрытые элементы ДО текущего
        // rangeSize = количество элементов, которые были заменены на SELF (TEXT + CLOSE)
        // При расчете lineNumber нужно учесть, что каждый collapsed блок скрывает rangeSize элементов
        let hiddenBeforeCount = 0;
        for (const c of this.collapsed) {
          const cCurrentIndex = this.idToIndex.get(c.nodeId) ?? -1;
          if (cCurrentIndex < currentIndex) {
            // rangeSize - это количество элементов между OPEN и CLOSE (включая CLOSE)
            // которые были заменены на SELF, поэтому они визуально скрыты
            hiddenBeforeCount += c.rangeSize;
          }
        }
        
        // Находим последний collapsed блок перед текущим элементом
        // Если он есть, используем его lineNumber как базу для расчета
        let lastCollapsedLineNumber = 0;
        let lastCollapsedIndex = -1;
        
        let lastCollapsedNextLine = 0;
        for (const c of this.collapsed) {
          const cCurrentIndex = this.idToIndex.get(c.nodeId) ?? -1;
          if (cCurrentIndex < currentIndex) {
            const collapsedLineNumber = c.originalStartIndex + 1;
            const nextLineNumber = collapsedLineNumber + c.rangeSize + 1;
            if (lastCollapsedIndex === -1 || cCurrentIndex > lastCollapsedIndex) {
              lastCollapsedIndex = cCurrentIndex;
              lastCollapsedLineNumber = collapsedLineNumber;
              lastCollapsedNextLine = nextLineNumber;
            }
          }
        }
        
        if (lastCollapsedIndex >= 0) {
          const elementsBetween = currentIndex - lastCollapsedIndex - 1;
          lineNumber = lastCollapsedNextLine + elementsBetween;
        } else {
          // Если нет collapsed блоков до текущего, используем стандартную формулу
          lineNumber = currentIndex + hiddenBeforeCount + 1;
        }
      }

      visible.push({ ...stroke, lineNumber });
    }

    // ВАЖНО: Создаем новый массив для правильного отслеживания изменений
    // Angular отслеживает изменения по ссылке на массив
    this.visibleStrokes = [...visible];
    this.visibleSubject.next(this.visibleStrokes);
  }

  private isHidden(strokeId: number): boolean {
    const currentIndex = this.idToIndex.get(strokeId) ?? -1;
    if (currentIndex === -1) return false;
    
    for (const c of this.collapsed) {
      const start = this.idToIndex.get(c.nodeId) ?? -1;
      const end = this.idToIndex.get(c.closeId) ?? -1;
      if (currentIndex > start && currentIndex <= end) return true;
    }
    return false;
  }

  /**
   * Обновляет lineNumber для переданного списка видимых stroke (используется во время drag).
   */
  updateVisibleLineNumbers(visible: StrokeWithLine[]): void {
    this.lineNumbersMap.clear();
    visible.forEach((stroke, index) => {
      this.lineNumbersMap.set(stroke.id, index + 1);
    });
  }

  /** COLLAPSE обычный */
  collapse(openId: number): CollapseResult {
    const range = this.findRange(openId);
    if (!range) return { success: false, nodeId: openId, collapsedCount: 0 };

    const { start, end } = range;
    const hidden = this.strokes.slice(start + 1, end);
    const close = this.strokes[end];
    const open = this.strokes[start];

    const collapseRenderer = this.getCollapseRenderer();

    // Проверяем, можно ли объединить в простую строку
    // Условия для объединения:
    // 1. Только TEXT между OPEN и CLOSE (любое количество TEXT strokes - объединяем через <br>)
    // 2. Или пустой тег (OPEN + CLOSE без содержимого)
    const textStrokes = hidden.filter(s => s.type === StrokeType.TEXT);
    const otherStrokes = hidden.filter(s => s.type !== StrokeType.TEXT);
    
    // Разрешаем любое количество TEXT strokes, если нет других типов
    const canMergeToSelf = otherStrokes.length === 0;

    if (canMergeToSelf) {
      // Сохраняем текущий lineNumber для OPEN элемента перед заменой
      const currentLineNumber = this.lineNumbersMap.get(openId) ?? (start + 1);
      
      // КРИТИЧНО: Сохраняем элементы в кэш ДО создания SELF
      // Это нужно для последующего expand, особенно после expand из SELF → OPEN+TEXT+CLOSE
      // Важно сохранить все элементы, включая TEXT, чтобы при expand они восстановились
      const hiddenWithClose = [...hidden, close];
      this.cache.set(openId, hiddenWithClose);
      
      // КРИТИЧНО: Используем currentLineNumber для originalStartIndex, а не start
      // Это важно при collapse после expand, когда индексы могут отличаться от исходных
      const originalStartIndex = currentLineNumber - 1; // lineNumber = index + 1, поэтому index = lineNumber - 1
      
      // Сохраняем информацию в collapsed для последующего раскрытия (чтобы знать originalStartIndex)
      // rangeSize = количество элементов, которые заменяются на SELF (для подсчета скрытых строк в emitVisible)
      // При collapse OPEN+TEXT+CLOSE → SELF: было 3 элемента (OPEN+TEXT+CLOSE), стало 1 (SELF)
      // Визуально скрыто 2 строки (TEXT и CLOSE), SELF занимает 1 строку
      // rangeSize должен быть = скрытые элементы = TEXT + CLOSE = hidden.length + 1
      this.collapsed.push({
        nodeId: openId,
        closeId: close.id,
        start,
        end,
        originalStartIndex,
        rangeSize: hidden.length + 1, // TEXT + CLOSE = скрытые элементы при замене на SELF
        originalOpenText: open.text,
      });
      
      // КРИТИЧНО: Удаляем скрытые элементы из кэша lineNumber ДО splice
      // Используем уже собранный массив hidden, а не индексы после splice
      hidden.forEach(h => this.lineNumbersMap.delete(h.id));
      this.lineNumbersMap.delete(close.id);
      
      const context: CollapseRenderContext = {
        open,
        close,
        hidden,
        textStrokes,
        hiddenCount: hidden.length + 1,
        isTextOnly: true,
      };
      const selfText = collapseRenderer(context);

      if (selfText) {
        this.strokes.splice(start, end - start + 1, {
          ...open,
          type: StrokeType.SELF,
          text: selfText,
          flags: 0,
        });

        // Обновляем кэш: SELF элемент сохраняет lineNumber OPEN элемента
        this.lineNumbersMap.set(openId, currentLineNumber);

        // После изменения структуры обновляем индексы
        this.buildIdIndexMap();

        // Очищаем кэш lineNumbers для последующих элементов - они пересчитаются в emitVisible()
        // Это важно, чтобы учитывались новые collapsed блоки
        this.clearLineNumbersAfter(start + 1);

        this.emitVisible();
        return { success: true, nodeId: openId, collapsedCount: hidden.length };
      }
      
      // Если не удалось создать SELF, удаляем запись из collapsed и кэша
      this.collapsed = this.collapsed.filter(c => c.nodeId !== openId);
      this.cache.delete(openId);
    }

    // Сложный случай: много элементов → collapsed с превью
    const originalOpenText = open.text;
    
    // Сохраняем текущий lineNumber для OPEN элемента
    const currentLineNumber = this.lineNumbersMap.get(openId) ?? (start + 1);
    
    // КРИТИЧНО: Используем currentLineNumber для originalStartIndex, а не start
    // Это важно при collapse после expand, когда индексы могут отличаться от исходных
    const originalStartIndex = currentLineNumber - 1; // lineNumber = index + 1
    
    // Сохраняем в кэш: hidden элементы + CLOSE
    const hiddenWithClose = [...hidden, close];
    this.cache.set(openId, hiddenWithClose);
    
    this.collapsed.push({
      nodeId: openId,
      closeId: close.id,
      start,
      end,
      originalStartIndex,
      rangeSize: hidden.length + 1, // +1 для CLOSE элемента, который тоже удаляется
      originalOpenText,
    });

    // Обновляем OPEN для показа превью
    const previewContext: CollapseRenderContext = {
      open,
      close,
      hidden,
      textStrokes,
      hiddenCount: hidden.length + 1,
      isTextOnly: false,
    };
    const previewText = collapseRenderer(previewContext) ?? this.createCollapsedPreview(open, close, hidden);

    open.flags |= StrokeFlags.COLLAPSED;
    open.type = StrokeType.SELF;
    open.text = previewText;

    // Удаляем промежуточные элементы (TEXT, вложенные теги, CLOSE)
    // Оставляем только OPEN с превью
    this.strokes.splice(start + 1, end - start);

    // Обновляем кэш lineNumber: SELF элемент сохраняет lineNumber OPEN элемента
    this.lineNumbersMap.set(openId, currentLineNumber);
    
    // Удаляем скрытые элементы из кэша lineNumber (они больше не видимы)
    hidden.forEach(h => this.lineNumbersMap.delete(h.id));
    this.lineNumbersMap.delete(close.id);

    // Перестраиваем карту индексов после удаления
    this.buildIdIndexMap();
    
    // Очищаем кэш lineNumbers для последующих элементов - они пересчитаются в emitVisible()
    this.clearLineNumbersAfter(start + 1);
    
    this.emitVisible();
    return { success: true, nodeId: openId, collapsedCount: hidden.length };
  }

  /** EXPAND — раскрытие:
   * 1. Разворачивает collapsed блоки (из кэша)
   * 2. Разворачивает SELF-теги с текстом → OPEN + TEXT + CLOSE
   */
  expand(openId: number): CollapseResult {
    const collapsed = this.collapsed.find(c => c.nodeId === openId);
    const openIndex = this.strokes.findIndex(s => s.id === openId);
    if (openIndex === -1) return { success: false, nodeId: openId, collapsedCount: 0 };
    const open = this.strokes[openIndex];

    // === 1. COLLAPSED → OPEN (раскрытие из кэша)
    if (collapsed) {
      // Получаем скрытые элементы из кэша (включая CLOSE)
      const cachedElements = this.cache.get(openId) || [];
      
      // Получаем текущий lineNumber SELF элемента (он же будет lineNumber для OPEN)
      const selfLineNumber = this.lineNumbersMap.get(openId) ?? (collapsed.originalStartIndex + 1);
      
      // Заменяем SELF-тег на оригинальный OPEN-тег + восстанавливаем скрытые элементы
      const originalOpen = this.strokes[openIndex];
      originalOpen.flags &= ~StrokeFlags.COLLAPSED;
      originalOpen.type = StrokeType.OPEN;
      originalOpen.text = collapsed.originalOpenText || originalOpen.text;
      
      // Восстанавливаем closeId
      originalOpen.closeId = collapsed.closeId;
      
      // Заменяем SELF на OPEN + все скрытые элементы (включая CLOSE)
      this.strokes.splice(openIndex, 1, originalOpen, ...cachedElements);
      
      // Обновляем кэш lineNumber для восстановленных элементов
      this.lineNumbersMap.set(openId, selfLineNumber); // OPEN сохраняет lineNumber
      cachedElements.forEach((element, idx) => {
        this.lineNumbersMap.set(element.id, selfLineNumber + idx + 1); // TEXT/CLOSE получают следующие номера
      });
      
      // Перестраиваем карту индексов
      this.buildIdIndexMap();
      
      // Удаляем из кэша и collapsed
      this.cache.delete(openId);
      this.collapsed = this.collapsed.filter(c => c.nodeId !== openId);

      // Очищаем кэш для последующих элементов - они пересчитаются в emitVisible()
      this.clearLineNumbersAfter(openIndex + cachedElements.length + 1);
      
      this.emitVisible();
      return { success: true, nodeId: openId, collapsedCount: cachedElements.length };
    }

    // === 2. SELF → OPEN + [TEXT] + CLOSE (умное разъединение)
    if (open.type === StrokeType.SELF) {
      const parsed = this.parseSelfTag(open.text, open.depth);
      if (parsed) {
      // Получаем текущий lineNumber SELF элемента
      const selfLineNumber = this.lineNumbersMap.get(openId);
      
      // Если SELF был создан через collapse (canMergeToSelf), используем originalStartIndex
      const selfCollapsed = this.collapsed.find(c => c.nodeId === openId);
      
      // КРИТИЧНО: определяем baseLineNumber правильно
      // Если был selfCollapsed - значит это был canMergeToSelf случай, используем originalStartIndex
      // Иначе используем текущий lineNumber из кэша или вычисляем
      let baseLineNumber: number;
      if (selfCollapsed) {
        baseLineNumber = selfCollapsed.originalStartIndex + 1;
      } else if (selfLineNumber !== undefined) {
        baseLineNumber = selfLineNumber;
      } else {
        // Fallback: вычисляем на основе индекса
        let hiddenBefore = 0;
        for (const c of this.collapsed) {
          const cIdx = this.idToIndex.get(c.nodeId) ?? -1;
          if (cIdx < openIndex) {
            hiddenBefore += c.rangeSize;
          }
        }
        baseLineNumber = openIndex + hiddenBefore + 1;
      }
        
        // Генерируем новые ID для потомков
        const maxId = Math.max(...this.strokes.map(s => s.id), 0);
        
        const openStroke: Stroke = {
          ...open,
          type: StrokeType.OPEN,
          text: selfCollapsed?.originalOpenText || parsed.open,
        };

        const closeStroke: Stroke = {
          id: maxId + 1,
          type: StrokeType.CLOSE,
          text: parsed.close,
          flags: 0,
          depth: open.depth,
          closeId: open.id,
        };

        openStroke.closeId = closeStroke.id;

        // Если есть содержимое, добавляем TEXT stroke
        if (parsed.hasContent) {
          const textStroke: Stroke = {
            id: maxId + 2,
            type: StrokeType.TEXT,
            text: parsed.inner,
            flags: 0,
            depth: open.depth + 1,
          };

          // Заменяем SELF на OPEN + TEXT + CLOSE
          this.strokes.splice(openIndex, 1, openStroke, textStroke, closeStroke);
          
          // КРИТИЧНО: Сохраняем элементы в кэш для последующего collapse (даже для canMergeToSelf)
          // Это нужно, чтобы при повторном collapse можно было восстановить элементы
          const elementsToCache = [textStroke, closeStroke];
          this.cache.set(openId, elementsToCache);
          
          // Обновляем кэш lineNumber для новых элементов
          this.lineNumbersMap.set(openId, baseLineNumber); // OPEN
          this.lineNumbersMap.set(textStroke.id, baseLineNumber + 1); // TEXT
          this.lineNumbersMap.set(closeStroke.id, baseLineNumber + 2); // CLOSE
          
          // Удаляем из collapsed если был записан для canMergeToSelf
          if (selfCollapsed) {
            this.collapsed = this.collapsed.filter(c => c.nodeId !== openId);
          }
          
          this.buildIdIndexMap();
          // Очищаем кэш для последующих элементов - они пересчитаются в emitVisible()
          this.clearLineNumbersAfter(openIndex + 3);
          this.emitVisible();

          return { success: true, nodeId: openId, collapsedCount: 2 };
        } else {
          // Пустой тег: OPEN + CLOSE (без TEXT)
          this.strokes.splice(openIndex, 1, openStroke, closeStroke);
          
          // КРИТИЧНО: Сохраняем элементы в кэш для последующего collapse
          const elementsToCache = [closeStroke];
          this.cache.set(openId, elementsToCache);
          
          // Обновляем кэш lineNumber для новых элементов
          this.lineNumbersMap.set(openId, baseLineNumber); // OPEN
          this.lineNumbersMap.set(closeStroke.id, baseLineNumber + 1); // CLOSE
          
          // Удаляем из collapsed если был записан для canMergeToSelf
          if (selfCollapsed) {
            this.collapsed = this.collapsed.filter(c => c.nodeId !== openId);
          }
          
          this.buildIdIndexMap();
          // Очищаем кэш для последующих элементов - они пересчитаются в emitVisible()
          this.clearLineNumbersAfter(openIndex + 2);
          this.emitVisible();

          return { success: true, nodeId: openId, collapsedCount: 1 };
        }
      }
    }

    return { success: false, nodeId: openId, collapsedCount: 0 };
  }

  /** Парсит SELF-элемент с содержимым для разных языков */
  private parseSelfTag(selfText: string, depth: number): { hasContent: boolean; open: string; inner: string; close: string } | null {
    // HTML: <tag attrs>content</tag>
    const htmlMatch = selfText.match(/^(\s*)<([a-zA-Z0-9-]+)([^>]*)>(.*)<\/\2>$/s);
    if (htmlMatch) {
      const [, indent, tag, attrs, inner] = htmlMatch;
      const trimmedInner = inner.trim();
      
      if (!trimmedInner) {
        return {
          hasContent: false,
          open: `${indent}<${tag}${attrs}>`,
          inner: `${indent}  `,
          close: `${indent}</${tag}>`,
        };
      }

      return {
        hasContent: true,
        open: `${indent}<${tag}${attrs}>`,
        inner: `${indent}  ${trimmedInner}`,
        close: `${indent}</${tag}>`,
      };
    }

    // CSS: selector { content }
    const cssMatch = selfText.match(/^(\s*)([^{]+)\{\s*(.*?)\s*\}$/s);
    if (cssMatch) {
      const [, indent, selector, inner] = cssMatch;
      const trimmedSelector = selector.trim();
      const trimmedInner = inner.trim();
      
      if (!trimmedInner) {
        return {
          hasContent: false,
          open: `${indent}${trimmedSelector} {`,
          inner: `${indent}  `,
          close: `${indent}}`,
        };
      }

      return {
        hasContent: true,
        open: `${indent}${trimmedSelector} {`,
        inner: `${indent}  ${trimmedInner}`,
        close: `${indent}}`,
      };
    }

    // JavaScript: { content }
    const jsMatch = selfText.match(/^(\s*)\{\s*(.*?)\s*\}$/s);
    if (jsMatch) {
      const [, indent, inner] = jsMatch;
      const trimmedInner = inner.trim();
      
      if (!trimmedInner) {
        return {
          hasContent: false,
          open: `${indent}{`,
          inner: `${indent}  `,
          close: `${indent}}`,
        };
      }

      return {
        hasContent: true,
        open: `${indent}{`,
        inner: `${indent}  ${trimmedInner}`,
        close: `${indent}}`,
      };
    }

    return null;
  }

  private renderCollapseHtml(context: CollapseRenderContext): string | null {
    const { open, close, hidden, textStrokes, hiddenCount, isTextOnly } = context;

    if (isTextOnly) {
      const textParts = textStrokes.map(s => s.text.replace(/\s+$/, "").replace(/<br\s*\/?>$/i, ""));
      const content = textParts.join("<br>");
      const self = this.createHtmlSelf(open.text, content, hiddenCount);
      if (self) return self;
    }

    return this.createCollapsedPreview(open, close, hidden);
  }

  private renderCollapseCss(context: CollapseRenderContext): string | null {
    const { open, close, hidden, textStrokes, hiddenCount, isTextOnly } = context;

    if (isTextOnly) {
      // Даже для текстовых деклараций отображаем компактный SELF с комментариями,
      // чтобы предотвратить утечку стилей в одну строку.
      const self = this.createCssSelf(open.text, "", hiddenCount);
      if (self) return self;
    }

    return this.createCollapsedPreview(open, close, hidden);
  }

  private renderCollapseJs(context: CollapseRenderContext): string | null {
    const { open, close, hidden, textStrokes, hiddenCount, isTextOnly } = context;

    if (isTextOnly) {
      const content = textStrokes
        .map(s => s.text.trim())
        .filter(Boolean)
        .join(" ");
      const self = this.createJsSelf(open.text, content, hiddenCount);
      if (self) return self;
    }

    return this.createCollapsedPreview(open, close, hidden);
  }

  /** Создает HTML SELF-элемент */
  private createHtmlSelf(openText: string, content: string, hiddenLinesCount: number): string | null {
    const leadingWhitespaceMatch = openText.match(/^\s*/);
    const leadingWhitespace = leadingWhitespaceMatch ? leadingWhitespaceMatch[0] : "";
    const trimmedOpen = openText.trim();
    const match = trimmedOpen.match(/^<([a-zA-Z0-9-]+)([^>]*)>$/);
    if (!match) return null;

    const [, tagName, attrs] = match;
    if (content) {
      return `${leadingWhitespace}<${tagName}${attrs}>${content}</${tagName}>`;
    }

    const hiddenCount = hiddenLinesCount > 1 ? hiddenLinesCount : 0;
    if (hiddenCount > 0) {
      return `${leadingWhitespace}<${tagName}${attrs}><!-- ${hiddenCount} lines hidden --></${tagName}>`;
    }

    return `${leadingWhitespace}<${tagName}${attrs}></${tagName}>`;
  }

  /** Создает CSS SELF-элемент */
  private createCssSelf(openText: string, content: string, hiddenLinesCount: number): string | null {
    const leadingWhitespaceMatch = openText.match(/^\s*/);
    const leadingWhitespace = leadingWhitespaceMatch ? leadingWhitespaceMatch[0] : "";
    const trimmedOpen = openText.trim();
    const match = trimmedOpen.match(/^(.+?)\s*\{/);
    if (!match) return null;

    const [, selector] = match;
    const selectorOnly = selector.trim();

    if (content) {
      return `${leadingWhitespace}${selectorOnly} { ${content} }`;
    }

    const hiddenCount = hiddenLinesCount > 1 ? hiddenLinesCount : 0;
    if (hiddenCount > 0) {
      return `${leadingWhitespace}${selectorOnly} { /*${hiddenCount} lines hidden*/ }`;
    }

    return `${leadingWhitespace}${selectorOnly} {}`;
  }

  /** Создает JavaScript SELF-элемент */
  private createJsSelf(openText: string, content: string, hiddenLinesCount: number): string | null {
    const trimmedOpen = openText.trimEnd();
    if (!/\{\s*$/.test(trimmedOpen)) return null;

    if (content) {
      return openText.replace(/\{\s*$/, `{ ${content} }`);
    }

    const hiddenCount = hiddenLinesCount > 1 ? hiddenLinesCount : 0;
    const replacement = hiddenCount > 0 ? `{ /*${hiddenCount} lines hidden*/ }` : `{}`;
    return openText.replace(/\{\s*$/, replacement);
  }

  /** 
   * Очищает кэш lineNumbers для элементов после указанного индекса
   * Это заставляет emitVisible() пересчитать их с учетом текущих collapsed блоков
   */
  private clearLineNumbersAfter(startIndex: number): void {
    if (startIndex >= this.strokes.length) return;
    for (let i = startIndex; i < this.strokes.length; i++) {
      const stroke = this.strokes[i];
      this.lineNumbersMap.delete(stroke.id);
    }
  }


  /** Нахождение диапазона open→close */
  findRange(openId: number): SubtreeRange | null {
    const start = this.strokes.findIndex(s => s.id === openId);
    if (start === -1) return null;
    const open = this.strokes[start];
    if (!open.closeId) return null;

    const end = this.strokes.findIndex(s => s.id === open.closeId);
    if (end === -1) return null;

    return { start, end };
  }

  /** Создаёт превью для collapsed блока */
  private createCollapsedPreview(open: Stroke, close: Stroke, hidden: Stroke[]): string {
    // Берем только TEXT strokes, которые являются прямыми детьми (не вложенные)
    const directText = hidden
      .filter(s => s.type === StrokeType.TEXT && s.text.trim() && s.depth === open.depth + 1)
      .map(s => s.text.trim())
      .join(" ");

    const snippet = directText.length > 30 ? directText.slice(0, 30).trimEnd() + "..." : directText;
    const count = hidden.length + 1; // +1 для CLOSE
    const commentText = `${count} lines hidden`;

    const commentRenderers: Record<LangId, (open: Stroke, close: Stroke, snippet: string, comment: string) => string> = {
      [LangId.HTML]: (o, c, s, cm) => `${o.text.trim()} ${s} <!-- ${cm} --> ${c.text.trim()}`,
      [LangId.CSS]:  (o, c, s, cm) => {
        // Для CSS берем только селектор, БЕЗ snippet деклараций в превью
        const match = o.text.match(/^(\s*)(.+?)\s*\{/);
        const selector = match ? match[2].trim() : o.text.trim();
        const indent = match ? match[1] : '';
        // Комментарий после селектора: "/* ${cm} */"
        return `${indent}${selector} { /* ${cm} */ }`;
      },
      [LangId.JS]:   (o, c, s, cm) => `${o.text.trim()} ${s} // ${cm}`,
    };

    const render = commentRenderers[this.langId] || commentRenderers[LangId.HTML];
    return render(open, close, snippet, commentText);
  }

  /**
   * Возвращает текстовое превью для OPEN блока (используется, например, в drag preview).
   */
  getOpenBlockPreview(openId: number): string | null {
    const range = this.findRange(openId);
    if (!range) return null;

    const { start, end } = range;
    const open = this.strokes[start];
    const close = this.strokes[end];
    if (!open || !close) return null;

    const hidden = this.strokes.slice(start + 1, end);
    const textStrokes = hidden.filter(s => s.type === StrokeType.TEXT);
    const isTextOnly = hidden.length === textStrokes.length;

    const collapseRenderer = this.getCollapseRenderer();
    const context: CollapseRenderContext = {
      open,
      close,
      hidden,
      textStrokes,
      hiddenCount: hidden.length + 1,
      isTextOnly,
    };

    return collapseRenderer(context) ?? this.createCollapsedPreview(open, close, hidden);
  }
}