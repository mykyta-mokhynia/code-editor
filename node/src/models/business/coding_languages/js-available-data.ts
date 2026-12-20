/**
 * JavaScript Available Data - описывает доступные JS элементы для использования
 */
export interface JsAvailableData {
    /** Unique identifier for the template */
    id: string;
  
    /** Human friendly name for palette UI */
    label: string;
  
    /** Short description shown in tooltips/helper text */
    description: string;
  
    /** Category used for grouping/filtering */
    category: 'Variables' | 'Functions' | 'Control Flow' | 'Operators' | 'Values';
  
    /** Semantic type of the block */
    type:
      | 'variable'
      | 'function'
      | 'arrow-function'
      | 'async-function'
      | 'if'
      | 'for'
      | 'for-each'
      | 'while'
      | 'operator'
      | 'literal'
      | 'import'
      | 'export';
  
    /** Template inserted into the editor (placeholders like ${name}, ${body}) */
    template: string;
  
    /**
     * Maximum number of times this block can be used.
     * -1 means unlimited.
     */
    count: number;
  }