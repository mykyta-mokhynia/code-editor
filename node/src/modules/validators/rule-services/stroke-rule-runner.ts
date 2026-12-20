import { ValidationError, RuleConfig, ErrorType, Severity } from '../validation-types';

export interface StrokeCompareContext {
    ignoreWhitespace: boolean;
    caseSensitive: boolean;
    severity: Severity;
    enableIntent: boolean;
    enableStyle: boolean;
    allUserStrokes: any[];
    allowPunctuationVariance?: boolean;
}

export class StrokeRuleRunner {
    static run(
        user: any | undefined,
        correct: any | undefined,
        ctx: StrokeCompareContext,
        errors: ValidationError[],
        index: number
    ): void {
        const { severity } = ctx;

        // 1. Structural Checks (Extra/Missing)
        if (!correct && user) {
            errors.push({
                type: 'compare-error',
                category: 'structure',
                severity,
                strokeNum: index,
                text: 'Extra line of code',
                ruleId: 'STRUCTURE_EXTRA'
            });
            return;
        }

        if (correct && !user) {
            errors.push({
                type: 'compare-error',
                category: 'structure',
                severity,
                strokeNum: index > 0 ? index - 1 : null,
                text: 'Missing line of code',
                ruleId: 'STRUCTURE_MISSING',
                expected: correct.meta?.expectedText || correct.text
            });
            return;
        }

        if (!user || !correct) return;

        // 2. Specialized Checks based on type
        const type = correct.type || 'text';

        if (type === 'text') {
            this.checkText(user, correct, ctx, errors, index);
        } else {
            // open, close tags etc.
            this.checkStructure(user, correct, ctx, errors, index);
        }

        // 3. Style Validation (Phase 6–8)
        if (ctx.enableStyle && correct.meta?.styles) {
            this.checkStyles(user, correct, ctx, errors, index);
        }
    }

    private static checkStyles(user: any, correct: any, ctx: StrokeCompareContext, errors: ValidationError[], index: number): void {
        const expectedStyles = correct.meta?.styles || {};
        const allowedWays = correct.meta?.allowedWays || { html: true, css: true, js: true };

        for (const [prop, val] of Object.entries(expectedStyles)) {
            const source = this.detectStyleSource(user, prop, val as string, ctx.allUserStrokes);

            if (!source) {
                errors.push({
                    type: 'compare-error',
                    category: 'style',
                    severity: ctx.severity,
                    strokeNum: index,
                    text: `Expected style "${prop}: ${val}" is missing`,
                    ruleId: 'STYLE_MISSING',
                    expected: `${prop}: ${val}`
                });
            } else {
                // Phase 8: Allowed Ways
                if (source === 'html' && allowedWays.html === false) {
                    errors.push({
                        type: 'compare-error',
                        category: 'style',
                        severity: ctx.severity,
                        strokeNum: index,
                        text: `Style "${prop}" should not be set via inline HTML`,
                        ruleId: 'STYLE_WAY_FORBIDDEN'
                    });
                } else if (source === 'css' && allowedWays.css === false) {
                    errors.push({
                        type: 'compare-error',
                        category: 'style',
                        severity: ctx.severity,
                        strokeNum: index,
                        text: `Style "${prop}" should not be set via CSS`,
                        ruleId: 'STYLE_WAY_FORBIDDEN'
                    });
                } else if (source === 'js' && allowedWays.js === false) {
                    errors.push({
                        type: 'compare-error',
                        category: 'style',
                        severity: ctx.severity,
                        strokeNum: index,
                        text: `Style "${prop}" should not be set via JavaScript`,
                        ruleId: 'STYLE_WAY_FORBIDDEN'
                    });
                }
            }
        }
    }

    private static detectStyleSource(user: any, prop: string, val: string, allStrokes: any[]): 'html' | 'css' | 'js' | null {
        const propLower = prop.toLowerCase();
        const valLower = val.toLowerCase();

        // 1. Check Inline HTML
        if (user.text?.toLowerCase().includes('style=')) {
            const styleAttr = user.text.match(/style=["']([^"']+)["']/i);
            if (styleAttr && styleAttr[1].toLowerCase().includes(`${propLower}:`) && styleAttr[1].toLowerCase().includes(valLower)) {
                return 'html';
            }
        }

        // 2. Check CSS strokes (Simple selector matching)
        const cssStrokes = allStrokes.filter(s => (s.langId || s.codingLangId) === 2);
        const tagNameMatch = user.text?.match(/<([a-z0-9\-]+)/i);
        const tagName = tagNameMatch ? tagNameMatch[1].toLowerCase() : null;
        const idMatch = user.text?.match(/id=["']([^"']+)["']/i);
        const id = idMatch ? idMatch[1] : null;
        const classMatch = user.text?.match(/class=["']([^"']+)["']/i);
        const classes = classMatch ? classMatch[1].split(/\s+/) : [];

        for (const css of cssStrokes) {
            const text = css.text || '';
            // Very simplified: check if selector exists and contains the property:value
            const hasProp = text.toLowerCase().includes(`${propLower}:`) && text.toLowerCase().includes(valLower);
            if (!hasProp) continue;

            if (tagName && text.includes(tagName)) return 'css';
            if (id && text.includes(`#${id}`)) return 'css';
            if (classes.some((c: string) => text.includes(`Section.${c}`) || text.includes(`Section .${c}`))) return 'css'; // Adjust for common patterns
            if (classes.some((c: string) => text.includes(`.${c}`))) return 'css';
        }

        // 3. Check JS strokes (Mutation detection)
        const jsStrokes = allStrokes.filter(s => (s.langId || s.codingLangId) === 3);
        const jsPattern = new RegExp(`\\.style\\.${prop}.*=.*["']${val}["']`, 'i');
        if (jsStrokes.some(s => jsPattern.test(s.text || ''))) {
            return 'js';
        }

        return null;
    }

    private static checkText(user: any, correct: any, ctx: StrokeCompareContext, errors: ValidationError[], index: number): void {
        const expected = correct.meta?.expectedText || correct.text;
        const normalizedUser = this.normalize(user.text, ctx);
        const normalizedExpected = this.normalize(expected, ctx);

        let ruleId: string | undefined;
        let hint: string | undefined;

        if (normalizedUser !== normalizedExpected) {
            // Allow placeholder to match anything here
            if (user.isPlaceholderMatch || normalizedUser === 'TEXT_PLACEHOLDER') {
                return;
            }

            // Phase 5: Smart Diagnostics
            const userRaw = user.text || '';
            const expectedRaw = expected || '';

            if (userRaw.trim() === expectedRaw.trim() && userRaw !== expectedRaw) {
                ruleId = 'TEXT_WHITESPACE_MISMATCH';
                hint = 'Check for extra spaces or tabs';
            } else if (userRaw.toLowerCase() === expectedRaw.toLowerCase() && userRaw !== expectedRaw) {
                ruleId = 'TEXT_CASE_MISMATCH';
                hint = 'Check uppercase and lowercase characters';
            }

            errors.push({
                type: 'compare-error',
                category: 'text',
                severity: ctx.severity,
                strokeNum: index,
                text: 'The code on this line does not match the expected code',
                ruleId,
                expected: expected,
                actual: user.text,
                hint
            });
        }
    }

    private static checkStructure(user: any, correct: any, ctx: StrokeCompareContext, errors: ValidationError[], index: number): void {
        const userText = user.text || '';
        const correctText = correct.text || '';

        const normalizedUser = this.normalize(userText, ctx);
        const normalizedExpected = this.normalize(correctText, ctx);

        if (normalizedUser === normalizedExpected) return;

        // Try to find tag names
        const userTagMatch = userText.match(/^<([a-z0-9\-]+)/i);
        const correctTagMatch = correctText.match(/^<([a-z0-9\-]+)/i);
        const userTag = userTagMatch ? userTagMatch[1].toLowerCase() : null;
        const correctTag = correctTagMatch ? correctTagMatch[1].toLowerCase() : null;

        let ruleId = 'STRUCTURE_MISMATCH';
        let hint = 'The tag structure on this line does not match';
        let category: any = 'structure';

        if (userTag !== correctTag) {
            hint = `Expected <${correctTag || '... '}> tag, but found <${userTag || 'plain text'}>`;
            ruleId = 'STRUCTURE_TAG_MISMATCH';
        } else if (userTag && userTag === correctTag) {
            // Tag is the same, let's look deeper
            const userAttrMatch = userText.match(/<[a-z0-9\-]+\s+([^>]+)>/i);
            const correctAttrMatch = correctText.match(/<[a-z0-9\-]+\s+([^>]+)>/i);
            const userAttrs = userAttrMatch ? userAttrMatch[1].trim() : '';
            const correctAttrs = correctAttrMatch ? correctAttrMatch[1].trim() : '';

            if (userAttrs !== correctAttrs) {
                hint = `The attributes (class, id, style, etc.) of the <${userTag}> tag do not match`;
                ruleId = 'STRUCTURE_ATTR_MISMATCH';
            } else {
                // Attributes match, so it must be the content
                // Allow placeholder to match
                if (user.isPlaceholderMatch || normalizedUser.includes('text_placeholder')) return;

                hint = `The text inside the <${userTag}> tag does not match`;
                ruleId = 'STRUCTURE_CONTENT_MISMATCH';
                category = 'text';
            }
        }

        errors.push({
            type: 'compare-error',
            category,
            severity: ctx.severity,
            strokeNum: index,
            text: hint,
            ruleId,
            expected: correct.text,
            actual: user.text
        });
    }

    private static normalize(text: string, ctx: StrokeCompareContext): string {
        let res = (text || '').trim();
        if (res.toLowerCase() === 'text') return 'TEXT_PLACEHOLDER';

        if (ctx.ignoreWhitespace) res = res.replace(/\s+/g, ' ').trim();
        if (!ctx.caseSensitive) res = res.toLowerCase();

        if (ctx.allowPunctuationVariance) {
            res = res.replace(/['"]/g, '"'); // Normalize quotes
            res = res.replace(/[.,!?]/g, ''); // Remove basic punctuation
        }
        return res;
    }
}
