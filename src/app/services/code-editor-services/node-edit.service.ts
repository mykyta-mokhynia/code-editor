import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { Stroke, StrokeType } from '../../types/code-editor/stroke.types';
import { CollapseManagerService } from './collapsed-manager.service';
import { StrokeRendererService } from './stroke-renderer.service';

/**
 * NodeEditService
 * Легкий edit-слой без новой типизации моделей.
 * Работает по strokeId (OPEN/SELF/TEXT/CLOSE) и локальным снапшотам.
 * - snapshot: оригинальные тексты затронутых строк
 * - draft: изменяемые примитивы (tagName/attrs/text/selfClosing)
 * - commit: применяет минимальный дифф к strokes через StrokeRendererService
 * - cancel: сбрасывает draft, не трогая strokes
 */
@Injectable()
export class NodeEditService {
  // Оригинальные тексты строк по strokeId (для отката и диффа)
  private originalTextByStrokeId = new Map<number, string>();

  // Снимок блока редактирования
  private blockStrokeIdsByAnchor = new Map<number, number[]>();

  // Черновики по anchorStrokeId (обычно OPEN/SELF)
  private drafts = new Map<number, EditDraft>();

  // Карту anchorId -> strokeIds поддерживаем для быстрого доступа из других strokeId
  // Публичные события для текущей сессии
  readonly draft$ = new BehaviorSubject<EditDraft | null>(null);
  readonly errors$ = new BehaviorSubject<string[] | null>(null);

  private anchorByStrokeId = new Map<number, number>();

  private readonly voidHtmlElements = new Set([
    'area', 'base', 'br', 'col', 'embed', 'hr', 'img',
    'input', 'link', 'meta', 'param', 'source', 'track', 'wbr'
  ]);

  private pendingOpenRequests: number[] = [];

  constructor(
    private collapseManager: CollapseManagerService,
    private strokeRenderer: StrokeRendererService,
  ) {
    this.strokeRenderer.strokes$.subscribe(strokes => {
      if (!strokes || strokes.length === 0) {
        return;
      }
      if (this.pendingOpenRequests.length === 0) {
        return;
      }
      const pending = [...this.pendingOpenRequests];
      this.pendingOpenRequests.length = 0;
      for (const strokeId of pending) {
        this.open(strokeId, { fromPending: true });
      }
    });
  }

  /** Открыть сессию редактирования по id строки (предпочтительно OPEN/SELF) */
  open(strokeId: number, options?: { fromPending?: boolean; retry?: number }): void {
    const retry = options?.retry ?? 0;
    const strokes = this.strokeRenderer.currentStrokes;
    if (!strokes || strokes.length === 0) {
      if (options?.fromPending) {
        const nextRetry = retry + 1;
        if (nextRetry <= 5) {
          const delay = 20 * nextRetry;
          setTimeout(() => this.open(strokeId, { fromPending: true, retry: nextRetry }), delay);
        } else {
          console.error('❌ No strokes available in open()', { anchorId: strokeId, retryAttempts: nextRetry });
        }
        return;
      }

      if (!this.pendingOpenRequests.includes(strokeId)) {
        this.pendingOpenRequests.push(strokeId);
      }
      return;
    }

    // Собираем состояние блока
    const resolvedAnchorId = this.resolveAnchorId(strokeId, strokes);
    const { strokeIds, anchorId } = this.resolveBlockStrokeIds(resolvedAnchorId, strokes);
    this.blockStrokeIdsByAnchor.set(anchorId, strokeIds);
    for (const id of strokeIds) {
      this.anchorByStrokeId.set(id, anchorId);
    }

    // Очищаем предыдущий draft только из хранилища, но не устанавливаем draft$ в null
    // чтобы компонент не исчез между открытиями
    const currentDraft = this.draft$.value;
    if (currentDraft && currentDraft.anchorId !== anchorId) {
      this.drafts.delete(currentDraft.anchorId);
    }

    for (const id of strokeIds) {
      const s = strokes.find(x => x.id === id);
      if (s) this.originalTextByStrokeId.set(id, s.text);
    }

    // Инициализируем draft из текущего состояния (парсим из OPEN/SELF/TEXT)
    const draft = this.createDraftFromCurrent(anchorId, strokes);
    if (!draft) {
      console.error('❌ Failed to create draft', { anchorId, strokeIds });
      this.errors$.next(['Failed to create draft']);
      return;
    }

    this.drafts.set(anchorId, draft);
    // Устанавливаем draft сразу - это обновит компонент без исчезновения
    this.draft$.next(draft);
    this.errors$.next(null);
  }

  /** Текущий черновик */
  getDraft(anchorId: number): EditDraft | undefined {
    return this.drafts.get(anchorId);
  }

  /** Получить anchorId для произвольного strokeId */
  getAnchorIdForStroke(strokeId: number): number {
    const strokes = this.strokeRenderer.currentStrokes;
    if (!strokes || strokes.length === 0) {
      return strokeId;
    }
    return this.resolveAnchorId(strokeId, strokes);
  }

  /** Обновить поля черновика (примитивы) */
  updateDraft(anchorId: number, patch: Partial<EditDraft>): void {
    const curr = this.drafts.get(anchorId);
    if (!curr) return;
    const next: EditDraft = { ...curr, ...patch, dirty: true };
    this.drafts.set(anchorId, next);
    this.draft$.next(next);
  }

  /** Отменить изменения — просто забываем draft; strokes не трогаем */
  cancel(anchorId: number): void {
    this.drafts.delete(anchorId);
    const mappedIds = this.blockStrokeIdsByAnchor.get(anchorId);
    if (mappedIds) {
      for (const id of mappedIds) {
        this.anchorByStrokeId.delete(id);
      }
      this.blockStrokeIdsByAnchor.delete(anchorId);
    }
    this.draft$.next(null);
    this.errors$.next(null);
    // Оставляем оригинальные тексты в кеше до следующего open — безопасно
  }

  /** Применить изменения минимальным диффом */
  commit(anchorId: number): void {
    const draft = this.drafts.get(anchorId);
    if (!draft) {
      console.warn('⚠️ NodeEditService.commit() - draft not found', anchorId);
      return;
    }

    if (!draft.dirty) {
      this.cancel(anchorId);
      return;
    }

    // Валидации (минимальные, синхронные)
    const errors = this.validateDraft(draft);
    if (errors.length) {
      console.warn('⚠️ Validation errors', errors);
      this.errors$.next(errors);
      return;
    }

    const strokes = this.strokeRenderer.currentStrokes;
    const strokeIds = this.blockStrokeIdsByAnchor.get(anchorId) || [];
    if (strokeIds.length === 0) {
      console.warn('⚠️ No strokeIds for anchor', anchorId);
      return;
    }

    // Определяем структуру: SELF или OPEN(+TEXT)+CLOSE
    const anchorStroke = strokes.find(s => s.id === anchorId);
    if (!anchorStroke) {
      console.warn('⚠️ Anchor stroke not found', anchorId);
      return;
    }

    const isSelf = anchorStroke.type === StrokeType.SELF;
    // Проверяем есть ли children - если есть, то это OPEN блок, а не SELF
    const hasChildren = this.blockStrokeIdsByAnchor.get(anchorId)?.length > 1;
    const isActuallySelf = isSelf && !hasChildren;

    if (isActuallySelf) {
      // Был SELF. Проверяем, остался ли он SELF или стал блоком
      const isCss = draft.selector !== undefined;
      const textContent = draft.textContent || '';
      const hasLineBreaks = textContent.includes('<br>');
      const needsBlock = !isCss && (hasLineBreaks || !draft.isSelfClosing);

      if (needsBlock) {
        // Конвертируем SELF в OPEN + TEXT(s) + CLOSE
        this.convertToBlock(anchorId, draft, strokes);
      } else {
        const newText = this.buildSelfText(draft);
        const oldText = this.originalTextByStrokeId.get(anchorId);
        if (newText !== oldText) {
          this.strokeRenderer.updateStroke(anchorId, { text: newText });
        }
      }
    } else {
      // OPEN/TEXT/CLOSE остаётся блоком — точечно меняем только OPEN/TEXT/CLOSE
      // ВАЖНО: Children между OPEN и CLOSE сохраняются автоматически, так как мы обновляем только эти 3 элемента
      // Ожидаем порядок: [OPEN, ...children strokes..., TEXT?, ...more children..., CLOSE]
      const openId = anchorStroke.type === StrokeType.OPEN ? anchorId : this.findOpenId(strokes, anchorId);
      const ids = this.blockStrokeIdsByAnchor.get(anchorId) || [];

      // Проверяем что есть children перед обновлением
      const childrenIds = ids.filter(id => {
        const s = strokes.find(x => x.id === id);
        return s && s.type !== StrokeType.OPEN && s.type !== StrokeType.CLOSE && s.type !== StrokeType.TEXT;
      });

      // Обновляем только OPEN тег (children не трогаем)
      // depth не нужен - отступы применяются через CSS
      const openText = this.buildOpenText(draft);
      const originalOpenText = this.originalTextByStrokeId.get(openId);

      // Извлекаем только тег без отступов для сравнения (отступы могут отличаться)
      const originalTag = originalOpenText?.trim() || '';
      const newTag = openText.trim();

      const tagsEqual = originalTag === newTag;
      const fullTextEqual = originalOpenText === openText;

      // ВАЖНО: Обновляем если тег изменился (без учета отступов) ИЛИ если полный текст отличается
      // ВАЖНО: openId может быть 0, поэтому проверяем !== undefined и !== null
      if (openId !== undefined && openId !== null && (!tagsEqual || !fullTextEqual)) {
        this.strokeRenderer.updateStroke(openId, { text: openText });
      }

      // Определяем тип языка
      const isCss = draft.selector !== undefined;

      if (isCss) {
        // CSS mode - обновляем декларации
        const textIds = this.findAllTextIds(strokes, ids);
        const openStroke = strokes.find(s => s.id === openId);
        const openDepth = openStroke?.depth || 0;

        if (draft.declarations && draft.declarations.length > 0) {
          // Обновляем или создаем TEXT strokes для каждой декларации
          const textDepth = openDepth + 1;
          let lastTextId = openId;

          for (let i = 0; i < draft.declarations.length; i++) {
            const decl = draft.declarations[i];
            if (!decl.property) continue;

            const important = decl.important ? ' !important' : '';
            const declText = `${decl.property}: ${decl.value}${important};`;

            if (i < textIds.length) {
              // Обновляем существующий TEXT stroke
              const textId = textIds[i];
              const originalText = this.originalTextByStrokeId.get(textId) || '';
              // Сравниваем без учета лишних пробелов по бокам
              if (declText !== originalText.trim()) {
                this.strokeRenderer.updateStroke(textId, { text: declText });
              }
              lastTextId = textId;
            } else {
              // Создаем новый TEXT stroke
              const currentStrokes = this.strokeRenderer.currentStrokes;
              const newTextStroke: Stroke = {
                id: this.genTempId(currentStrokes),
                type: StrokeType.TEXT,
                text: declText,
                flags: 0,
                depth: textDepth,
              };
              this.strokeRenderer.insertStrokeAfter(lastTextId, newTextStroke);
              lastTextId = newTextStroke.id;
              // Обновляем strokes для следующих итераций
              const updatedStrokes = this.strokeRenderer.currentStrokes;
              strokes.length = 0;
              strokes.push(...updatedStrokes);
            }
          }

          // Удаляем лишние TEXT strokes, если деклараций стало меньше
          if (textIds.length > draft.declarations.length) {
            for (let i = draft.declarations.length; i < textIds.length; i++) {
              this.strokeRenderer.deleteStroke(textIds[i]);
            }
          }
        } else if (textIds.length > 0) {
          // Если деклараций нет, удаляем все TEXT strokes
          for (const textId of textIds) {
            this.strokeRenderer.deleteStroke(textId);
          }
        }

        // Обновляем strokes ссылку после изменений
        const finalStrokes = this.strokeRenderer.currentStrokes;
        strokes.length = 0;
        strokes.push(...finalStrokes);

        // Обновляем CLOSE тег (})
        const closeId = this.findCloseId(strokes, ids);
        if (closeId) {
          const closeText = this.buildCloseText(draft);
          const originalCloseText = this.originalTextByStrokeId.get(closeId);
          if (closeText !== originalCloseText) {
            this.strokeRenderer.updateStroke(closeId, { text: closeText });
          }
        }
      } else {
        // HTML mode - обновляем TEXT strokes с <br>
        // Обновляем TEXT strokes - разбиваем текст с <br> на несколько TEXT strokes
        // Каждая строка становится отдельным stroke, в конце каждой (кроме последней) добавляется <br>
        const textIds = this.findAllTextIds(strokes, ids);
        const openStroke = strokes.find(s => s.id === openId);
        const openDepth = openStroke?.depth || 0;

        if (typeof draft.textContent === 'string' && draft.textContent.trim()) {
          // Разбиваем текст с <br> на массив строк
          // НЕ используем trim() чтобы сохранить отступы в начале строк
          // Пустые строки тоже важны - они означают перенос строки
          const textLines = draft.textContent.split('<br>');

          // Получаем оригинальные TEXT strokes для сравнения
          // Сохраняем все strokes, включая пустые (не фильтруем)
          const originalTextParts = textIds.map(id => {
            const orig = this.originalTextByStrokeId.get(id);
            // Убираем только пробелы в конце, сохраняем <br> если он есть
            return orig ? orig.replace(/\s+$/, '') : '';
          });

          // Обновляем или создаем TEXT strokes для каждой строки
          const textDepth = openDepth + 1;
          let lastTextId = openId; // Начинаем с OPEN, чтобы вставлять после него

          for (let i = 0; i < textLines.length; i++) {
            // Убираем только пробелы в конце строки, сохраняем отступы в начале
            // Пустые строки тоже важны - они означают перенос строки
            const rawLine = textLines[i].replace(/\s+$/, '');
            // Экранируем текст, но сохраняем <br> как HTML тег
            const escapedLine = this.escapeTextNode(rawLine);
            // Добавляем <br> в конец каждой строки, кроме последней
            const lineText = i < textLines.length - 1 ? escapedLine + '<br>' : escapedLine;

            if (i < textIds.length) {
              // Обновляем существующий TEXT stroke
              const textId = textIds[i];
              // Получаем оригинальный текст для этого stroke (может содержать <br> в конце)
              const originalText = originalTextParts[i] || '';

              if (lineText !== originalText) {
                this.strokeRenderer.updateStroke(textId, { text: lineText });
              }
              lastTextId = textId;
            } else {
              // Создаем новый TEXT stroke после последнего текстового или после OPEN
              // Используем currentStrokes для генерации ID (strokes может быть устаревшим)
              const currentStrokes = this.strokeRenderer.currentStrokes;
              const newTextStroke: Stroke = {
                id: this.genTempId(currentStrokes),
                type: StrokeType.TEXT,
                text: lineText, // Даже пустая строка - это валидный TEXT stroke
                flags: 0,
                depth: textDepth,
              };
              this.strokeRenderer.insertStrokeAfter(lastTextId, newTextStroke);
              lastTextId = newTextStroke.id;
              // Обновляем strokes для следующих итераций
              const updatedStrokes = this.strokeRenderer.currentStrokes;
              strokes.length = 0;
              strokes.push(...updatedStrokes);
            }
          }

          // Удаляем лишние TEXT strokes, если строк стало меньше
          if (textIds.length > textLines.length) {
            for (let i = textLines.length; i < textIds.length; i++) {
              this.strokeRenderer.deleteStroke(textIds[i]);
            }
          }
        } else if (textIds.length > 0) {
          // Если текст пустой, удаляем все TEXT strokes
          for (const textId of textIds) {
            this.strokeRenderer.deleteStroke(textId);
          }
        }

        // КРИТИЧНО: После всех изменений TEXT strokes обновляем strokes ссылку
        // updateStrokes уже вызывается автоматически в insertStrokeAfter/updateStroke/deleteStroke,
        // поэтому мы просто обновляем локальную ссылку strokes для последующих операций
        const finalStrokes = this.strokeRenderer.currentStrokes;
        strokes.length = 0;
        strokes.push(...finalStrokes);

        // Обновляем CLOSE тег (children не трогаем)
        const closeId = this.findCloseId(strokes, ids);
        if (closeId) {
          const closeText = this.buildCloseText(draft);
          const originalCloseText = this.originalTextByStrokeId.get(closeId);
          if (closeText !== originalCloseText) {
            this.strokeRenderer.updateStroke(closeId, { text: closeText });
          }
        }

        // Проверяем что children сохранились после обновления
        const strokesAfter = this.strokeRenderer.currentStrokes;
        const { strokeIds: idsAfter } = this.resolveBlockStrokeIds(anchorId, strokesAfter);
        const childrenAfter = idsAfter.filter(id => {
          const s = strokesAfter.find(x => x.id === id);
          return s && s.type !== StrokeType.OPEN && s.type !== StrokeType.CLOSE && s.type !== StrokeType.TEXT;
        });
      }
    }

    // Завершение сессии
    this.drafts.delete(anchorId);
    const mappedIds = this.blockStrokeIdsByAnchor.get(anchorId);
    if (mappedIds) {
      for (const id of mappedIds) {
        this.anchorByStrokeId.delete(id);
      }
      this.blockStrokeIdsByAnchor.delete(anchorId);
    }
    this.draft$.next(null);
    this.errors$.next(null);
  }

  /** Возвращает IDs строк блока, open/close и признак collapsed для UI */
  getBlockState(anchorId: number): BlockState | null {
    const strokes = this.strokeRenderer.currentStrokes;
    const { strokeIds } = this.resolveBlockStrokeIds(anchorId, strokes);
    if (strokeIds.length === 0) return null;
    const openId = this.findOpenId(strokes, anchorId) ?? (strokes.find(s => s.id === anchorId && s.type === StrokeType.OPEN)?.id);
    const closeId = this.findCloseId(strokes, strokeIds);
    const isCollapsed = this.isAnchorCollapsed(openId ?? anchorId);
    return { strokeIds, openId: openId ?? undefined, closeId: closeId ?? undefined, isCollapsed };
  }

  // ===== Helpers =====

  private validateDraft(d: EditDraft): string[] {
    const errors: string[] = [];

    if (d.selector !== undefined) {
      // CSS mode validation
      if (!d.selector || d.selector.trim() === '') {
        errors.push('Selector cannot be empty');
      }
      if (d.declarations) {
        for (const decl of d.declarations) {
          if (!decl.property || decl.property.trim() === '') {
            errors.push('Declaration property cannot be empty');
          }
          if (!decl.value || decl.value.trim() === '') {
            errors.push('Declaration value cannot be empty');
          }
        }
      }
    } else {
      // HTML mode validation
      if (!d.tagName || !/^[a-zA-Z][a-zA-Z0-9-]*$/.test(d.tagName)) {
        errors.push('Invalid tag name');
      }
      // Базовая проверка атрибутов
      if (d.attributes) {
        for (const k of Object.keys(d.attributes)) {
          if (!/^[a-zA-Z_:][-a-zA-Z0-9_:.]*$/.test(k)) errors.push(`Invalid attribute: ${k}`);
        }
      }
    }

    return errors;
  }

  private resolveAnchorId(strokeId: number, strokes: Stroke[]): number {
    const cached = this.anchorByStrokeId.get(strokeId);
    if (cached !== undefined) {
      return cached;
    }

    const strokeIndex = strokes.findIndex(s => s.id === strokeId);
    if (strokeIndex === -1) return strokeId;
    const stroke = strokes[strokeIndex];

    if (stroke.type === StrokeType.OPEN || stroke.type === StrokeType.SELF) {
      return stroke.id;
    }

    // Ищем ближайший OPEN c depth <= текущему depth
    const targetDepth = stroke.depth;
    for (let i = strokeIndex; i >= 0; i--) {
      const candidate = strokes[i];
      if (candidate.type === StrokeType.OPEN && candidate.depth <= targetDepth) {
        return candidate.id;
      }
      if (candidate.type === StrokeType.SELF) {
        // В HTML любой SELF является якорем
        // В CSS SELF является якорем только если это блок/правило (не голая декларация)
        const isBlock = candidate.text.includes('{');
        const isDecl = candidate.text.includes(':') && candidate.text.includes(';');

        if (candidate.depth <= targetDepth) {
          if (!isDecl || isBlock) {
            return candidate.id;
          }
        }
      }
    }

    return strokeId;
  }

  private resolveBlockStrokeIds(anchorId: number, strokes?: Stroke[]): { anchorId: number; strokeIds: number[] } {
    const allStrokes = strokes ?? this.strokeRenderer.currentStrokes;
    const strokeList = allStrokes || [];

    const anchor = strokeList.find(s => s.id === anchorId);
    if (!anchor) return { anchorId, strokeIds: [] };

    if (anchor.type === StrokeType.TEXT) {
      const resolved = this.resolveAnchorId(anchorId, strokeList);
      if (resolved !== anchorId) {
        return this.resolveBlockStrokeIds(resolved, strokeList);
      }
      return { anchorId, strokeIds: [anchorId] };
    }

    if (anchor.type === StrokeType.SELF && (anchor as any).closeId) {
      const endIdx = strokeList.findIndex(s => s.id === (anchor as any).closeId);
      const startIdx = strokeList.findIndex(s => s.id === anchorId);
      if (startIdx >= 0 && endIdx >= startIdx) {
        return { anchorId, strokeIds: strokeList.slice(startIdx, endIdx + 1).map(s => s.id) };
      }
    }

    if (anchor.type === StrokeType.SELF) {
      return { anchorId, strokeIds: [anchorId] };
    }

    if (anchor.type === StrokeType.OPEN) {
      const range = this.collapseManager.findRange(anchorId);
      if (range) {
        const ids = strokeList.slice(range.start, range.end + 1).map(s => s.id);
        return { anchorId, strokeIds: ids };
      }
      // Fallback по closeId
      const endIdx = strokeList.findIndex(s => s.id === (anchor as any).closeId);
      const startIdx = strokeList.findIndex(s => s.id === anchorId);
      if (startIdx >= 0 && endIdx >= startIdx) {
        return { anchorId, strokeIds: strokeList.slice(startIdx, endIdx + 1).map(s => s.id) };
      }
    }
    return { anchorId, strokeIds: [anchorId] };
  }

  private createDraftFromCurrent(anchorId: number, strokes: Stroke[]): EditDraft {
    const anchor = strokes.find(s => s.id === anchorId);
    if (!anchor) {
      console.error('❌ Anchor stroke not found in createDraftFromCurrent', { anchorId, strokesLength: strokes.length });
      // Fallback на пустой draft
      return {
        anchorId,
        tagName: 'div',
        attributes: {},
        textContent: '',
        isSelfClosing: false,
        dirty: false,
      };
    }

    // Получаем все stroke IDs блока (включая children)
    const { strokeIds } = this.resolveBlockStrokeIds(anchorId, strokes);
    const hasChildren = strokeIds.length > 1;

    // Определяем OPEN stroke для детекции языка
    const resolvedOpenId = anchor.type === StrokeType.OPEN
      ? anchorId
      : this.findOpenId(strokes, anchorId);
    const detectionText = resolvedOpenId != null
      ? (strokes.find(s => s.id === resolvedOpenId)?.text ?? anchor.text)
      : anchor.text;
    // Определяем тип языка по OPEN stroke (или anchor как fallback)
    const isCss = this.isCssRule(detectionText);

    // Если это SELF без children - это действительно SELF тег
    if (anchor.type === StrokeType.SELF && !hasChildren) {
      if (isCss) {
        // CSS mode
        const { selector, declarations } = this.parseCssRule(anchor.text);
        return {
          anchorId,
          selector: selector || '',
          declarations: declarations || [],
          dirty: false,
        };
      } else {
        // HTML mode
        const { tagName, attrs } = this.parseTag(anchor.text);
        const trimmed = anchor.text.trim();
        const syntaxSelfClosing = /\/>$/.test(trimmed);
        const voidElement = this.isVoidHtmlTag(tagName);
        return {
          anchorId,
          tagName: tagName || 'div',
          attributes: attrs,
          textContent: '',
          isSelfClosing: syntaxSelfClosing || voidElement,
          dirty: false,
        };
      }
    }

    // OPEN/TEXT/CLOSE (или SELF с children - collapsed блок)
    // ВАЖНО: Если SELF имеет children (closeId), это collapsed OPEN блок, обрабатываем как OPEN
    const ids = strokeIds; // Используем полный список включая children
    const openId = (resolvedOpenId ?? anchorId);
    const openStroke = strokes.find(s => s.id === openId);
    if (!openStroke) {
      console.error('❌ Open stroke not found in createDraftFromCurrent', { openId, anchorId, strokeIds });
      if (isCss) {
        return {
          anchorId,
          selector: '',
          declarations: [],
          dirty: false,
        };
      }
      return {
        anchorId,
        tagName: 'div',
        attributes: {},
        textContent: '',
        isSelfClosing: false,
        dirty: false,
      };
    }

    if (isCss) {
      // CSS mode - парсим селектор из OPEN stroke
      const selectorMatch = openStroke.text.trim().match(/^([^{]+)\{/);
      const selector = selectorMatch ? selectorMatch[1].trim() : '';

      // Собираем декларации из TEXT strokes
      const textIds = this.findAllTextIds(strokes, ids);
      const declarations: Array<{ property: string; value: string; important?: boolean }> = [];

      // Проверяем, есть ли инлайновые декларации в самом OPEN теге
      const openTagText = openStroke.text.trim();
      const openBraceIdx = openTagText.indexOf('{');
      if (openBraceIdx !== -1) {
        const inlineText = openTagText.substring(openBraceIdx + 1).replace(/\}$/, '').trim();
        if (inlineText) {
          declarations.push(...this.parseDeclarations(inlineText));
        }
      }

      // Проверяем, есть ли инлайновые декларации в CLOSE теге (редкий случай)
      const closeId = this.findCloseId(strokes, ids);
      if (closeId) {
        const closeStroke = strokes.find(s => s.id === closeId);
        if (closeStroke) {
          const closeTagText = closeStroke.text.trim();
          const closeBraceIdx = closeTagText.lastIndexOf('}');
          if (closeBraceIdx !== -1) {
            const beforeBrace = closeTagText.substring(0, closeBraceIdx).trim();
            if (beforeBrace) {
              declarations.push(...this.parseDeclarations(beforeBrace));
            }
          }
        }
      }

      for (const textId of textIds) {
        const textStroke = strokes.find(s => s.id === textId);
        if (!textStroke) continue;

        // Парсим декларацию из текста stroke (формат: property: value !important;)
        const declText = textStroke.text.trim();
        // Поддержка как !important, так и сокращенного !
        // Значение может быть пустым
        const declMatch = declText.match(/^([^:]+):\s*(.*?)(\s*!(?:important)?\s*)?;?$/i);
        if (declMatch) {
          const property = declMatch[1].trim();
          const value = declMatch[2].trim();
          const important = !!declMatch[3];
          declarations.push({ property, value, important });
        }
      }

      return {
        anchorId,
        selector,
        declarations,
        dirty: false,
      };
    }

    // HTML mode
    const { tagName, attrs } = this.parseTag(openStroke.text);
    // Собираем все TEXT strokes между OPEN и CLOSE
    const textIds = this.findAllTextIds(strokes, ids);
    // Объединяем все TEXT strokes, учитывая что <br> уже есть в конце каждой строки
    let textContent = '';
    if (textIds.length > 0) {
      const textParts = textIds.map(id => {
        const textStroke = strokes.find(s => s.id === id);
        if (!textStroke) return '';
        // Убираем только пробелы в конце, сохраняем отступы в начале
        // Также убираем <br> из конца строки, если он есть (он будет добавлен при join)
        let rawText = textStroke.text.replace(/\s+$/, '');
        // Убираем <br> из конца, если он есть
        rawText = rawText.replace(/<br\s*\/?>$/i, '');
        return this.unescapeTextNode(rawText);
      });
      // Объединяем через <br> для сохранения многострочности
      textContent = textParts.join('<br>');
    }

    return {
      anchorId,
      tagName: tagName || 'div',
      attributes: attrs,
      textContent,
      isSelfClosing: false, // Всегда false, так как это OPEN блок (даже если collapsed в SELF)
      dirty: false,
    };
  }

  private findOpenId(strokes: Stroke[], anchorId: number): number | undefined {
    const a = strokes.find(s => s.id === anchorId);
    if (!a) return undefined;
    if (a.type === StrokeType.OPEN) return a.id;
    if (a.type === StrokeType.SELF && (a as any).closeId) return a.id;
    // Если anchor не OPEN, ищем ближайший OPEN у которого диапазон содержит anchor
    for (const s of strokes) {
      if ((s.type === StrokeType.OPEN || (s.type === StrokeType.SELF && (s as any).closeId)) && (s as any).closeId) {
        const start = strokes.findIndex(x => x.id === s.id);
        const end = strokes.findIndex(x => x.id === (s as any).closeId);
        const idx = strokes.findIndex(x => x.id === anchorId);
        if (start >= 0 && end >= start && idx >= start && idx <= end) return s.id;
      }
    }
    return undefined;
  }

  private findCloseId(strokes: Stroke[], ids: number[]): number | undefined {
    for (const id of ids) {
      const s = strokes.find(x => x.id === id);
      if (s && s.type === StrokeType.CLOSE) return s.id;
    }
    return undefined;
  }

  private findFirstTextId(strokes: Stroke[], ids: number[]): number | undefined {
    for (const id of ids) {
      const s = strokes.find(x => x.id === id);
      if (s && s.type === StrokeType.TEXT) return s.id;
    }
    return undefined;
  }

  private findAllTextIds(strokes: Stroke[], ids: number[]): number[] {
    const textIds: number[] = [];
    for (const id of ids) {
      const s = strokes.find(x => x.id === id);
      if (s && s.type === StrokeType.TEXT) textIds.push(s.id);
    }
    return textIds;
  }

  private isAnchorCollapsed(openId: number): boolean {
    // Менеджер не предоставляет публичного isCollapsed; определяем по strokes
    // Блок считается свернутым, если OPEN был заменён на SELF, но сохранился closeId
    const strokes = this.strokeRenderer.currentStrokes;
    const open = strokes.find(s => s.id === openId);
    if (!open) return false;
    return open.type === StrokeType.SELF && !!(open as any).closeId;
  }

  // ========== HTML helpers ==========

  private buildSelfText(d: EditDraft): string {
    if (d.selector) {
      // CSS mode
      return this.buildCssSelfText(d);
    }
    // HTML mode
    const attrs = this.stringifyAttrs(d.attributes);
    const tagName = d.tagName || 'div';
    const shouldSelfClose = d.isSelfClosing !== undefined
      ? d.isSelfClosing
      : this.isVoidHtmlTag(tagName);

    if (shouldSelfClose) {
      return `<${tagName}${attrs ? ' ' + attrs : ''} />`;
    }

    const content = d.textContent || '';
    return `<${tagName}${attrs ? ' ' + attrs : ''}>${content}</${tagName}>`;
  }

  private buildOpenText(d: EditDraft): string {
    if (d.selector) {
      // CSS mode
      return this.buildCssOpenText(d);
    }
    // HTML mode
    const attrs = this.stringifyAttrs(d.attributes);
    // Отступы применяются через CSS на основе depth
    return `<${d.tagName}${attrs ? ' ' + attrs : ''}>`;
  }

  private buildCloseText(d: EditDraft): string {
    if (d.selector !== undefined) {
      // CSS mode
      return '}';
    }
    // HTML mode
    // Отступы применяются через CSS на основе depth
    return `</${d.tagName}>`;
  }

  // ========== CSS helpers ==========

  private buildCssSelfText(d: EditDraft): string {
    const selector = d.selector || '';
    const decls = this.stringifyDeclarations(d.declarations || []);
    if (!selector) {
      return decls;
    }
    if (!decls) {
      return `${selector} {}`;
    }
    return `${selector} { ${decls} }`;
  }

  private buildCssOpenText(d: EditDraft): string {
    const selector = d.selector || '';
    return `${selector} {`;
  }

  /** Конвертировать SELF stroke в OPEN/TEXT/CLOSE блок */
  private convertToBlock(selfId: number, draft: EditDraft, strokes: Stroke[]): void {
    const selfStroke = strokes.find(s => s.id === selfId);
    if (!selfStroke) return;

    const textContent = draft.textContent || '';
    const textLines = textContent.split('<br>');
    const childCount = textLines.length;

    // Генерируем уникальные ID для новых строчек
    const currentStrokes = this.strokeRenderer.currentStrokes;
    let nextId = Math.max(...currentStrokes.map(s => s.id), 0) + 1;

    const textIds: number[] = [];
    for (let i = 0; i < childCount; i++) {
      textIds.push(nextId++);
    }
    const closeId = nextId++;

    // 1. Меняем SELF на OPEN и связываем его с будущим CLOSE
    const openText = this.buildOpenText(draft);
    this.strokeRenderer.updateStroke(selfId, {
      type: StrokeType.OPEN,
      text: openText,
      closeId: closeId,
      childCount: childCount
    });

    // 2. Вставляем TEXT strokes
    const textDepth = selfStroke.depth + 1;
    let lastId = selfId;

    for (let i = 0; i < textLines.length; i++) {
      const rawLine = textLines[i].replace(/\s+$/, '');
      const escapedLine = this.escapeTextNode(rawLine);
      const lineText = i < textLines.length - 1 ? escapedLine + '<br>' : escapedLine;

      const newTextStroke: Stroke = {
        id: textIds[i],
        type: StrokeType.TEXT,
        text: lineText,
        flags: 0,
        depth: textDepth
      };
      this.strokeRenderer.insertStrokeAfter(lastId, newTextStroke);
      lastId = newTextStroke.id;
    }

    // 3. Добавляем CLOSE stroke с заранее заготовленным ID
    const closeText = this.buildCloseText(draft);
    const closeStroke: Stroke = {
      id: closeId,
      type: StrokeType.CLOSE,
      text: closeText,
      flags: 0,
      depth: selfStroke.depth
    };
    this.strokeRenderer.insertStrokeAfter(lastId, closeStroke);
  }

  private stringifyDeclarations(decls: Array<{ property: string; value: string; important?: boolean }>): string {
    if (!decls || decls.length === 0) return '';
    return decls
      .filter(d => d.property && d.value)
      .map(d => {
        const important = d.important ? ' !important' : '';
        return `${d.property}: ${d.value}${important};`;
      })
      .join(' ');
  }

  private stringifyAttrs(attrs?: Record<string, string | boolean>): string {
    if (!attrs) return '';
    return Object.entries(attrs)
      .map(([k, v]) => {
        if (typeof v === 'boolean') return v ? k : '';
        return `${k}="${this.escapeAttr(String(v))}"`;
      })
      .filter(s => s)
      .join(' ');
  }

  private parseTag(text: string): { tagName: string; attrs: Record<string, string | boolean> } {
    const trimmed = text.trim();
    const tagMatch = trimmed.match(/^<([a-zA-Z0-9-]+)/);
    if (!tagMatch) return { tagName: 'div', attrs: {} };

    const tagName = tagMatch[1];

    // Находим конец открывающего тега, чтобы не парсить контент или закрывающий тег как атрибуты
    let openTagEnd = trimmed.indexOf('>');
    if (openTagEnd === -1) openTagEnd = trimmed.length;

    // Извлекаем часть с атрибутами только из открывающего тега
    const attributeString = trimmed.substring(tagMatch[0].length, openTagEnd).replace(/\/$/, '');

    const attrs: Record<string, string | boolean> = {};
    const attrRegex = /([a-zA-Z0-9-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

    let match;
    while ((match = attrRegex.exec(attributeString)) !== null) {
      const key = match[1];
      const val = match[2] ?? match[3] ?? match[4];
      attrs[key] = val !== undefined ? val : true;
    }

    return { tagName, attrs };
  }

  private parseCssRule(text: string): { selector: string; declarations: Array<{ property: string; value: string; important?: boolean }> } {
    const trimmed = text.trim();
    const match = trimmed.match(/^([^{]+)\{(.*)\}/s);
    if (!match) {
      // Пытаемся распарсить как одиночную декларацию
      const decls = this.parseDeclarations(trimmed);
      if (decls.length > 0) {
        return {
          selector: '',
          declarations: decls
        };
      }
      return { selector: '', declarations: [] };
    }

    const selector = match[1].trim();
    const declsBody = match[2].trim();
    return { selector, declarations: this.parseDeclarations(declsBody) };
  }

  private parseDeclarations(body: string): Array<{ property: string; value: string; important?: boolean }> {
    const declarations: Array<{ property: string; value: string; important?: boolean }> = [];
    if (!body) return declarations;

    // Разбиваем по ;, но игнорируем внутри скобок или кавычек (упрощенно)
    const decls = body.split(';');
    for (const d of decls) {
      if (!d.trim()) continue;
      const parts = d.split(':');
      if (parts.length >= 2) {
        const property = parts[0].trim();
        let valuePart = parts.slice(1).join(':').trim();
        // Поддержка ! и !important
        const importantMatch = valuePart.match(/\s*!(?:important)?\s*$/i);
        const important = !!importantMatch;
        const value = importantMatch ? valuePart.substring(0, importantMatch.index).trim() : valuePart.trim();

        if (property) {
          declarations.push({ property, value, important });
        }
      }
    }
    return declarations;
  }

  private isCssRule(text: string): boolean {
    const trimmed = text.trim();
    if (trimmed.startsWith('<')) return false;
    // Проверка на правило ({}) или на одиночную декларацию (property: value;)
    // Если есть { - это скорее всего CSS блок
    if (trimmed.includes('{')) return true;
    // Если есть селектор и начало блока (например, при парсинге OPEN stroke в SCSS)
    if (trimmed.endsWith('{')) return true;
    // Одиночная декларация
    const isDeclaration = trimmed.includes(':') && (trimmed.includes(';') || trimmed.includes('!'));
    return isDeclaration;
  }

  private escapeAttr(s: string): string {
    return s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  }

  private escapeTextNode(s: string): string {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  }

  private unescapeTextNode(s: string): string {
    return s.replace(/&lt;/g, '<').replace(/&amp;/g, '&');
  }

  private genTempId(strokes: Stroke[]): number {
    let max = 0;
    for (const s of strokes) max = Math.max(max, s.id);
    return max + 1;
  }

  private isVoidHtmlTag(tagName?: string | null): boolean {
    if (!tagName) return false;
    return this.voidHtmlElements.has(tagName.toLowerCase());
  }
}

export interface EditDraft {
  anchorId: number;
  // HTML fields
  tagName?: string;
  attributes?: Record<string, string | boolean>;
  textContent?: string;
  isSelfClosing?: boolean;
  // CSS fields
  selector?: string;
  declarations?: Array<{ property: string; value: string; important?: boolean }>;
  dirty: boolean;
}

export interface BlockState {
  strokeIds: number[];
  openId?: number;
  closeId?: number;
  isCollapsed: boolean;
}


