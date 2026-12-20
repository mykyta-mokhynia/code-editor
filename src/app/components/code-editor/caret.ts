export function getSelectionOffsets(element: HTMLElement): { start: number; end: number } {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) {
    const length = element.innerText?.length ?? 0;
    return { start: length, end: length };
  }

  const range = selection.getRangeAt(0);
  if (!element.contains(range.startContainer) || !element.contains(range.endContainer)) {
    const length = element.innerText?.length ?? 0;
    return { start: length, end: length };
  }

  const startRange = range.cloneRange();
  startRange.selectNodeContents(element);
  startRange.setEnd(range.startContainer, range.startOffset);
  const start = startRange.toString().length;

  const endRange = range.cloneRange();
  endRange.selectNodeContents(element);
  endRange.setEnd(range.endContainer, range.endOffset);
  const end = endRange.toString().length;

  return { start, end };
}

export function hasSelectionInside(element: HTMLElement): boolean {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) {
    return false;
  }
  const range = selection.getRangeAt(0);
  return element.contains(range.startContainer);
}


export function getCaretOffset(element: HTMLElement, textMode: boolean): number {
  const selection = window.getSelection();
  const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
  if (!range || !element.contains(range.startContainer)) {
    return (textMode ? element.textContent : element.innerText)?.length ?? 0;
  }
  const prefix = range.cloneRange();
  prefix.selectNodeContents(element);
  prefix.setEnd(range.startContainer, range.startOffset);
  return prefix.toString().length;
}

export function setCaretPosition(element: HTMLElement, offset: number): void {
  const selection = window.getSelection();
  if (!selection) {
    return;
  }

  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  let remaining = offset;
  let targetNode: Text | null = null;

  while (true) {
    const node = walker.nextNode() as Text | null;
    if (!node) {
      break;
    }
    const length = node.textContent?.length ?? 0;
    if (remaining <= length) {
      targetNode = node;
      break;
    }
    remaining -= length;
  }

  const range = document.createRange();
  if (targetNode) {
    range.setStart(targetNode, Math.max(0, remaining));
  } else {
    range.selectNodeContents(element);
    range.collapse(false);
  }

  selection.removeAllRanges();
  selection.addRange(range);
}
