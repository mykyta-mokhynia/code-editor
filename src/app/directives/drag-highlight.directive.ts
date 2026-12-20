import { Directive, ElementRef, HostListener, Renderer2 } from '@angular/core';

@Directive({
  selector: '[dragHighlight]'
})
export class DragHighlightDirective {
  constructor(private el: ElementRef, private renderer: Renderer2) {}

  @HostListener('dragenter', ['$event'])
  onDragEnter(event: DragEvent) {
    if (this.isDroppable(event)) {
      this.renderer.addClass(this.el.nativeElement, 'drag-over');
    }
  }

  @HostListener('dragover', ['$event'])
  onDragOver(event: DragEvent) {
    if (this.isDroppable(event)) {
      event.preventDefault(); // обов'язково
    }
  }

  @HostListener('dragleave', ['$event'])
  onDragLeave(event: DragEvent) {
    this.renderer.removeClass(this.el.nativeElement, 'drag-over');
  }

  @HostListener('drop', ['$event'])
  onDrop(event: DragEvent) {
    this.renderer.removeClass(this.el.nativeElement, 'drag-over');
  }

  private isDroppable(event: DragEvent): boolean {
    const types = event.dataTransfer?.types;
    return types?.includes('application/json') ?? false;
  }
}
