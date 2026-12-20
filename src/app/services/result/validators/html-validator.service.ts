import { Injectable } from '@angular/core';
import { IValidator, ValidationResult, ValidationError, HtmlRule } from '../validator.interface';

@Injectable({
    providedIn: 'root'
})
export class HTMLValidatorService implements IValidator {

    validate(code: string, rules?: HtmlRule[]): ValidationResult {
        const errors: ValidationError[] = [];

        // Basic empty check
        if (!code || code.trim() === '') {
            return { isValid: true, errors: [] };
        }

        // Use DOMParser to check for structure
        const parser = new DOMParser();
        const doc = parser.parseFromString(code, 'text/html');

        // check for parsing errors
        // DOMParser puts error descriptions in a special parsererror tag if it fails badly on XML, 
        // but for HTML it's very forgiving. 
        // We can check if specific required tags are closed or strict syntax if needed,
        // but standard HTML5 parser is robust. 
        // For now, looking for parsererror which is more common in XML mode but some browsers support it for HTML
        const parserError = doc.querySelector('parsererror');
        if (parserError) {
            errors.push({
                message: parserError.textContent || 'HTML Parsing Error',
                source: 'html',
                severity: 'error'
            });
        }

        // Heuristic: Check for unclosed tags that are not self-closing using simple Regex if DOMParser is too forgiving
        // This is optional for V1 but good for feedback. 
        // For V1 let's stick to simple DOMParser and maybe check strict logic later.

        // Task Rules Check
        if (rules && rules.length > 0) {
            const mismatches = this.validateTask(doc, rules);
            errors.push(...mismatches);
        }

        return {
            isValid: errors.length === 0,
            errors,
            mismatches: errors.filter(e => e.message.startsWith('Task requirement')) // distinct mismatches if needed
        };
    }

    private validateTask(doc: Document, rules: HtmlRule[]): ValidationError[] {
        const errors: ValidationError[] = [];

        for (const rule of rules) {
            const initialElements = Array.from(doc.querySelectorAll(rule.tagName));

            // Filter by attributes and text
            const matchingElements = initialElements.filter(el => {
                // Check attributes
                if (rule.attributes) {
                    for (const [key, val] of Object.entries(rule.attributes)) {
                        const attrVal = el.getAttribute(key);
                        if (attrVal === null) return false;
                        if (attrVal !== val) return false; // Exact match for now
                    }
                }

                // Check text content
                if (rule.text) {
                    const textContent = el.textContent || '';
                    if (!textContent.includes(rule.text)) return false;
                }

                return true;
            });

            if (matchingElements.length < (rule.count || 1)) {
                let desc = `<${rule.tagName}>`;
                if (rule.attributes) desc += ` with attributes ${JSON.stringify(rule.attributes)}`;
                if (rule.text) desc += ` containing text "${rule.text}"`;

                errors.push({
                    message: `Task requirement not met: Missing ${desc}`,
                    source: 'html',
                    severity: 'error'
                });
            }
        }

        return errors;
    }
}
