import { StrokeType, type Stroke } from '../../types/code-editor/stroke.types';
import { TextEditBuffer } from './text-edit-buffer';
import { getSelectionOffsets, setCaretPosition } from './caret';
import {
  areStrokesEqual, calculateInsertionDepth, detectAutoCompleteBoundary, nextStrokeIds, normalizeEditorSegment
} from '../../services/code-editor-services/stroke-operations';

describe('Editor operations', () => {
  const rows: Stroke[] = [
    { id: 8, type: StrokeType.OPEN, depth: 0, text: '<div>', flags: 0, closeId: 4 },
    { id: 4, type: StrokeType.CLOSE, depth: 0, text: '</div>', flags: 0 }
  ];

  it('recognizes nested inserts, matching tags and paired characters', () => {
    expect(calculateInsertionDepth(rows, 1)).toBe(1);
    expect(detectAutoCompleteBoundary('<div>', '', rows, 8)).toEqual({ tagName: 'div', inCurrentLine: false });
    expect(detectAutoCompleteBoundary('fn(', ')', [], null)).toEqual({ inCurrentLine: true });
    expect(detectAutoCompleteBoundary('<span>', '', rows, 8)).toBeNull();
    expect(nextStrokeIds(rows, 2)).toEqual([9, 10]);
    expect(normalizeEditorSegment('  a\u00a0b\r\n')).toBe('  a b');
    expect(areStrokesEqual(rows, [{ ...rows[0], childCount: 1 }, rows[1]])).toBeFalse();
  });

  it('coalesces by ID and supports synchronous reads before the microtask', async () => {
    const commit = jasmine.createSpy();
    const edits = new TextEditBuffer(commit);
    edits.set(1, 'a');
    edits.set(1, 'b');
    edits.set(2, '');
    edits.flush();
    expect(commit).toHaveBeenCalledOnceWith([{ id: 1, text: 'b' }, { id: 2, text: '' }]);
    await Promise.resolve();
    expect(commit).toHaveBeenCalledTimes(1);
  });

  it('discards queued edits when switching documents with reused row IDs', async () => {
    const commit = jasmine.createSpy();
    const edits = new TextEditBuffer(commit);
    edits.set(1, 'old');
    edits.clear();
    edits.set(1, 'new');
    await Promise.resolve();
    expect(commit).toHaveBeenCalledOnceWith([{ id: 1, text: 'new' }]);
  });

  it('positions the caret across nested highlighted tokens', () => {
    const line = document.createElement('div');
    line.innerHTML = '<span>abc</span><strong>def</strong>';
    document.body.append(line);
    try {
      setCaretPosition(line, 4);
      expect(getSelectionOffsets(line)).toEqual({ start: 4, end: 4 });
    } finally {
      line.remove();
    }
  });
});
