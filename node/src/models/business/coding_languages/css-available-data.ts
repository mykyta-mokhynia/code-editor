/**
 * CSS Available Data - описывает доступные CSS элементы для использования
 */
export interface CssAvailableData {
    /** Тип CSS элемента */
    type: 'selector' | 'declaration' | 'rule' | 'at-block' | 'keyframe';
    
    /** Максимальное количество использований (0 = неограниченно) */
    count: number;
    
    /** CSS селектор (для type: 'selector' или 'rule') */
    selector?: string;
    
    /** CSS свойство (для type: 'declaration') */
    property?: string;
    
    /** Имя @-правила (для type: 'at-block') */
    atName?: 'media' | 'supports' | 'keyframes' | 'font-face' | string;
    
    /** Ключ для keyframe (для type: 'keyframe') */
    key?: string;
    
    /** Разрешенные значения для данного свойства (опционально) */
    allowedValues?: string[];
  }