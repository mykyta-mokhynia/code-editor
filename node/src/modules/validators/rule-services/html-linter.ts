import { ValidationError } from '../validation-types';

export class HtmlLinter {
    private static VOID_TAGS = new Set(['img', 'br', 'hr', 'input', 'link', 'meta', 'base', 'col', 'embed', 'source', 'track', 'wbr']);
    private static HEAD_ALLOWED = new Set(['title', 'meta', 'link', 'script', 'style', 'base', 'noscript']);
    private static P_FORBIDDEN = new Set(['div', 'section', 'p', 'article', 'aside', 'header', 'footer', 'fieldset', 'form', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'pre', 'table', 'blockquote']);

    static validate(html: string, options: { validateStructure?: boolean } = {}): ValidationError[] {
        const errors: ValidationError[] = [];
        const report = (text: string, ruleId: string, l: number = 0) => {
            errors.push({ type: 'val-error', severity: 'error', strokeNum: l, text, ruleId });
        };

        if (!html.trim()) return [];

        const lowerHtml = html.toLowerCase();

        if (options.validateStructure) {
            if (!lowerHtml.includes('<!doctype html>')) {
                report('Missing <!DOCTYPE html>', 'HTML_STRUCT_DOCTYPE', 0);
            }
            if (!lowerHtml.includes('<html')) {
                report('Missing <html> tag', 'HTML_STRUCT_HTML', 0);
            }
            if (!lowerHtml.includes('<head')) {
                report('Missing <head> tag', 'HTML_STRUCT_HEAD', 0);
            }
            if (!lowerHtml.includes('<body')) {
                report('Missing <body> tag', 'HTML_STRUCT_BODY', 0);
            }
        }

        // State-based Parsing
        const stack: { name: string; line: number }[] = [];
        let pos = 0;
        let line = 0;

        while (pos < html.length) {
            const char = html[pos];

            if (char === '\n') {
                line++;
                pos++;
                continue;
            }

            if (char === '<') {
                // Comment?
                if (html.startsWith('<!--', pos)) {
                    const end = html.indexOf('-->', pos);
                    if (end === -1) {
                        report('Unclosed comment <!--', 'HTML_COMMENT_UNCLOSED', line);
                        pos = html.length;
                    } else {
                        const content = html.substring(pos + 4, end);
                        if (content.includes('--')) report('Comment contains invalid "--" sequence', 'HTML_COMMENT_INVALID_DASH', line);
                        const linesInComment = (html.substring(pos, end + 3).match(/\n/g) || []).length;
                        line += linesInComment;
                        pos = end + 3;
                    }
                    continue;
                }

                // Close tag?
                if (html.startsWith('</', pos)) {
                    const end = html.indexOf('>', pos);
                    if (end === -1) {
                        report('Unclosed closing tag', 'HTML_TAG_STRAY_START', line);
                        pos = html.length;
                        continue;
                    }
                    const name = html.substring(pos + 2, end).trim().toLowerCase();
                    if (!name) { report('Empty closing tag </ >', 'HTML_TAG_EMPTY_CLOSE', line); }
                    else {
                        const last = stack.pop();
                        if (!last) report(`Unexpected closing tag </${name}>`, 'HTML_TAG_STRAY_CLOSE', line);
                        else if (last.name !== name) report(`Mismatched tag: expected </${last.name}>, but found </${name}>`, 'HTML_TAG_MISMATCH', line);
                    }
                    line += (html.substring(pos, end + 1).match(/\n/g) || []).length;
                    pos = end + 1;
                    continue;
                }

                // Open tag?
                const end = html.indexOf('>', pos);
                if (end === -1) {
                    report('Unclosed opening tag', 'HTML_TAG_UNCLOSED', line);
                    pos = html.length;
                    continue;
                }

                const content = html.substring(pos + 1, end).trim();
                const nameMatch = content.match(/^([a-z0-9\-]+)/i);

                if (!nameMatch) {
                    report('Invalid tag syntax', 'HTML_TAG_INVALID', line);
                } else {
                    const name = nameMatch[1].toLowerCase();
                    const parent = stack[stack.length - 1];

                    // Content Model Checks
                    if (parent?.name === 'head' && !this.HEAD_ALLOWED.has(name)) {
                        report(`Tag <${name}> is not allowed inside <head>`, 'HTML_NEST_HEAD', line);
                    }
                    if (parent?.name === 'p' && this.P_FORBIDDEN.has(name)) {
                        report(`Tag <${name}> (block-level) is not allowed inside <p>`, 'HTML_NEST_P', line);
                    }
                    if ((parent?.name === 'ul' || parent?.name === 'ol') && name !== 'li' && name !== 'script' && name !== 'template') {
                        report(`Only <li> tags are allowed inside <${parent.name}>`, 'HTML_NEST_LIST', line);
                    }

                    // Attribute Validation
                    const attrPart = content.substring(nameMatch[0].length).trim();
                    if (attrPart) this.validateAttributes(attrPart, line, report);

                    if (!this.VOID_TAGS.has(name)) {
                        stack.push({ name, line });
                    }
                }

                line += (html.substring(pos, end + 1).match(/\n/g) || []).length;
                pos = end + 1;
            } else {
                // Text node
                const nextOpen = html.indexOf('<', pos);
                const textEnd = nextOpen === -1 ? html.length : nextOpen;
                const text = html.substring(pos, textEnd);

                if (text.trim()) {
                    // Special Characters check
                    if (text.match(/[<>]/)) {
                        report('Characters "<" and ">" in text must be escaped as &lt; and &gt;', 'HTML_TEXT_ENTITY', line);
                    }
                }

                line += (text.match(/\n/g) || []).length;
                pos = textEnd;
            }
        }

        while (stack.length > 0) {
            const unclosed = stack.pop()!;
            report(`Tag <${unclosed.name}> is never closed`, 'HTML_TAG_NOT_CLOSED', unclosed.line);
        }

        return errors;
    }

    private static validateAttributes(text: string, l: number, report: (t: string, r: string, l: number) => void) {
        const attrRegex = /([a-z0-9\-]+)(?:\s*=\s*([^>\s]+))?/gi;
        let match;

        while ((match = attrRegex.exec(text)) !== null) {
            const name = match[1];
            const value = match[2];

            if (value !== undefined) {
                // Check quotes
                if (!value.startsWith('"') && !value.startsWith("'")) {
                    report(`Attribute "${name}" value must be enclosed in quotes`, 'HTML_ATTR_QUOTES', l);
                } else if (value.length > 1 && value[0] !== value[value.length - 1]) {
                    report(`Attribute "${name}" has mismatched quotes`, 'HTML_ATTR_QUOTE_MISMATCH', l);
                } else {
                    const unquoted = value.substring(1, value.length - 1);
                    // Boolean specificity
                    if ((name === 'disabled' || name === 'checked' || name === 'readonly') && (unquoted === 'false' || unquoted === 'true')) {
                        report(`Boolean attribute "${name}" should not be set to "${unquoted}"`, 'HTML_ATTR_BOOL_VAL', l);
                    }
                }
            }
        }
    }
}
