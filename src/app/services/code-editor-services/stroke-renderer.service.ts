import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { calculateInsertionDepth, sameStroke } from './stroke-operations';
import { Stroke } from '../../types/code-editor/stroke.types';
import { CollapseManagerService } from './collapsed-manager.service';

/**
 * StrokeRendererService
 * =====================
 * Главный сервис для управления строками кода.
 * Центральный хаб для всех операций со строками:
 * - Удаление, изменение, перемещение строк
 * - Интеграция с collapseManager и strokeBuilder
 * - Единственная точка входа для работы со строками
 */
@Injectable()
export class StrokeRendererService {
  private strokes: Stroke[] = [];
  private strokesSubject = new BehaviorSubject<Stroke[]>([]);
  public strokes$ = this.strokesSubject.asObservable();

  get currentStrokes(): Stroke[] {
    return this.strokes;
  }

  constructor(private collapseManager: CollapseManagerService) {}

  /**
   * Устанавливает новый набор строк (при инициализации)
   */
  setStrokes(strokes: Stroke[]): void {
    this.strokes = strokes;
    this.strokesSubject.next(strokes);
    this.collapseManager.setStrokes(strokes);
  }

  /**
   * Обновляет strokes без сброса collapsed (при удалении)
   */
  updateStrokes(strokes: Stroke[]): void {
    // Работаем с массивом напрямую через присваивание
    this.strokes = strokes;
    this.strokesSubject.next(this.strokes);
    this.collapseManager.updateStrokes(this.strokes);
  }

  /**
   * Получает текущий набор строк
   */
  getStrokes(): Stroke[] {
    return [...this.strokes];
  }

  private spliceRows(start: number, count: number, ...insert: Stroke[]): void {
    const next = this.strokes.slice();
    next.splice(start, count, ...insert);
    this.updateStrokes(next);
  }

  /**
   * Удаляет stroke по ID (точечное обновление)
   */
  deleteStroke(strokeId: number): void {
    const index = this.strokes.findIndex(s => s.id === strokeId);
    if (index === -1) return;
    
    this.spliceRows(index, 1);
  }

  /**
   * Удаляет блок кода (от OPEN до CLOSE)
   */
  deleteBlock(openId: number): void {
    const startIdx = this.strokes.findIndex(s => s.id === openId);
    if (startIdx === -1) {
      console.error('Open stroke not found:', openId);
      return;
    }

    const openStroke = this.strokes[startIdx];
    const endIdx = this.strokes.findIndex(s => s.id === openStroke.closeId);
    
    if (endIdx <= startIdx) {
      console.error('Close stroke not found for:', openId);
      return;
    }

    this.spliceRows(startIdx, endIdx - startIdx + 1);
  }

  /**
   * Получает stroke по ID
   */
  getStrokeById(strokeId: number): Stroke | undefined {
    return this.strokes.find(s => s.id === strokeId);
  }

  /**
   * Вставляет новый stroke после указанного stroke
   */
  insertStrokeAfter(afterStrokeId: number, newStroke: Stroke): void {
    const afterIndex = this.strokes.findIndex(s => s.id === afterStrokeId);
    if (afterIndex === -1) {
      console.error('❌ Stroke not found for insert after:', afterStrokeId);
      return;
    }
    
    this.spliceRows(afterIndex + 1, 0, newStroke);
  }

  /**
   * Обновляет stroke по ID (точечное обновление без полной перерисовки)
   */
  updateStroke(strokeId: number, updates: Partial<Stroke>): void {
    const index = this.strokes.findIndex(s => s.id === strokeId);
    if (index === -1) {
      console.error('❌ Stroke not found for update:', strokeId);
      return;
    }

    const current = this.strokes[index];
    // Создаем новый объект stroke для правильного отслеживания изменений
    // ВАЖНО: Сохраняем все свойства исходного stroke (включая closeId, depth, flags и т.д.)
    const updatedStroke: Stroke = { 
      ...this.strokes[index], 
      ...updates
    };
    
    // Проверяем, действительно ли что-то изменилось
    const textChanged = updatedStroke.text !== current.text;
    if (!textChanged && Object.keys(updates).length === 1 && updates.text !== undefined) {
      return;
    }
    
    const updatedStrokes = [...this.strokes];
    updatedStrokes[index] = updatedStroke;
    
    this.strokes = updatedStrokes;
    
    // ВАЖНО: Обновляем collapseManager для обновления visibleStrokes
    // Это нужно чтобы visible$ эмитил новое значение и UI обновился
    this.collapseManager.updateStrokes(this.strokes);
    
    // Эмитим новый массив для правильного отслеживания изменений
    this.strokesSubject.next(this.strokes);
  }

  /**
   * Пакетное обновление нескольких строк без промежуточных эмиссий
   */
  bulkUpdateStrokes(updates: Array<Partial<Stroke> & { id: number }>): void {
    if (!updates.length) {
      return;
    }

    const updatesMap = new Map<number, Partial<Stroke>>();
    updates.forEach(update => {
      updatesMap.set(update.id, { ...updatesMap.get(update.id), ...update });
    });

    let changed = false;
    const nextStrokes = this.strokes.map(stroke => {
      const patch = updatesMap.get(stroke.id);
      if (!patch) {
        return stroke;
      }
      const merged: Stroke = { ...stroke, ...patch };
      if (sameStroke(merged, stroke)) return stroke;
      changed = true;
      return merged;
    });

    if (!changed) {
      return;
    }

    this.strokes = nextStrokes;
    this.collapseManager.updateStrokes(this.strokes);
    this.strokesSubject.next(this.strokes);
  }

  /**
   * Перемещает набор строк (например, при drag & drop)
   * @param strokeIds Массив идентификаторов строк в исходном порядке
   * @param beforeStrokeId Идентификатор строки, перед которой нужно вставить перемещаемые строки. Если null — вставляем в конец
   */
  moveStrokes(strokeIds: number[], beforeStrokeId: number | null): void {
    if (!strokeIds.length) {
      return;
    }

    const movingSet = new Set(strokeIds);
    const moving = this.strokes.filter(s => movingSet.has(s.id));
    if (!moving.length) {
      return;
    }

    const remaining = this.strokes.filter(s => !movingSet.has(s.id));

    let insertIndex = remaining.length;
    if (beforeStrokeId !== null) {
      const idx = remaining.findIndex(s => s.id === beforeStrokeId);
      if (idx !== -1) {
        insertIndex = idx;
      }
    }

    const targetDepth = calculateInsertionDepth(remaining, insertIndex);
    const currentDepth = moving[0]?.depth ?? 0;
    const depthDelta = targetDepth - currentDepth;

    const adjustedMoving = depthDelta !== 0
      ? moving.map(stroke => ({
        ...stroke,
        depth: Math.max(0, stroke.depth + depthDelta),
      }))
      : moving;

    remaining.splice(insertIndex, 0, ...adjustedMoving);
    this.updateStrokes(remaining);
  }
}
