interface TextUpdate {
  id: number;
  text: string;
}

/** Batch keystrokes by row. A scheduled callback can only flush its own document. */
export class TextEditBuffer {
  private readonly pending = new Map<number, string>();
  private scheduled?: object;
  private writing = false;

  constructor(private readonly commit: (updates: TextUpdate[]) => void) {}

  get flushing(): boolean {
    return this.writing;
  }

  set(id: number, text: string): void {
    this.pending.set(id, text);
    if (this.scheduled) return;
    const token = this.scheduled = {};
    queueMicrotask(() => {
      if (token === this.scheduled) this.flush();
    });
  }

  clear(): void {
    this.scheduled = undefined;
    this.pending.clear();
  }

  flush(): void {
    if (this.writing || !this.pending.size) return;
    const updates = Array.from(this.pending, ([id, text]) => ({ id, text }));
    this.clear();
    this.writing = true;
    try {
      this.commit(updates);
    } finally {
      this.writing = false;
    }
  }
}
