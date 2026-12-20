import { Observable } from 'rxjs';

export interface ValidationError {
  line?: number;
  message: string;
  source: 'html' | 'css' | 'js';
  severity: 'error' | 'warning';
}

export interface HtmlRule {
  tagName: string;
  count?: number; // Minimum occurrences, default 1
  attributes?: { [key: string]: string }; // key=attrName, value=regex/exact
  text?: string; // Content regex
}

export interface CssRule {
  selector: string;
  declarations?: { [property: string]: string }; // property=regex/exact
}

export interface JsRule {
  pattern: string; // Regex pattern to find
  message?: string; // Custom error message
}

export interface ValidationRules {
  html?: HtmlRule[];
  css?: CssRule[];
  js?: JsRule[];
}

export interface ValidationResult {
  isValid: boolean;
  errors: ValidationError[];
  mismatches?: ValidationError[]; // Task requirements not met
}

export interface IValidator {
  validate(code: string, rules?: any[]): Observable<ValidationResult> | ValidationResult;
}
