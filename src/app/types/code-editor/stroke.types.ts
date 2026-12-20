// Core stroke types for optimized architecture
export enum StrokeType { 
    OPEN = 0, 
    CLOSE = 1, 
    SELF = 2, 
    TEXT = 3 
}

export const StrokeFlags = {
    COLLAPSED: 1,
    CHANGED: 2,
    SELECTED: 4,
    HIGHLIGHTED: 8,
} as const;

export interface Stroke {
    id: number;           // unique identifier for cdkDrag and nodeDataMap
    type: StrokeType;     // encoded enum for compactness
    text: string;         // display string (rendered from nodeDataMap)
    flags: number;        // bitfield: collapsed=1, changed=2, etc.
    depth: number;
    closeId?: number;     // closeId для OPEN strokes
    childCount?: number;      // количество детей (для OPEN strokes) - если спускается до 0 то удаляем данное значение
}

export interface StrokeWithLine extends Stroke {
  lineNumber: number;
}

// Helper type for stroke operations
export interface StrokeOperation {
    type: 'update' | 'move' | 'delete' | 'create';
    strokeId: number;
    data?: any;
}

// Diff interface for incremental updates
export interface StrokeDiff {
    index: number;
    type: 'insert' | 'update' | 'delete';
    stroke?: Stroke;
}
