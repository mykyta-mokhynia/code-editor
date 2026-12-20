// src/app/services/batch-operation.service.ts
import { Injectable, ChangeDetectorRef } from '@angular/core';

/** Operation kinds kept as a string enum for readable logs & extensibility */
export enum BatchOperationType {
  Update   = 'update',
  Move     = 'move',
  Delete   = 'delete',
  Create   = 'create',
  Collapse = 'collapse',
  Expand   = 'expand',
}

/** Single operation record queued for the batch */
export interface BatchOperation<Payload = any> {
  type: BatchOperationType;
  nodeId: number;
  data?: Payload;
  /** Wall-clock stamp to help with debugging/correlation */
  timestamp: number;
}

/** Result of a single batch flush */
export interface BatchResult {
  success: boolean;
  operationsProcessed: number;
  errors: string[];
  warnings: string[];
  executionTime: number;
  byType: Partial<Record<BatchOperationType, { processed: number; time: number }>>;
}

/** Internal result contract returned by individual handlers */
interface HandlerProcessResult {
  processed: number;
  errors: string[];
  warnings: string[];
  time: number;
}

/** Async handler function contract for a group of operations of the same type */
export type BatchHandler = (ops: BatchOperation[]) => Promise<HandlerProcessResult>;

@Injectable({ providedIn: 'root' })
export class BatchOperationService {
  /** Pending queue */
  private pending: BatchOperation[] = [];

  /** Soft guard for runaway queues; triggers an early flush */
  private readonly MAX_PENDING = 5000;

  /** Registered handlers per operation type */
  private handlers: Partial<Record<BatchOperationType, BatchHandler>> = {};

  /** Stats */
  private batchCounter = 0;
  private opCounter = 0;

  /** Batch context control */
  private batchDepth = 0;
  private cdr: ChangeDetectorRef | null = null;

  /** Cached constant for validation */
  private static readonly VALID_TYPES = Object.values(BatchOperationType);

  // ======== PUBLIC API ========

  /**
   * Begin a batch: detaches Change Detection on the *first* enter.
   * Pass the component's ChangeDetectorRef (service itself не инжектит CDR).
   */
  beginBatch(cdr: ChangeDetectorRef): void {
    if (this.batchDepth++ === 0) {
      this.cdr = cdr;
      this.cdr.detach();
    }
  }

  /**
   * End a batch: on the *last* leave performs async flush and reattaches CD.
   * If batch nesting depth > 1, returns a trivial result without flushing.
   */
  async endBatch(): Promise<BatchResult> {
    if (this.batchDepth === 0) {
      // no active batch — safe no-op
      return this.emptyResult();
    }

    this.batchDepth--;
    if (this.batchDepth > 0) {
      // still inside a nested batch — postpone flush
      return this.emptyResult();
    }

    const t0 = performance.now();
    const result = await this.flushPendingInternal();
    const t1 = performance.now();

    // Re-attach CD once per outermost batch
    this.cdr?.reattach();
    this.cdr?.detectChanges();
    this.cdr = null;

    this.batchCounter++;
    result.executionTime = t1 - t0;
    return result;
  }

  /**
   * Queue a single operation (soft limit protection built-in).
   */
  addOperation(op: Omit<BatchOperation, 'timestamp'>): void {
    this.pending.push({ ...op, timestamp: Date.now() });
    this.opCounter++;
    if (this.pending.length >= this.MAX_PENDING && this.batchDepth === 0) {
      // Auto-flush outside of an active batch to avoid memory growth
      // Note: deliberately not awaited — caller may control flush via endBatch().
      void this.flushPendingInternal();
    }
  }

  /**
   * Queue multiple operations at once (fast path, shared timestamp).
   */
  addOperations(ops: Omit<BatchOperation, 'timestamp'>[]): void {
    const ts = Date.now();
    for (const op of ops) this.pending.push({ ...op, timestamp: ts });
    this.opCounter += ops.length;
    if (this.pending.length >= this.MAX_PENDING && this.batchDepth === 0) {
      void this.flushPendingInternal();
    }
  }

  /**
   * Register an async handler for a specific operation type.
   * Plug your NodeDataManager / CollapsedManager etc. here.
   */
  registerHandler(type: BatchOperationType, handler: BatchHandler): void {
    this.handlers[type] = handler;
  }

  /** Introspection helpers */
  getPendingCount(): number { return this.pending.length; }
  getOperationCounter(): number { return this.opCounter; }
  isBatchActive(): boolean { return this.batchDepth > 0; }

  /**
   * Validate the queued operations without flushing.
   * Helpful for pre-flight checks in tests/CI.
   */
  validatePending(): { valid: boolean; errors: string[]; warnings: string[] } {
    const errors: string[] = [];
    const warnings: string[] = [];

    for (const op of this.pending) {
      if (!op) { errors.push('Empty operation record'); continue; }
      if (!BatchOperationService.VALID_TYPES.includes(op.type)) {
        errors.push(`Invalid type "${(op as any).type}"`);
      }
      if (typeof op.nodeId !== 'number' || !Number.isFinite(op.nodeId)) {
        errors.push(`Invalid nodeId: ${op.nodeId}`);
      }
      const now = Date.now();
      if (op.timestamp > now) warnings.push(`Future timestamp: ${op.timestamp}`);
      if (now - op.timestamp > 60_000) warnings.push(`Old timestamp: ${op.timestamp}`);
    }

    return { valid: errors.length === 0, errors, warnings };
  }

  /**
   * Export / Import for debugging or replaying user sessions.
   */
  exportPending(): BatchOperation[] { return [...this.pending]; }
  importPending(ops: BatchOperation[]): void { this.pending.push(...ops); }

  /**
   * Stats snapshot for dashboards / logs.
   */
  getStats(): {
    totalPending: number;
    totalOpsSeen: number;
    avgOpsPerBatch: number;
    batchDepth: number;
    handlers: string[];
  } {
    return {
      totalPending: this.pending.length,
      totalOpsSeen: this.opCounter,
      avgOpsPerBatch: this.batchCounter ? this.opCounter / this.batchCounter : 0,
      batchDepth: this.batchDepth,
      handlers: Object.keys(this.handlers),
    };
  }

  // ======== INTERNALS ========

  /** Main flush: groups by type and delegates to registered handlers (async). */
  private async flushPendingInternal(): Promise<BatchResult> {
    if (this.pending.length === 0) return this.emptyResult(true);

    // Copy & clear: protects against reentrancy and allows handlers to queue new ops
    const queue = this.pending;
    this.pending = [];

    const byType = this.groupByType(queue);
    const errors: string[] = [];
    const warnings: string[] = [];
    let processedTotal = 0;

    const perTypeStats: BatchResult['byType'] = {};

    // Process types in deterministic order (to minimize nondeterminism in tests)
    const orderedTypes = Object.values(BatchOperationType).filter(t => byType[t]?.length);
    for (const type of orderedTypes) {
      const ops = byType[type]!;
      const handler = this.handlers[type];

      const t0 = performance.now();

      if (!handler) {
        // No handler — treat as a warning and skip
        warnings.push(`No handler registered for "${type}" (${ops.length} ops skipped)`);
        perTypeStats[type] = { processed: 0, time: performance.now() - t0 };
        continue;
      }

      try {
        const res = await handler(ops);
        processedTotal += res.processed;
        errors.push(...res.errors);
        warnings.push(...res.warnings);
        perTypeStats[type] = { processed: res.processed, time: res.time };
        // Optional: per-type micro benchmark
        // console.debug(`[Batch] ${type}: ${ops.length} ops → ${res.processed} in ${res.time.toFixed(2)}ms`);
      } catch (err) {
        const time = performance.now() - t0;
        const msg = err instanceof Error ? err.message : String(err);
        errors.push(`Handler "${type}" failed: ${msg}`);
        perTypeStats[type] = { processed: 0, time };
      }
    }

    return {
      success: errors.length === 0,
      operationsProcessed: processedTotal,
      errors,
      warnings,
      executionTime: 0, // filled by caller
      byType: perTypeStats,
    };
  }

  /** Simple object buckets by type (faster than Map for hot paths). */
  private groupByType(ops: BatchOperation[]): Partial<Record<BatchOperationType, BatchOperation[]>> {
    const groups: Partial<Record<BatchOperationType, BatchOperation[]>> = {};
    for (const op of ops) {
      const bucket = (groups[op.type] ??= []);
      bucket.push(op);
    }
    return groups;
  }

  /** Trivial result factory */
  private emptyResult(ok: boolean = true): BatchResult {
    return {
      success: ok,
      operationsProcessed: 0,
      errors: [],
      warnings: [],
      executionTime: 0,
      byType: {},
    };
  }
}
