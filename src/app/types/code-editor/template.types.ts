// Types for template caching and rendering
export interface FormatTemplate {
    open: string;         // opening tag "<div class='container'>"
    close: string;        // closing tag "</div>"
    inner: string;        // inner content (for self-closing)
}
// Template cache key structure
export interface TemplateKey {
    type: number;
    nodeId: number;
    version: number;
}

// Template cache entry
export interface TemplateCacheEntry {
    key: string;
    template: FormatTemplate;
    lastUsed: number;
    hitCount: number;
}
