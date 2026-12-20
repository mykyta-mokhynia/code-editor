import { Injectable } from '@angular/core';
import { Stroke, StrokeType } from 'src/app/types';
import {
  AllLangAvailableData,
  HtmlAvailableData,
  CssAvailableData,
  JsAvailableData,
} from 'node/src/models/business/coding_languages';
import { detectedJsBlocks } from './js-available-detectors';

interface AvailableStateEntry {
  key: string;
  data: AllLangAvailableData[];
}

@Injectable({
  providedIn: 'root',
})
export class SubLevelAvailableDataService {
  private state = new Map<string, AvailableStateEntry>();
  private readonly voidHtmlTags = new Set([
    'area',
    'base',
    'br',
    'col',
    'embed',
    'hr',
    'img',
    'input',
    'link',
    'meta',
    'param',
    'source',
    'track',
    'wbr',
  ]);

  update(workspaceKey: string | number, codingLangId: number, strokes: Stroke[]): AllLangAvailableData[] {
    const key = this.composeKey(workspaceKey, codingLangId);
    const calculated = this.extractAvailableData(strokes, codingLangId);
    this.state.set(key, { key, data: calculated });
    return this.cloneAvailableData(calculated);
  }

  get(workspaceKey: string | number, codingLangId: number): AllLangAvailableData[] {
    const key = this.composeKey(workspaceKey, codingLangId);
    const entry = this.state.get(key);
    return entry ? this.cloneAvailableData(entry.data) : [];
  }

  clear(workspaceKey: string | number): void {
    const prefix = `${workspaceKey}-`;
    Array.from(this.state.keys()).forEach(key => {
      if (key.startsWith(prefix)) {
        this.state.delete(key);
      }
    });
  }

  reset(): void {
    this.state.clear();
  }

  private composeKey(workspaceKey: string | number, codingLangId: number): string {
    return `${workspaceKey}-${codingLangId}`;
  }

  private cloneAvailableData(data: AllLangAvailableData[]): AllLangAvailableData[] {
    return data.map(entry => {
      const clone: any = { ...entry };
      Object.keys(clone).forEach(prop => {
        if (Array.isArray(clone[prop])) {
          clone[prop] = [...clone[prop]];
        }
      });
      return clone as AllLangAvailableData;
    });
  }

  private extractAvailableData(strokes: Stroke[], codingLangId: number): AllLangAvailableData[] {
    if (!Array.isArray(strokes) || strokes.length === 0) {
      return [];
    }

    if (codingLangId === 1) {
      return this.extractHtmlAvailableData(strokes);
    }

    if (codingLangId === 2) {
      return this.extractCssAvailableData(strokes);
    }

    if (codingLangId === 3) {
      return this.extractJsAvailableData(strokes);
    }

    return [];
  }

  private extractHtmlAvailableData(strokes: Stroke[]): HtmlAvailableData[] {
    const tagMap = new Map<string, { count: number; allowedProperties: string[] }>();

    strokes.forEach(stroke => {
      if (!stroke?.text) {
        return;
      }
      // Normalize encoded HTML (text mode stores &lt;div&gt;)
      const normalizedText = this.decodeHtmlEntities(stroke.text);
      // Scan every stroke, including TEXT (text-mode emits TEXT strokes)
      if (stroke.type === StrokeType.OPEN || stroke.type === StrokeType.SELF || stroke.type === StrokeType.TEXT) {
        this.scanHtmlTags(normalizedText, tagMap);
      }
    });

    return Array.from(tagMap.entries()).map(
      ([tagName, data]) =>
        ({
          tagName,
          count: data.count,
          allowedProperties: data.allowedProperties,
        } as HtmlAvailableData)
    );
  }

  private extractCssAvailableData(strokes: Stroke[]): CssAvailableData[] {
    const cssText = strokes.map(s => s.text || '').join('\n');

    const result: CssAvailableData[] = [];
    const selectorMap = new Map<string, number>();
    const propertyMap = new Map<string, number>();
    const atRuleMap = new Map<string, number>();

    const atRuleRegex = /@(media|keyframes|supports|font-face)\s+([^{]+)/g;
    let atMatch: RegExpExecArray | null;
    while ((atMatch = atRuleRegex.exec(cssText)) !== null) {
      const atName = atMatch[1];
      atRuleMap.set(atName, (atRuleMap.get(atName) || 0) + 1);
    }

    const selectorRegex = /([^{}@]+?)\s*\{/g;
    let selectorMatch: RegExpExecArray | null;
    while ((selectorMatch = selectorRegex.exec(cssText)) !== null) {
      const selectorText = selectorMatch[1].trim();
      if (!selectorText || selectorText.startsWith('@') || selectorText.includes('{')) {
        continue;
      }

      const selectors = selectorText
        .split(',')
        .map(s => s.trim())
        .filter(Boolean);

      selectors.forEach(selector => {
        const cleanSelector = selector.replace(/\/\*.*?\*\//g, '').trim();
        if (cleanSelector && !cleanSelector.startsWith('@')) {
          selectorMap.set(cleanSelector, (selectorMap.get(cleanSelector) || 0) + 1);
        }
      });
    }

    const blockRegex = /\{([^}]*)\}/g;
    let blockMatch: RegExpExecArray | null;
    while ((blockMatch = blockRegex.exec(cssText)) !== null) {
      const blockContent = blockMatch[1];
      const propRegex = /([a-zA-Z][a-zA-Z0-9-]*)\s*:/g;
      let propMatch: RegExpExecArray | null;
      while ((propMatch = propRegex.exec(blockContent)) !== null) {
        const property = propMatch[1].trim();
        if (
          property.length > 0 &&
          !property.startsWith(':') &&
          !['var', 'calc', 'url'].includes(property.toLowerCase())
        ) {
          propertyMap.set(property, (propertyMap.get(property) || 0) + 1);
        }
      }
    }

    selectorMap.forEach((count, selector) => {
      result.push({
        type: 'selector',
        count,
        selector,
      } as CssAvailableData);
    });

    propertyMap.forEach((count, property) => {
      result.push({
        type: 'declaration',
        count,
        property,
      } as CssAvailableData);
    });

    atRuleMap.forEach((count, atName) => {
      result.push({
        type: 'at-block',
        count,
        atName: atName as any,
      } as CssAvailableData);
    });

    return result;
  }

  private extractJsAvailableData(strokes: Stroke[]): JsAvailableData[] {
    // JS available blocks are static templates defined in js-available-blocks.config.
    // We detect which templates are present in the reference solution and
    // only return those occurrences (with their corresponding counts).
    const jsText = strokes.map(s => s.text || '').join('\n');
    return detectedJsBlocks(jsText).map(block => ({ ...block }));
  }

  private scanHtmlTags(
    text: string,
    target: Map<string, { count: number; allowedProperties: string[] }>
  ): void {
    if (!text) {
      return;
    }

    const tagRegex = /<\s*(?!\/)([a-zA-Z][\w-]*)/g;
    let match: RegExpExecArray | null;

    while ((match = tagRegex.exec(text)) !== null) {
      const tagName = match[1].toLowerCase();
      const isVoid = this.voidHtmlTags.has(tagName);
      const closingIndex = text.indexOf('>', tagRegex.lastIndex);
      const hasClosingBracket = closingIndex !== -1;

      if (!hasClosingBracket && !isVoid) {
        continue;
      }

      this.registerHtmlTag(tagName, target);

      if (hasClosingBracket) {
        tagRegex.lastIndex = closingIndex + 1;
      }
    }
  }

  private registerHtmlTag(
    tagName: string,
    target: Map<string, { count: number; allowedProperties: string[] }>
  ): void {
    if (!target.has(tagName)) {
      target.set(tagName, { count: 0, allowedProperties: [] });
    }
    target.get(tagName)!.count += 1;
  }

  private decodeHtmlEntities(text: string): string {
    if (!text || typeof text !== 'string') {
      return '';
    }
    return text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  }
}

