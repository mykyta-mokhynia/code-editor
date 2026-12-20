import { AllLangTypes } from 'node/src/models/business/coding_languages';

/**
 * Optimized node interface for frontend performance.
 * Combines performance with editing capabilities.
 */
export interface OptimizedNode {
  id: number;
  parentId?: number;
  type: StrokeType;
  version: number; // for cache invalidation
  flags: number; // bitfield: collapsed=1, changed=2, selected=4, highlighted=8
  
  // Editing capabilities
  canEdit: boolean;
  canMove: boolean;
  canDelete: boolean;
  canView: boolean;
  
  // Display texts (cached)
  displayText: string;
  previewText: string;
  
  // Language-specific data
  languageData: OptimizedHtmlData | OptimizedCssData | OptimizedJsData;
  
  // Additional fields for compatibility
  createdAt?: Date;
  updatedAt?: Date;
}

export enum StrokeType {
  OPEN = 0,
  CLOSE = 1,
  SELF = 2,
  TEXT = 3
}

export enum StrokeFlags {
  COLLAPSED = 1,
  CHANGED = 2,
  SELECTED = 4,
  HIGHLIGHTED = 8
}

/**
 * HTML-specific optimized data
 */
export interface OptimizedHtmlData {
  language: 'html';
  tagName: string;
  attributes: Record<string, string>;
  innerText?: string;
  isVoid?: boolean;
  parentId?: number;
  children?: OptimizedNode[];
}

/**
 * CSS-specific optimized data
 */
export interface OptimizedCssData {
  language: 'css';
  cssType: CssType;
  selector?: string;
  property?: string;
  value?: string;
  important?: boolean;
  atRule?: string;
  params?: string;
  nestedRules?: OptimizedNode[];
  children?: OptimizedNode[]; // For compatibility
  parentId?: number; // For compatibility
}

export enum CssType {
  RULE = 'rule',
  DECLARATION = 'declaration',
  SELECTOR = 'selector',
  STYLESHEET = 'stylesheet',
  COMMENT = 'comment',
  AT_BLOCK = 'at-block',
  KEYFRAME = 'keyframe'
}

/**
 * JavaScript-specific optimized data
 */
export interface OptimizedJsData {
  language: 'js';
  jsType: JsType;
  name?: string;
  value?: string;
  operator?: string;
  condition?: string;
  declarationType?: string;
  functionType?: string;
  params?: string[];
  body?: string;
  children?: OptimizedNode[]; // For compatibility
  parentId?: number; // For compatibility
}

export enum JsType {
  FUNCTION = 'function',
  VARIABLE = 'variable',
  EXPRESSION = 'expression',
  STATEMENT = 'statement',
  PROGRAM = 'program',
  BLOCK = 'block',
  IF = 'if',
  FOR = 'for',
  WHILE = 'while',
  LITERAL = 'literal',
  OPERATOR = 'operator',
  CLASS = 'class',
  COMMENT = 'comment'
}

/**
 * Conversion utilities between backend and frontend formats
 */
export class NodeConverter {
  static toOptimized(backendNode: AllLangTypes): OptimizedNode {
    // Implementation for converting backend to optimized format
    return {
      id: backendNode.id,
      type: StrokeType.OPEN, // Default, should be determined by context
      version: 1,
      flags: 0,
      canEdit: true,
      canMove: true,
      canDelete: true,
      canView: true,
      displayText: '',
      previewText: '',
      languageData: {
        language: 'html',
        tagName: 'div',
        attributes: {},
        innerText: '',
        isVoid: false,
        children: []
      } as OptimizedHtmlData
    };
  }
  
  static toBackend(optimizedNode: OptimizedNode): AllLangTypes {
    // Implementation for converting optimized to backend format
    return {} as AllLangTypes;
  }
}
