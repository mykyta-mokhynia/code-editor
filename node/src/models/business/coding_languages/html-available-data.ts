// Utility type: picks all non-function property keys from type T
type NonFunctionPropNames<T> = {
    [K in keyof T]: T[K] extends Function ? never : K
  }[keyof T];
  
  /**
   * NEW TEST MODEL - HtmlAllowData for validation
   * Uses real HTMLElement properties instead of artificial enums
   */
  export interface HtmlAvailableData<T extends HTMLElement = HTMLElement> {
    /** The HTML tag name this configuration applies to (e.g., 'div', 'span', 'p') */
    tagName: string;
    
    /** Maximum number of times this tag can be used (0 = unlimited) */
    count: number;
    
    /** Array of allowed property names that can be set in properties object */
    allowedProperties: (keyof NonFunctionPropNames<T>)[];
  }