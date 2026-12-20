export type ErrorType = 'val-error' | 'compare-error' | 'runtime-error' | 'hint';
export type Severity = 'error' | 'warning';

export interface ValidationError {
    type: ErrorType;
    category?: 'structure' | 'text' | 'style' | 'intent';
    severity: Severity;
    strokeNum: number | null;
    text: string;
    ruleId: string;
    expected?: string;
    actual?: string;
    hint?: string;
}

export interface CorrectStrokeMeta {
    expectedText?: string;
    styles?: Record<string, string>;
    allowedWays?: {
        html?: boolean;
        css?: boolean;
        js?: boolean;
    };
}

export interface CorrectStroke {
    text: string;
    type?: string;
    meta?: CorrectStrokeMeta;
}

export interface ConsoleLog {
    type: 'log' | 'error' | 'warn';
    content: string;
}

export interface ValidationResponse {
    passed: boolean;
    errors: ValidationError[];
    outputs: {
        display?: string;
        console?: ConsoleLog[];
    };
    meta: {
        projectType: string;
        langs: string[];
        durationMs?: number;
    };
}

export enum ProjectType {
    WEB_HTML = 'WEB_HTML',
    WEB_HTML_CSS = 'WEB_HTML_CSS',
    WEB_FULL = 'WEB_FULL',
    JS_ONLY = 'JS_ONLY',
    PYTHON_PROJECT = 'PYTHON_PROJECT'
}

export interface RuleConfig {
    enabled: boolean;
    severity: Severity;
    params?: any;
}

export interface RuleRegistry {
    [ruleId: string]: RuleConfig;
}
