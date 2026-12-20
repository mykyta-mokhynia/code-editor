/**
 * Result of a collapse or expand operation.
 * Used to communicate operation outcome back to UI.
 */
export interface CollapseResult {
  /** Whether the operation succeeded */
  success: boolean;

  /** ID of the collapsed or expanded node */
  nodeId: number;

  /** Number of strokes affected (hidden or revealed) */
  collapsedCount: number;
}

/**
 * Internal representation of a collapsed range in the strokes array.
 */
export interface CollapsedData {
  /** The ID of the opening stroke (usually type: OPEN) */
  nodeId: number;

  /** The ID of the closing stroke (for quick restore) */
  closeId: number;

  /** Start and end indexes in the strokes array (inclusive) */
  start: number;
  end: number;

  /** Original start index in the strokes array before collapse (для пересчета lineNumber) */
  originalStartIndex: number;

  /** Total number of hidden strokes */
  rangeSize: number;

  /** Original OPEN text before collapsing */
  originalOpenText?: string;
}

/**
 * Lightweight range descriptor (for lookups and caching)
 */
export interface SubtreeRange {
  start: number;
  end: number;
}
