import { ValidationError, RuleConfig } from '../validation-types';

export class RegexRulesService {
    static validate(
        code: string,
        ruleConfigs: { [ruleId: string]: RuleConfig }
    ): ValidationError[] {
        const errors: ValidationError[] = [];

        for (const [ruleId, config] of Object.entries(ruleConfigs)) {
            if (!config.enabled || !config.params?.pattern) continue;

            const regex = new RegExp(config.params.pattern, config.params.flags || 'g');
            const match = code.match(regex);

            const shouldExist = config.params.shouldExist !== false;
            const exists = match !== null && match.length > 0;

            if (shouldExist && !exists) {
                errors.push({
                    type: 'compare-error',
                    severity: config.severity,
                    strokeNum: null,
                    text: config.params.message || `Missing required pattern: ${ruleId}`,
                    ruleId: ruleId,
                    expected: config.params.pattern
                });
            } else if (!shouldExist && exists) {
                errors.push({
                    type: 'compare-error',
                    severity: config.severity,
                    strokeNum: null,
                    text: config.params.message || `Forbidden pattern found: ${ruleId}`,
                    ruleId: ruleId
                });
            }
        }

        return errors;
    }
}
