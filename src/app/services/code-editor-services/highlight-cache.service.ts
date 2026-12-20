import { Injectable } from '@angular/core';
import hljs from 'highlight.js/lib/core';
import css from 'highlight.js/lib/languages/css';
import javascript from 'highlight.js/lib/languages/javascript';

hljs.registerLanguage('css', css);
hljs.registerLanguage('javascript', javascript);

type Language = 'html' | 'css' | 'js' | 'javascript';
type HighlightFunction = (text: string) => string;

@Injectable({ providedIn: 'root' })
export class HighlightCacheService {
  // Per-language caches for better performance and memory management
  private htmlCache = new Map<string, string>();
  private cssCache = new Map<string, string>();
  private jsCache = new Map<string, string>();

  // Pre-compiled highlighter functions for each language
  private readonly htmlHighlighter: HighlightFunction;
  private readonly cssHighlighter: HighlightFunction;
  private readonly jsHighlighter: HighlightFunction;

  // Pre-compiled regexes for better performance
  private readonly HTML_COMMENT_REGEX = /(&lt;!--[\s\S]*?--&gt;)/g;
  private readonly HTML_TAG_REGEX = /(&lt;\/?)([\w-]+)([^&]*?)(\/?&gt;)/g;
  private readonly HTML_ATTR_REGEX = /([\w-]+)(\s*=\s*)(["'][^"']*["'])/g;

  constructor() {
    // Pre-compile highlighter functions for maximum performance
    this.htmlHighlighter = this.createHtmlHighlighter();
    this.cssHighlighter = this.createHighlighter('css', 'css');
    this.jsHighlighter = this.createHighlighter('javascript', 'javascript');
  }

  /**
   * Main highlight method - uses per-language caches and optimizations
   */
  highlight(text: string, language: string): string {
    const normalizedLang = this.normalizeLanguage(language);
    
    // Get the appropriate cache
    const cache = this.getCache(normalizedLang);
    
    // Check cache first (fastest path)
    const cached = cache.get(text);
    if (cached !== undefined) return cached;

    // Get the appropriate highlighter
    const highlighter = this.getHighlighter(normalizedLang);
    const result = highlighter(text);

    // Cache the result
    cache.set(text, result);
    
    return result;
  }
  
  /**
   * Create a language-specific highlighter function
   */
  private createHighlighter(
    lang: 'css' | 'javascript',
    fallbackLang: 'css' | 'javascript'
  ): HighlightFunction {
    return (text: string) => {
      try {
        const result = hljs.highlight(text, { language: lang }).value;
        // If highlight.js didn't add classes, use manual highlighting
        return result.includes('hljs-')
          ? result
          : this.highlightManually(text, fallbackLang);
      } catch {
        return this.highlightManually(text, fallbackLang);
      }
    };
  }

  /**
   * Language-specific manual highlighting fallback
   */
  private highlightManually(
    text: string,
    lang: 'html' | 'css' | 'javascript'
  ): string {
    switch (lang) {
      case 'html':
        return this.highlightHtmlManually(text);
      case 'css':
        return this.highlightCssManually(text);
      case 'javascript':
        return this.highlightJsManually(text);
      default:
        return this.highlightHtmlManually(text);
    }
  }
  /**
   * HTML highlighting uses manual implementation only because the stock
   * highlight.js grammar relies on Unicode property escapes that Safari
   * cannot compile without the `u` flag. Avoid crashing the editor by
   * bypassing highlight.js entirely for HTML.
   */
  private createHtmlHighlighter(): HighlightFunction {
    return (text: string) => this.highlightHtmlManually(text);
  }

  /**
   * Manual HTML highlighting
   * Обрабатывает разорванные теги (например, <p на одной строке и >text</p> на другой)
   */
  private highlightHtmlManually(text: string): string {
    // Escape HTML entities
    // Маркер переноса строки \uE000 не обрабатывается экранированием, поэтому сохраняется как есть
    let safe = text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

    // Highlight comments (с учетом переносов строк и маркеров)
    safe = safe.replace(
      /(&lt;!--[\s\S]*?--&gt;)/g,
      '<span class="hljs-comment">$1</span>'
    );

    // Обрабатываем разорванные теги: находим незавершенные открывающие теги
    // и правильно подсвечиваем их даже если они разорваны через маркер переноса
    // Паттерн ищет: <tag или </tag, затем любые символы включая маркеры переноса, затем >
    safe = safe.replace(
      /(&lt;\/?)([\w-]+)([\s\S]*?)(\/?&gt;)/g,
      (match, open, tagName, rawAttrs, close) => {
        let result = `${open}<span class="hljs-tag">${tagName}</span>`;
        // Сохраняем все содержимое атрибутов, включая маркеры переноса (\uE000)
        if (rawAttrs) {
          result += this.highlightAttributes(rawAttrs);
        }
        return result + close;
      }
    );

    return safe;
  }

  /**
   * Manual CSS highlighting
   */
  private highlightCssManually(text: string): string {
    let escaped = text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

    // Highlight comments
    escaped = escaped.replace(
      /\/\*[\s\S]*?\*\//g,
      '<span class="hljs-comment">$&</span>'
    );

    // Highlight at-rules (@media, @keyframes, etc.)
    escaped = escaped.replace(
      /@[\w-]+/g,
      '<span class="hljs-keyword">$&</span>'
    );

    // Highlight selectors (before opening brace)
    escaped = escaped.replace(
      /^([^{}]+)(?=\{)/gm,
      (match) => {
        // Highlight pseudo-classes and pseudo-elements
        const withPseudo = match.replace(
          /::?[\w-]+(?:\([^)]*\))?/g,
          '<span class="hljs-selector-pseudo">$&</span>'
        );
        // Highlight ID selectors
        const withId = withPseudo.replace(
          /#[\w-]+/g,
          '<span class="hljs-selector-id">$&</span>'
        );
        // Highlight class selectors
        const withClass = withId.replace(
          /\.[\w-]+/g,
          '<span class="hljs-selector-class">$&</span>'
        );
        // Highlight attribute selectors
        const withAttr = withClass.replace(
          /\[[^\]]+\]/g,
          '<span class="hljs-selector-attr">$&</span>'
        );
        return `<span class="hljs-selector">${withAttr}</span>`;
      }
    );

    // Highlight properties (before colon)
    escaped = escaped.replace(
      /([\w-]+)(?=\s*:)/g,
      '<span class="hljs-attr">$1</span>'
    );

    // Highlight units (px, em, rem, %, etc.)
    escaped = escaped.replace(
      /(\d+)(px|em|rem|%|vh|vw|ch|ex|cm|mm|in|pt|pc|deg|rad|grad|ms|s|Hz|kHz)\b/gi,
      '<span class="hljs-number">$1</span><span class="hljs-unit">$2</span>'
    );

    // Highlight string values
    escaped = escaped.replace(
      /(["'])((?:\\.|(?!\1)[^\\])*?)\1/g,
      '<span class="hljs-string">$1$2$1</span>'
    );

    // Highlight function names (url, rgba, etc.)
    escaped = escaped.replace(
      /([a-z-]+)(?=\()/gi,
      (match) => {
        // Skip if it interpolation
        if (match.includes('interpolation')) return match;
        return `<span class="hljs-built_in">${match}</span>`;
      }
    );

    return escaped;
  }

  /**
   * Manual JavaScript highlighting
   */
  private highlightJsManually(text: string): string {
    let escaped = text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

    // Highlight comments
    escaped = escaped.replace(
      /\/\*[\s\S]*?\*\//g,
      '<span class="hljs-comment">$&</span>'
    );

    escaped = escaped.replace(
      /\/\/.*/g,
      '<span class="hljs-comment">$&</span>'
    );

    // Highlight strings
    escaped = escaped.replace(
      /(["'`])((?:\\.|(?!\1)[^\\])*?)\1/g,
      '<span class="hljs-string">$&</span>'
    );

    // Highlight keywords
    const keywords = ['function', 'const', 'let', 'var', 'if', 'else', 'for', 'while', 'return', 'class', 'async', 'await', 'import', 'export', 'default'];
    keywords.forEach(keyword => {
      escaped = escaped.replace(
        new RegExp(`\\b${keyword}\\b`, 'g'),
        '<span class="hljs-keyword">$&</span>'
      );
    });

    return escaped;
  }

  /**
   * Highlight HTML attributes
   */
  private highlightAttributes(attrs: string): string {
    return attrs.replace(
      this.HTML_ATTR_REGEX,
      '<span class="hljs-attr">$1</span>$2<span class="hljs-string">$3</span>'
    );
  }

  /**
   * Normalize language name
   */
  private normalizeLanguage(lang: string): Language {
    const normalized = lang.toLowerCase();
    if (normalized === 'js' || normalized === 'javascript') return 'js';
    if (normalized === 'html' || normalized === 'xml') return 'html';
    if (normalized === 'css') return 'css';
    return 'html'; // default fallback
  }

  /**
   * Get cache for specific language
   */
  private getCache(lang: Language): Map<string, string> {
    switch (lang) {
      case 'html': return this.htmlCache;
      case 'css': return this.cssCache;
      case 'js': return this.jsCache;
      default: return this.htmlCache;
    }
  }

  /**
   * Get highlighter function for specific language
   */
  private getHighlighter(lang: Language): HighlightFunction {
    switch (lang) {
      case 'html': return this.htmlHighlighter;
      case 'css': return this.cssHighlighter;
      case 'js': return this.jsHighlighter;
      default: return this.htmlHighlighter;
    }
  }

  /**
   * Clear all caches
   */
  clear(): void {
    this.htmlCache.clear();
    this.cssCache.clear();
    this.jsCache.clear();
  }

  /**
   * Get total cache size
   */
  get size(): number {
    return this.htmlCache.size + this.cssCache.size + this.jsCache.size;
  }

  /**
   * Get cache size for specific language
   */
  getSize(language: string): number {
    const lang = this.normalizeLanguage(language);
    return this.getCache(lang).size;
  }
}
