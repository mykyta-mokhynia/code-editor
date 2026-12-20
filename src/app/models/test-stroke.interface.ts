import { HtmlUserData } from 'node/src/models/business/coding_languages_test/html/html_user_data';
import { CssUserData } from 'node/src/models/business/coding_languages_test/css/css_user_data';
import { JsUserData } from 'node/src/models/business/coding_languages_test/js/js_user_data';

// Union type for all language data
export type AllLangTypes = 
  | HtmlUserData 
  | CssUserData 
  | JsUserData;

// Union type for all allow data
export type AllLangAllowData = any; // Will be defined based on language

// Stroke types
export type StrokeType = 'open' | 'close' | 'self' | 'text';

// Stroke interface for test-code-editor
export interface Stroke {
  id: number;             // unique ID строки (стабильный на время жизни строки)
  nodeId?: number | string; // СТАБИЛЬНЫЙ ID узла дерева
  level: number;          // визуальный уровень отступа (0..N)
  type: StrokeType;       // тип строки
  value?: AllLangTypes;   // ссылка на модель узла (для open/self/close)
  text?: string;          // текстовое содержимое (для text)
  parent: AllLangTypes | null; // родитель на момент разворота
  collapsed?: boolean;    // флаг сворачивания для визуального скрытия
  collapsedContent?: Stroke[]; // сохраненное содержимое при сворачивании блока
}

// Template types for language components
export type TemplateType = 'display' | 'preview' | 'available' | 'available-preview' | 'display-full' | 'edit' | 'css-selector' | 'compact-edit';

// Interface for language component inputs
export interface LanguageComponentInputs {
  stroke?: Stroke;
  availableBlock?: any;
  template: TemplateType;
}

// Interface for language component outputs
export interface LanguageComponentOutputs {
  dataChange: (data: AllLangTypes) => void;
}

// Type guards for AllLangTypes
export function isHtmlUserData(data: AllLangTypes): data is HtmlUserData {
  return data && typeof data === 'object' && 'tag' in data && 'properties' in data;
}

export function isCssUserData(data: AllLangTypes): data is CssUserData {
  return data && typeof data === 'object' && 'type' in data && 
    ['stylesheet', 'rule', 'selector', 'declaration', 'comment', 'at-block', 'keyframe'].includes(data.type);
}

export function isJsUserData(data: AllLangTypes): data is JsUserData {
  return data && typeof data === 'object' && 'type' in data && 
    ['function', 'variable', 'class', 'object', 'array'].includes(data.type);
}

// Type guard for checking if data has children
export function hasChildren(data: AllLangTypes): data is AllLangTypes & { children?: AllLangTypes[] } {
  return data && typeof data === 'object' && 'children' in data;
}

// Type guard for checking if data has specific properties
export function hasProperty<T extends keyof AllLangTypes>(data: AllLangTypes, property: T): data is AllLangTypes & Record<T, any> {
  return data && typeof data === 'object' && property in data;
}