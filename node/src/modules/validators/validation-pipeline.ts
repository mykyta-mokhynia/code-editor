import { assembleCode, cssSyntaxErrors } from './source-code';
import * as vm from 'vm';
import {
    ValidationResponse,
    ValidationError,
    ConsoleLog,
    ProjectType,
    RuleRegistry,
    ValidationError as IValidationError
} from './validation-types';
import { StrokeCompareService } from './rule-services/stroke-compare';
import { RegexRulesService } from './rule-services/regex-rules';
import { HtmlLinter } from './rule-services/html-linter';

export class JsSandbox {
    static execute(code: string, timeoutMs: number = 1000): { logs: ConsoleLog[], error: IValidationError | null } {
        const logs: ConsoleLog[] = [];
        const sandbox = {
            console: {
                log: (...args: any[]) => logs.push({ type: 'log', content: args.join(' ') }),
                error: (...args: any[]) => logs.push({ type: 'error', content: args.join(' ') }),
                warn: (...args: any[]) => logs.push({ type: 'warn', content: args.join(' ') }),
            },
        };

        try {
            const script = new vm.Script(code);
            const context = vm.createContext(sandbox);
            script.runInContext(context, { timeout: timeoutMs });
            return { logs, error: null };
        } catch (err: any) {
            let message = err.message;
            let type: any = 'runtime-error';
            if (err instanceof SyntaxError) {
                type = 'val-error';
            }
            if (err.code === 'ERR_SCRIPT_EXECUTION_TIMEOUT') {
                message = `Execution timed out after ${timeoutMs}ms`;
            }
            return {
                logs,
                error: {
                    type,
                    severity: 'error',
                    strokeNum: err.lineNumber || null, // Best effort
                    text: message,
                    ruleId: 'JS_ENGINE_ERROR'
                }
            };
        }
    }
}

export class ValidationPipeline {
    async run(
        projectType: ProjectType,
        userStrokes: any[],
        correctStrokes: any[],
        rules: RuleRegistry,
        defaultLangId?: number
    ): Promise<ValidationResponse> {
        const startTime = Date.now();
        const errors: IValidationError[] = [];
        const outputs: ValidationResponse['outputs'] = {};

        // 1. Assembly
        const { html, css, js } = assembleCode(userStrokes, defaultLangId);
        const fullCode = [html, css, js].join('\n');

        outputs.display = this.wrapHtml(html, css, js);

        // 2. Syntax Validation (JS is covered by Sandbox later)
        const htmlRules = rules['HTML_LINTER']?.params || {};
        errors.push(...HtmlLinter.validate(html, htmlRules));
        errors.push(...cssSyntaxErrors(css));

        // 3. Execution (Sandbox for JS)
        if (projectType === ProjectType.JS_ONLY || projectType === ProjectType.WEB_FULL) {
            const result = JsSandbox.execute(js);
            outputs.console = result.logs;
            if (result.error) errors.push(result.error);
        }

        // 4. Rule Checking (Only if no fatal val-errors)
        const fatalError = errors.some(e => e.type === 'val-error' && e.severity === 'error');
        if (!fatalError) {
            // Stroke Comparison
            if (rules['STROKE_COMPARE']) {
                const targetStrokes = defaultLangId
                    ? userStrokes.filter(s => (s.langId || s.codingLangId) === defaultLangId)
                    : userStrokes;
                errors.push(...StrokeCompareService.validate(targetStrokes, correctStrokes, rules['STROKE_COMPARE']));
            }
            // Regex Rules (Text, Tags, etc.)
            errors.push(...RegexRulesService.validate(fullCode, rules));
        }

        // 5. Deduplication
        const uniqueErrors = this.deduplicate(errors);

        return {
            passed: !uniqueErrors.some(e => e.severity === 'error'),
            errors: uniqueErrors,
            outputs,
            meta: {
                projectType,
                langs: this.getLangs(projectType),
                durationMs: Date.now() - startTime
            }
        };
    }

    private wrapHtml(html: string, css: string, js: string): string {
        return `
<!DOCTYPE html>
<html>
<head>
<style>${css}</style>
</head>
<body>
${html}
<script>${js}</script>
</body>
</html>`;
    }

    private deduplicate(errors: IValidationError[]): IValidationError[] {
        const seen = new Set<string>();
        return errors.filter(e => {
            const key = `${e.ruleId}-${e.strokeNum}`;
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
        });
    }

    private getLangs(type: ProjectType): string[] {
        switch (type) {
            case ProjectType.WEB_HTML: return ['html'];
            case ProjectType.WEB_HTML_CSS: return ['html', 'css'];
            case ProjectType.WEB_FULL: return ['html', 'css', 'js'];
            case ProjectType.JS_ONLY: return ['js'];
            default: return [];
        }
    }
}
