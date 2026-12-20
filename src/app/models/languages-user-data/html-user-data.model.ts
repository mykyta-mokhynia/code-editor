// Utility type: picks all non-function property keys from type T
export type NonFunctionPropNames<T> = {
  [K in keyof T]: T[K] extends Function ? never : K
}[keyof T];

// Utility type: a partial object of all non-function properties from type T
export type Props<T> = Partial<Pick<T, NonFunctionPropNames<T>>>;

// Supported HTML tag types
export enum TagType {
  DIV = "DIV",
  P = "P"
}

// Supported HTML attributes
export enum HtmlTagAttribute {
  CONTENT = "CONTENT",
  CLASS = "CLASS",
  INLINESTYLES = "INLINESTYLES",
  ID = "ID"
}

// Permission and visibility settings for a single HTML attribute
export interface HtmlCurrentTagAttribute {
  htmlTagAttribute: HtmlTagAttribute;
  canEdit: boolean;
  isVisible: boolean;
}

// Global settings for tag behavior (used for UI-level control)
export interface DynamicSettings {
  canEdit: boolean;
  isVisible: boolean;
  htmlTagAttributes?: HtmlCurrentTagAttribute[];
}

// Specifies allowed tags and their editable attributes
// Similar to cssAllowData
export interface htmlAllowData {
  tag: TagType;
  count: number; // How many times the tag can be used
  htmlTagAttributes?: HtmlTagAttribute[];
}

// Full HTML configuration for a level or editor instance
// Similar to CssDataComplete
export interface HtmlDataComplete {
  htmlUserData?: HtmlUserData[];   // HTML tree structure
  htmlAllowData?: htmlAllowData[]; // Allowed tags and attributes
}

// Represents a single HTML element node
// Can contain attributes, styles, event listeners, and children
import { State } from '../common/state.interface';

export interface HtmlUserData<T extends HTMLElement = HTMLElement> extends State {
  id: number;
  tag?: TagType; // Tag type for compatibility with test-code-editor
  properties: {
    tagName: string;
    innerText?: string;
    style?: string;
    className?: string;
    id?: string;
    [key: string]: any;
  };
  attributes?: Record<string, string>; // HTML attributes like id, class
  isVoid?: boolean; // Self-closing/void element flag (br, img, input, etc.)
  selfClosing?: boolean; // Self-closing flag for compatibility
  eventListeners?: Partial<{
    [K in keyof HTMLElementEventMap]: (this: T, ev: HTMLElementEventMap[K]) => any;
  }>;
  children?: HtmlUserData[]; // Nested child elements
}
