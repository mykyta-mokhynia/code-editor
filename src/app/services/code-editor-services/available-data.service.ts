import { Injectable } from '@angular/core';
import { BehaviorSubject, Observable } from 'rxjs';
import { AllLangAvailableData, HtmlAvailableData, CssAvailableData, JsAvailableData } from 'node/src/models/business/coding_languages';
import { Stroke, StrokeType } from 'src/app/types';

export interface AvailableBlockUsage {
  tagName: string;  // For HTML: tag name, For CSS: selector/property/atName/key, For JS: template id
  displayName: string; // Human-readable name for display
  type: 'html' | 'css' | 'js';
  currentCount: number;
  maxCount: number;
  allowedProperties: string[];
  isAvailable: boolean;
  category?: string;
  description?: string;
  template?: string;
  cssType?: 'selector' | 'declaration' | 'rule' | 'at-block' | 'keyframe';
}

@Injectable()
export class AvailableDataService {
  private availableData: AllLangAvailableData[] = [];
  private usageCount = new Map<string, number>();       // Текущее использование тегов
  private initialCounts = new Map<string, number>();   // Сколько тегов уже в исходном коде
  private availableKeys = new Set<string>();
  private rebuildTimeout: any = null;
  private pendingStrokes?: Stroke[];
  private shouldScanStructure = false;

  private usageSubject = new BehaviorSubject<Map<string, number>>(new Map());
  public usage$: Observable<Map<string, number>> = this.usageSubject.asObservable();

  private blocksSubject = new BehaviorSubject<AvailableBlockUsage[]>([]);
  public blocks$: Observable<AvailableBlockUsage[]> = this.blocksSubject.asObservable();

  /**
   * Текущий блок, который перетаскивается из палитры.
   * Позволяет редактору получить данные блока при drop, не полагаясь только на CDK.
   */
  public draggedBlock: AvailableBlockUsage | null = null;

  /**
   * Инициализирует available data из входных данных
   * 
   * Логика работы:
   * 1. Подсчитываем сколько тегов уже есть в исходном коде (initialCounts)
   * 2. Устанавливаем текущие счетчики (usageCount) на основе начальных
   * 3. При удалении тега - usageCount уменьшается, тег становится доступным
   * 4. maxCount остается неизменным (это лимит с бэка)
   */
  setAvailableData(data: AllLangAvailableData[], initial?: Stroke[]): void {
    this.availableData = Array.isArray(data) ? data : [];
    this.availableKeys = new Set(
      this.availableData
        .map(item => this.getItemKey(item))
        .filter((key): key is string => typeof key === 'string' && key.length > 0)
    );
    this.shouldScanStructure = this.availableData.some(item => {
      const type = this.getItemType(item);
      return type === 'html' || type === 'css';
    });
    this.scheduleRebuildUsage(initial, true);
  }

  recalculateUsage(strokes: Stroke[]): void {
    this.scheduleRebuildUsage(strokes);
  }

  private countInitialTags(strokes: Stroke[]): void {
    if (!this.shouldScanStructure || !Array.isArray(strokes) || !strokes.length) {
      return;
    }

    strokes.forEach(stroke => {
      if (!stroke?.text) {
        return;
      }

      if (stroke.type === StrokeType.OPEN || stroke.type === StrokeType.SELF) {
        const tagName = this.extractTagName(stroke.text);
        if (tagName) {
          this.incrementInitialCount(tagName.toLowerCase());
        }
        return;
      }

      if (stroke.type !== StrokeType.TEXT) {
        return;
      }

      this.scanHtmlTagsFromText(stroke.text).forEach(tag => this.incrementInitialCount(tag));
      this.scanCssSelectorsFromText(stroke.text).forEach(selector => this.incrementInitialCount(selector));
      this.scanCssPropertiesFromText(stroke.text).forEach(property => this.incrementInitialCount(property));
      this.scanCssAtRulesFromText(stroke.text).forEach(atRule => this.incrementInitialCount(`@${atRule}`));
    });
  }


  private incrementInitialCount(key: string): void {
    if (!key || !this.availableKeys.has(key)) {
      return;
    }
    const current = this.initialCounts.get(key) || 0;
    this.initialCounts.set(key, current + 1);
  }

  /**
   * Извлекает уникальный идентификатор из available data
   */
  private readonly jsTypes = new Set([
    'variable',
    'function',
    'arrow-function',
    'async-function',
    'if',
    'for',
    'for-each',
    'while',
    'operator',
    'literal',
    'import',
    'export'
  ]);

  private getItemKey(item: AllLangAvailableData): string | null {
    // Проверяем HTML data
    if ('tagName' in item && item.tagName) {
      return (item as HtmlAvailableData).tagName.toLowerCase();
    }

    const jsData = item as JsAvailableData;
    if (jsData.type && this.jsTypes.has(jsData.type)) {
      if ('id' in jsData && jsData.id) {
        return jsData.id;
      }
      return jsData.type;
    }

    // Проверяем CSS data - проверяем конкретные значения, а не наличие полей
    const cssData = item as CssAvailableData;
    if (cssData.selector) return cssData.selector;
    if (cssData.property) return cssData.property;
    if (cssData.atName) return `@${cssData.atName}`;
    if (cssData.key) return cssData.key;

    return null;
  }

  /**
   * Извлекает имя для отображения
   */
  private getItemDisplayName(item: AllLangAvailableData): string {
    // Проверяем HTML data
    if ('tagName' in item && item.tagName) {
      return (item as HtmlAvailableData).tagName;
    }

    const jsData = item as JsAvailableData;
    if (jsData.type && this.jsTypes.has(jsData.type)) {
      return jsData.label ?? jsData.type;
    }

    // Проверяем CSS data
    const cssData = item as CssAvailableData;
    if (cssData.selector) return cssData.selector;
    if (cssData.property) return cssData.property;
    if (cssData.atName) return `@${cssData.atName}`;
    if (cssData.key) return cssData.key;

    return 'unknown';
  }

  /**
   * Определяет тип данных (HTML или CSS)
   */
  private getItemType(item: AllLangAvailableData): 'html' | 'css' | 'js' {
    if ('tagName' in item && item.tagName) return 'html';
    const jsData = item as JsAvailableData;
    if (jsData.type && this.jsTypes.has(jsData.type)) {
      return 'js';
    }
    return 'css';
  }

  /**
   * Извлекает имя тега из текста stroke (HTML)
   * Согласно HTML правилам: парсер идёт по символам, встречает <, затем пытается понять тип
   * Пробелы/переносы строк разрешены внутри тега, но нельзя разрывать имя тега
   * Примеры: <p>, <p class="x">, <p\n  class="x"\n>, </p>
   */
  private extractTagName(text: string): string | null {
    if (!text) {
      return null;
    }
    const normalized = this.decodeHtmlEntities(text);

    // Нормализуем whitespace (переносы строк становятся пробелами для парсинга)
    // Это важно для разорванных тегов (<p на одной строке, > на другой)
    const normalizedText = normalized.replace(/[\r\n\t\f\v]/g, ' ');

    // Ищем начало тега: < или </, затем пробелы (опционально), затем имя тега
    // Имя тега начинается с буквы (ASCII letter) и может содержать буквы, цифры, дефисы
    // После имени тега могут быть пробелы, атрибуты, или сразу >
    const match = normalizedText.match(/<(\s*\/)?\s*([a-zA-Z][\w-]*)/);

    if (match && match[2]) {
      // Возвращаем имя тега в нижнем регистре (HTML не чувствителен к регистру)
      return match[2].toLowerCase();
    }

    return null;
  }

  /**
   * Извлекает название CSS свойства из строки декларации
   */
  private extractCssProperty(text: string): string | null {
    const match = text.match(/^\s*([a-zA-Z-]+)\s*:/);
    return match ? match[1] : null;
  }

  private decodeHtmlEntities(text: string): string {
    if (!text) {
      return '';
    }
    return text
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&amp;/gi, '&');
  }

  /**
   * Сканирует HTML теги из текста, правильно обрабатывая разорванные теги
   * Согласно HTML правилам: пробелы/переносы строк разрешены внутри тега
   * Примеры: <p>, <p class="x">, <p\n  class="x"\n>
   */
  private scanHtmlTagsFromText(text: string): string[] {
    const normalized = this.decodeHtmlEntities(text);

    // Нормализуем whitespace: переносы строк становятся пробелами
    // Это позволяет правильно обрабатывать разорванные теги
    const normalizedText = normalized.replace(/[\r\n\t\f\v]/g, ' ');

    const result: string[] = [];

    // Ищем открывающие теги (не закрывающие, не комментарии)
    // Паттерн: < затем НЕ / и НЕ !, затем опциональные пробелы, затем имя тега
    // Имя тега начинается с буквы (ASCII letter)
    const tagRegex = /<(?![\/!])\s*([a-zA-Z][\w-]*)/g;
    let match: RegExpExecArray | null;

    while ((match = tagRegex.exec(normalizedText)) !== null) {
      const tagName = match[1].toLowerCase();

      // Проверяем, что после имени тега есть закрывающий > (даже через пробелы/атрибуты)
      // Ищем позицию после имени тега и ищем > после неё
      const afterTagName = match.index + match[0].length;
      const remaining = normalizedText.substring(afterTagName);

      // Ищем закрывающий > (может быть через пробелы, атрибуты, или сразу)
      // Это соответствует правилу: тег заканчивается на >
      if (remaining.includes('>')) {
        result.push(tagName);
      }
    }

    return result;
  }

  private scanCssSelectorsFromText(text: string): string[] {
    if (!text || text.indexOf('{') === -1) {
      return [];
    }
    const selectors: string[] = [];
    const selectorRegex = /([^{}@]+?)\s*\{/g;
    let match: RegExpExecArray | null;
    while ((match = selectorRegex.exec(text)) !== null) {
      const selectorText = match[1].trim();
      if (!selectorText) {
        continue;
      }
      selectorText
        .split(',')
        .map(sel => sel.trim())
        .filter(Boolean)
        .forEach(sel => selectors.push(sel));
    }
    return selectors;
  }

  private scanCssPropertiesFromText(text: string): string[] {
    if (!text || text.indexOf(':') === -1) {
      return [];
    }
    const properties: string[] = [];
    const propRegex = /([a-zA-Z][a-zA-Z0-9-]*)\s*:/g;
    let match: RegExpExecArray | null;
    while ((match = propRegex.exec(text)) !== null) {
      properties.push(match[1].trim());
    }
    return properties;
  }

  private scanCssAtRulesFromText(text: string): string[] {
    if (!text || text.indexOf('@') === -1) {
      return [];
    }
    const rules: string[] = [];
    const atRuleRegex = /@(media|supports|keyframes|font-face)\b/gi;
    let match: RegExpExecArray | null;
    while ((match = atRuleRegex.exec(text)) !== null) {
      rules.push(match[1].toLowerCase());
    }
    return rules;
  }


  /**
   * Обрабатывает available data и создает оптимизированную структуру
   */
  private processAvailableData(): void {
    // Инициализируем счетчики на основе начальных тегов
    this.availableData.forEach(item => {
      const key = this.getItemKey(item);
      if (key) {
        // Используем начальный счетчик или 0
        const initialCount = this.initialCounts.get(key) || 0;
        this.usageCount.set(key, initialCount);
      }
    });

    this.usageSubject.next(new Map(this.usageCount));
    this.updateBlocksList();
  }

  private scheduleRebuildUsage(strokes?: Stroke[], immediate = false): void {
    if (immediate) {
      this.performRebuildUsage(strokes);
      return;
    }
    if (this.rebuildTimeout) {
      clearTimeout(this.rebuildTimeout);
    }
    this.pendingStrokes = strokes;
    this.rebuildTimeout = setTimeout(() => {
      this.rebuildTimeout = null;
      const buffered = this.pendingStrokes;
      this.pendingStrokes = undefined;
      this.performRebuildUsage(buffered);
    }, 150);
  }

  private performRebuildUsage(strokes?: Stroke[]): void {
    this.usageCount.clear();
    this.initialCounts.clear();

    if (Array.isArray(strokes) && strokes.length > 0) {
      this.countInitialTags(strokes);
    }

    this.processAvailableData();
  }

  /**
   * Возвращает список доступных блоков с информацией об использовании
   * Сортирует: доступные (green) сначала, использованные (red) в конце
   */
  getAvailableBlocks(): AvailableBlockUsage[] {
    return this.availableData
      .map(item => {
        const key = this.getItemKey(item);
        if (!key) return null;

        const displayName = this.getItemDisplayName(item);
        const type = this.getItemType(item);
        const currentCount = this.usageCount.get(key) ?? 0;

        let maxCount: number;
        let allowedProperties: string[] = [];
        let category: string | undefined;
        let description: string | undefined;
        let template: string | undefined;
        let cssType: any;

        if (type === 'html') {
          const htmlData = item as HtmlAvailableData;
          maxCount = htmlData.count;
          allowedProperties = htmlData.allowedProperties as string[];
        } else if (type === 'css') {
          const cssData = item as CssAvailableData;
          maxCount = cssData.count;
          allowedProperties = cssData.allowedValues || [];
          cssType = cssData.type;
        } else {
          const jsData = item as JsAvailableData;
          maxCount = jsData.count;
          category = jsData.category;
          description = jsData.description;
          template = jsData.template;
        }

        const block: AvailableBlockUsage = {
          tagName: key,
          displayName,
          type,
          currentCount,
          maxCount,
          allowedProperties,
          isAvailable: maxCount === 0 || currentCount < maxCount,
          category,
          description,
          template,
          cssType
        };
        return block;
      })
      .filter((item): item is AvailableBlockUsage => item !== null)
      .sort((a, b) => {
        // Сначала доступные (isAvailable = true)
        if (a.isAvailable && !b.isAvailable) return -1;
        if (!a.isAvailable && b.isAvailable) return 1;
        // Если оба одинакового статуса - сортируем по имени
        return a.tagName.localeCompare(b.tagName);
      });
  }

  /**
   * Проверяет, можно ли использовать тег
   */
  canUseTag(tagName: string): boolean {
    const item = this.availableData.find(i => this.getItemKey(i) === tagName);
    if (!item) return false;

    const type = this.getItemType(item);
    const currentCount = this.usageCount.get(tagName) ?? 0;

    let maxCount: number;
    if (type === 'html') {
      maxCount = (item as HtmlAvailableData).count;
    } else if (type === 'css') {
      maxCount = (item as CssAvailableData).count;
    } else {
      maxCount = (item as JsAvailableData).count;
    }

    return maxCount === 0 || currentCount < maxCount;
  }

  /**
   * Увеличивает счетчик использования тега
   */
  incrementUsage(tagName: string): void {
    const current = this.usageCount.get(tagName) ?? 0;
    this.usageCount.set(tagName, current + 1);
    this.usageSubject.next(new Map(this.usageCount));
    this.updateBlocksList();
  }

  /**
   * Уменьшает счетчик использования тега
   */
  decrementUsage(tagName: string): void {
    const current = this.usageCount.get(tagName) ?? 0;
    if (current > 0) {
      this.usageCount.set(tagName, current - 1);
      this.usageSubject.next(new Map(this.usageCount));
      this.updateBlocksList();
    }
  }

  /**
   * Возвращает информацию о конкретном теге
   */
  getTagInfo(tagName: string): AvailableBlockUsage | null {
    const item = this.availableData.find(i => this.getItemKey(i) === tagName);
    if (!item) return null;

    const displayName = this.getItemDisplayName(item);
    const type = this.getItemType(item);
    const currentCount = this.usageCount.get(tagName) ?? 0;

    let maxCount: number;
    let allowedProperties: string[] = [];
    let category: string | undefined;
    let description: string | undefined;
    let template: string | undefined;
    let cssType: any;

    if (type === 'html') {
      const htmlData = item as HtmlAvailableData;
      maxCount = htmlData.count;
      allowedProperties = htmlData.allowedProperties as string[];
    } else if (type === 'css') {
      const cssData = item as CssAvailableData;
      maxCount = cssData.count;
      allowedProperties = cssData.allowedValues || [];
      cssType = cssData.type;
    } else {
      const jsData = item as JsAvailableData;
      maxCount = jsData.count;
      category = jsData.category;
      description = jsData.description;
      template = jsData.template;
    }

    const block: AvailableBlockUsage = {
      tagName,
      displayName,
      type,
      currentCount,
      maxCount,
      allowedProperties,
      isAvailable: maxCount === 0 || currentCount < maxCount,
      category,
      description,
      template,
      cssType
    };
    return block;
  }

  /**
   * Обновляет список блоков для UI
   */
  private updateBlocksList(): void {
    const blocks = this.getAvailableBlocks();
    this.blocksSubject.next(blocks);
  }

  /**
   * Сброс счетчиков
   */
  resetUsage(): void {
    this.usageCount.forEach((_, tagName) => {
      this.usageCount.set(tagName, 0);
    });
    this.usageSubject.next(new Map(this.usageCount));
    this.updateBlocksList();
  }

  /**
   * Получить текущие счетчики
   */
  getUsageCounts(): Map<string, number> {
    return new Map(this.usageCount);
  }
}

