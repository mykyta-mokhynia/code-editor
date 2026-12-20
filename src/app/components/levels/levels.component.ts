import { Component, Input, Output, EventEmitter, OnChanges, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { SectionComplete } from 'node/src/types';
import { LevelComplete } from 'node/src/types';

interface SectionGroup {
  title: string;
  levels: LevelComplete[];
  progressCache?: number;
  accessCache?: Map<number, boolean>;
  lockedCache?: Map<number, boolean>;
  connectorCache?: Map<number, boolean>;
}

@Component({
  selector: 'levels',
  templateUrl: './levels.component.html',
  styleUrls: ['./levels.component.scss'],
  standalone: true,
  imports: [CommonModule]
})
export class LevelsComponent implements OnChanges {
  @Input() sections: SectionComplete[] = [];
  @Output() chooseSubLevel = new EventEmitter<{ id: number; section: string; sectionOrder: number; orderInSection: number }>();

  private _sectionGroups: SectionGroup[] = [];

  get sectionGroups(): SectionGroup[] {
    return this._sectionGroups;
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['sections']) {
      this._sectionGroups = this.sections.map(section => {
        const levels = (section.levels ?? []).sort((a, b) => a.level.orderNum - b.level.orderNum);
        const group: SectionGroup = {
          title: section.sectionLangs?.[0]?.title || 'Section',
          levels
        };
        // Предвычисляем кеш для производительности
        this.updateGroupCache(group);
        return group;
      });
    } else if (changes['sections'] && !changes['sections'].firstChange) {
      // Обновляем кеш если данные изменились
      this._sectionGroups.forEach(group => this.updateGroupCache(group));
    }
  }

  private updateGroupCache(group: SectionGroup): void {
    const levels = group.levels;
    // Кеш прогресса
    group.progressCache = levels.length === 0 ? 0 : 
      (levels.filter(lvl => lvl.userLevel?.isComplete).length / levels.length) * 100;
    
    // Кеш для каждого уровня
    group.accessCache = new Map();
    group.lockedCache = new Map();
    group.connectorCache = new Map();
    
    for (let i = 0; i < levels.length; i++) {
      group.accessCache.set(i, i === 0 || Boolean(levels[i - 1]?.userLevel?.isComplete));
      group.lockedCache.set(i, !group.accessCache.get(i) && !Boolean(levels[i]?.userLevel?.isComplete));
      group.connectorCache.set(i, Boolean(levels[i]?.userLevel?.isComplete));
    }
  }

  onChooseSubLevel(sectionTitle: string, sectionOrder: number, levels: LevelComplete[], idx: number) {
    const level = levels[idx];
    if (!level) {
      return;
    }

    this.chooseSubLevel.emit({
      id: level.level.id,
      section: sectionTitle,
      sectionOrder,
      orderInSection: idx + 1
    });
  }

  /**
   * Проверяет, завершен ли путь до указанного индекса (не включая его)
   * Используется для отображения линии соединения - показывает, пройден ли путь ДО этого уровня
   */
  isPathCompleted(levels: LevelComplete[], index: number): boolean {
    if (index < 0) return true; // Перед первым уровнем всегда true
    // Проверяем все уровни ДО указанного индекса (не включая его)
    for (let i = 0; i < index; i++) {
      if (!levels[i]?.userLevel?.isComplete) {
        return false;
      }
    }
    return true;
  }

  /**
   * Вычисляет процент прогресса по пути (использует кеш)
   */
  getPathProgress(group: SectionGroup): number {
    return group.progressCache ?? 0;
  }

  /**
   * Можно ли перейти к указанному уровню (использует кеш)
   */
  canAccessLevel(group: SectionGroup, index: number): boolean {
    return group.accessCache?.get(index) ?? (index === 0);
  }

  /**
   * Заблокирован ли уровень (использует кеш)
   */
  isLevelLocked(group: SectionGroup, index: number): boolean {
    return group.lockedCache?.get(index) ?? false;
  }

  /**
   * Нужно ли подсветить соединитель между текущим и следующим уровнем (использует кеш)
   */
  isConnectorCompleted(group: SectionGroup, index: number): boolean {
    return group.connectorCache?.get(index) ?? false;
  }

  /**
   * Определяет статус узла: 'completed' | 'active' | 'locked'
   */
  getNodeStatus(group: SectionGroup, index: number): 'completed' | 'active' | 'locked' {
    const level = group.levels[index];
    if (!level) return 'locked';
    
    if (level.userLevel?.isComplete) {
      return 'completed';
    }
    
    if (this.canAccessLevel(group, index)) {
      return 'active';
    }
    
    return 'locked';
  }

  /**
   * Возвращает индекс активного узла (первый незавершенный доступный уровень)
   */
  getActiveNodeIndex(group: SectionGroup): number | null {
    for (let i = 0; i < group.levels.length; i++) {
      if (this.canAccessLevel(group, i) && !group.levels[i]?.userLevel?.isComplete) {
        return i;
      }
    }
    return null;
  }

  /**
   * Проверяет, является ли узел активным
   */
  isNodeActive(group: SectionGroup, index: number): boolean {
    return this.getActiveNodeIndex(group) === index;
  }

  /**
   * Возвращает заголовок для активного узла
   */
  getActiveNodeTitle(group: SectionGroup): string | null {
    const activeIndex = this.getActiveNodeIndex(group);
    if (activeIndex !== null) {
      const level = group.levels[activeIndex];
      return level?.levelLangs?.[0]?.title || `Level ${activeIndex + 1}`;
    }
    return null;
  }

  /**
   * Возвращает позицию узла (0-6) для создания извилистого пути
   * Каждые 7 уровней направление меняется (слева направо, затем справа налево)
   */
  getNodePosition(index: number): number {
    const positionsCount = 7;
    const blockIndex = Math.floor(index / positionsCount); // В каком блоке из 7
    const positionInBlock = index % positionsCount; // Позиция внутри блока (0-6)
    
    // Если блок четный (0, 2, 4...) - идем слева направо (0, 1, 2, 3, 4, 5, 6)
    // Если блок нечетный (1, 3, 5...) - идем справа налево (6, 5, 4, 3, 2, 1, 0)
    if (blockIndex % 2 === 0) {
      // Слева направо
      return positionInBlock;
    } else {
      // Справа налево
      return positionsCount - 1 - positionInBlock;
    }
  }

  /**
   * Возвращает позицию предыдущего узла для вычисления угла соединительной линии
   */
  getPreviousNodePosition(index: number): number {
    if (index === 0) return 3; // Первый узел - считаем что предыдущий в центре
    return this.getNodePosition(index - 1);
  }

  /**
   * Генерирует SVG path для кривой между двумя узлами
   * @param currentPos позиция текущего узла (0-6)
   * @param nextPos позиция следующего узла (0-6)
   * @returns SVG path string
   */
  getConnectorPath(currentPos: number, nextPos: number): string {
    // Относительные смещения для каждой позиции (в процентах от ширины пути)
    // Позиции: 0 (слева) -> 3 (центр) -> 6 (справа)
    const positionOffsets: { [key: number]: number } = {
      0: -100,  // далеко слева
      1: -60,   // слева
      2: -30,   // немного слева
      3: 0,     // центр
      4: 30,    // немного справа
      5: 60,    // справа
      6: 100    // далеко справа
    };

    const startX = positionOffsets[currentPos] || 0;
    const endX = positionOffsets[nextPos] || 0;

    // Высота линии
    const height = 40;

    // Используем кубическую кривую Безье для плавного соединения
    // Формат: M startX,0 C controlX1,controlY1 controlX2,controlY2 endX,height
    // Контрольные точки для создания плавной S-образной кривой
    const distance = endX - startX;
    const tension = 0.5; // Натяжение кривой (0-1)
    
    // Контрольные точки для создания плавной кривой
    const controlX1 = startX + distance * tension * 0.5;
    const controlY1 = height * 0.4;
    const controlX2 = endX - distance * tension * 0.5;
    const controlY2 = height * 0.6;

    return `M ${startX},0 C ${controlX1},${controlY1} ${controlX2},${controlY2} ${endX},${height}`;
  }
}
