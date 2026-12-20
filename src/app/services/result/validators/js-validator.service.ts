import { Injectable } from '@angular/core';
import { IValidator, ValidationResult, ValidationError, JsRule } from '../validator.interface';

@Injectable({
    providedIn: 'root'
})
export class JSValidatorService implements IValidator {

    validate(code: string, rules?: JsRule[]): ValidationResult {
        const errors: ValidationError[] = [];

        if (!code || code.trim() === '') {
            return { isValid: true, errors: [] };
        }

        try {
            // Syntax check only without execution
            new Function(code);
        } catch (e: any) {
            // Determine line number if possible (browser dependent)
            // Node/Chrome often puts line number in stack or message: "SyntaxError: ... (1:2)"

            let line = undefined;
            // Heuristic parsing of error stack or message could go here
            // For now, passing raw message.

            errors.push({
                message: e.message,
                source: 'js',
                severity: 'error',
                line: line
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

    private validateTask(code: string, rules: JsRule[]): ValidationError[] {
        const errors: ValidationError[] = [];
        for (const rule of rules) {
            try {
                const regex = new RegExp(rule.pattern);
                if (!regex.test(code)) {
                    errors.push({
                        message: rule.message || `Task requirement not met: Code must match pattern /${rule.pattern}/`,
                        source: 'js',
                        severity: 'error'
                    });
                }
            } catch (e) {
                console.warn('Invalid regex in task rule:', rule.pattern);
            }
        }
        return errors;
    }
}
