import { Pipe, PipeTransform } from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { HighlightCacheService } from '../services/code-editor-services/highlight-cache.service';
import { LangId } from '../types/enums/coding-languages.enum';

@Pipe({ 
  name: 'highlight', 
  pure: true,
  standalone: true 
})
export class HighlightPipe implements PipeTransform {
  constructor(
    private sanitizer: DomSanitizer, 
    private hl: HighlightCacheService
  ) {}

  transform(text: string, langId: LangId): SafeHtml {
    if (!text) return this.sanitizer.bypassSecurityTrustHtml('');
    
    const language = this.getLanguage(langId);
    const result = this.hl.highlight(text, language);
    return this.sanitizer.bypassSecurityTrustHtml(result);
  }

  private getLanguage(langId: LangId): string {
    switch (langId) {
      case LangId.HTML:
        return 'html'; // Изменили с 'xml' на 'html' для правильной подсветки
      case LangId.CSS:
        return 'css';
      case LangId.JS:
        return 'javascript';
      default:
        return 'html';
    }
  }
}
