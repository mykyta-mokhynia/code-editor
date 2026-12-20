// Types for CDK drag and drop operations
export interface DragPreviewData {
    strokeId: number;
    previewElement: HTMLElement;
    shadowRoot: ShadowRoot;
}

export interface DragOperation {
    strokeId: number;
    fromIndex: number;
    toIndex: number;
    timestamp: number;
}

// Shadow DOM container configuration
export interface ShadowContainerConfig {
    id: string;
    mode: 'open' | 'closed';
    style: Partial<CSSStyleDeclaration>;
}