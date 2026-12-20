import { Injectable } from '@angular/core';
import { IValidator, ValidationResult, ValidationError, CssRule } from '../validator.interface';

@Injectable({
    providedIn: 'root'
})
export class CSSValidatorService implements IValidator {

    validate(code: string, rules?: CssRule[]): ValidationResult {
        const errors: ValidationError[] = [];

        if (!code || code.trim() === '') {
            return { isValid: true, errors: [] };
        }

        // 1. Check for balanced braces
        let braceCount = 0;
        for (let i = 0; i < code.length; i++) {
            if (code[i] === '{') braceCount++;
            else if (code[i] === '}') braceCount--;

            if (braceCount < 0) {
                errors.push({
                    line: this.getLineNumber(code, i),
                    message: 'Unexpected closing brace "}"',
                    source: 'css',
                    severity: 'error'
                });
                braceCount = 0; // Reset to continue finding other errors
            }
        }

        if (braceCount > 0) {
            errors.push({
                message: `Missing ${braceCount} closing brace(s) "}"`,
                source: 'css',
                severity: 'error'
            });
        }

        // Task Rules Check
        if (rules && rules.length > 0) {
            const mismatches = this.validateTask(code, rules);
            errors.push(...mismatches);
        }

        return {
            isValid: errors.length === 0,
            errors,
            mismatches: errors.filter(e => e.message.startsWith('Task requirement'))
        };
    }

    private validateTask(code: string, rules: CssRule[]): ValidationError[] {
        const errors: ValidationError[] = [];

        for (const rule of rules) {
            // Escape selector for regex
            const safeSelector = rule.selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            // Match selector followed by brace
            const selectorRegex = new RegExp(`${safeSelector}\\s*\\{`);

            if (!selectorRegex.test(code)) {
                errors.push({
                    message: `Task requirement not met: Missing selector '${rule.selector}'`,
                    source: 'css',
                    severity: 'error'
                });
                continue;
            }

            if (rule.declarations) {
                // Try to capture block content: selector { content }
                // Note: this is a simple regex that fails on nested braces
                const blockRegex = new RegExp(`${safeSelector}\\s*\\{([^}]*)\\}`);
                const match = code.match(blockRegex);

                if (match) {
                    const blockContent = match[1];
                    for (const [prop, val] of Object.entries(rule.declarations)) {
                        // safe property and value
                        const safeProp = prop.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                        const safeVal = val.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

                        // Check for prop: value
                        const declRegex = new RegExp(`${safeProp}\\s*:\\s*${safeVal}`);
                        if (!declRegex.test(blockContent)) {
                            errors.push({
                                message: `Task requirement not met: Selector '${rule.selector}' missing declaration '${prop}: ${val}'`,
                                source: 'css',
                                severity: 'error'
                            });
                        }
                    }
                }
            }
        }
        return errors;
    }

    private getLineNumber(code: string, index: number): number {
        return code.substring(0, index).split('\n').length;
    }
}
