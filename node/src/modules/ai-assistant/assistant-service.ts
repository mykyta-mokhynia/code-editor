let OpenAI: any = null;
try {
    const openaiModule = require('openai');
    OpenAI = openaiModule.default || openaiModule;
} catch (error) {
    console.warn('[AiAssistantService] OpenAI package not found. Please install: npm install openai');
}

export type AiAssistantAction = 'explain_task' | 'next_step' | 'explain_error' | 'tiny_example';

export interface AiAssistantValidationError {
    type: string;
    category?: string;
    text: string;
    hint?: string;
    strokeNum?: number | null;
}

export interface AiLevelHelpRequest {
    levelId: number | null;
    subLevelId: number | null;
    courseTitle?: string | null;
    selectedLanguage: number;
    taskText: string | null;
    userPrompt?: string;
    action: AiAssistantAction;
    code: {
        html?: string;
        css?: string;
        js?: string;
    };
    validation: {
        passed: boolean;
        errors: AiAssistantValidationError[];
    } | null;
}

export interface AiLevelHelpResult {
    summary: string;
    nextStep?: string;
    warnings?: string[];
    smallExample?: string;
    safeUsageNote?: string;
    blockedReason?: string;
}

export interface AiLevelHelpResponse {
    success: boolean;
    data: AiLevelHelpResult;
}

interface PolicyResult {
    blockedReason?: string;
    warnings: string[];
    sanitizedRequest: AiLevelHelpRequest;
}

const DEFAULT_SAFE_USAGE_NOTE = 'Never share secrets such as API keys, .env values, tokens, or passwords with AI tools.';
const MAX_USER_PROMPT_LENGTH = 400;
const MAX_TASK_TEXT_LENGTH = 4000;
const MAX_CODE_LENGTH = 4000;
const MAX_ERROR_COUNT = 8;

const SECRET_ASSIGNMENT_PATTERN = /(([A-Z0-9_]{2,}|api[_-]?key|secret|token|password|passwd|bearer|authorization|private[_-]?key)\s*[:=]\s*["']?[^\s"']{6,}["']?)/i;
const SECRET_VALUE_PATTERN = /(sk-[a-zA-Z0-9_-]{12,}|AIza[0-9A-Za-z_-]{20,}|ghp_[0-9A-Za-z]{20,}|-----BEGIN [A-Z ]+ PRIVATE KEY-----)/;
const FULL_SOLUTION_PATTERN = /\b(full|complete|final)\s+(solution|answer|code)\b|\bsolve\s+(it|this|the task)\s+for\s+me\b|\bwrite\s+the\s+whole\s+(solution|code)\b|\bjust\s+give\s+me\s+the\s+(answer|code)\b/i;
const RESPONSE_CODE_BLOCK_PATTERN = /```[\s\S]*?```/g;
const FULL_EXAMPLE_PATTERN = /<html|<body|<script|<style|document\.querySelector|addEventListener|function\s+\w+|const\s+\w+\s*=/i;

function truncateText(value: string | undefined, limit: number): string {
    if (!value) {
        return '';
    }

    if (value.length <= limit) {
        return value;
    }

    return `${value.slice(0, limit)}\n[truncated]`;
}

function redactSecrets(value: string | undefined): { text: string; redacted: boolean } {
    if (!value) {
        return { text: '', redacted: false };
    }

    let redacted = false;
    const lines = value.split('\n').map(line => {
        const trimmedLine = line.trim();
        const looksLikeSecretAssignment = SECRET_ASSIGNMENT_PATTERN.test(trimmedLine);
        const containsKnownSecretToken = SECRET_VALUE_PATTERN.test(trimmedLine);
        if (looksLikeSecretAssignment || containsKnownSecretToken) {
            redacted = true;
            return '[REDACTED_SENSITIVE_CONTENT]';
        }

        return line;
    });

    return {
        text: lines.join('\n'),
        redacted
    };
}

function normalizeWarnings(warnings: string[]): string[] {
    return Array.from(new Set(warnings.filter(Boolean)));
}

function normalizeSmallExample(value: unknown): string | undefined {
    if (typeof value !== 'string') {
        return undefined;
    }

    const trimmed = value.trim();
    if (!trimmed) {
        return undefined;
    }

    const lines = trimmed.split('\n').map(line => line.trimEnd()).filter(Boolean).slice(0, 8);
    const normalized = lines.join('\n');
    if (FULL_EXAMPLE_PATTERN.test(normalized) || lines.length > 6) {
        return undefined;
    }

    return normalized;
}

function sanitizeExplanationText(value: unknown, limit: number): string | undefined {
    if (typeof value !== 'string') {
        return undefined;
    }

    const withoutCodeBlocks = value.replace(RESPONSE_CODE_BLOCK_PATTERN, '').trim();
    if (!withoutCodeBlocks) {
        return undefined;
    }

    return truncateText(withoutCodeBlocks, limit).trim();
}

function looksLikeFullSolution(texts: Array<string | undefined>): boolean {
    const combined = texts.filter(Boolean).join('\n').trim();
    if (!combined) {
        return false;
    }

    const lineCount = combined.split('\n').length;
    const hasHtmlDocument = /<html|<body|<head|<\/html>/i.test(combined);
    const hasFencedCode = /```/.test(combined);
    const codeyLines = combined.split('\n').filter(line => /[{};<>]/.test(line)).length;

    return hasHtmlDocument || hasFencedCode || codeyLines >= 8 || lineCount >= 14;
}

function parseJsonResponse(content: string | null | undefined): Partial<AiLevelHelpResult> {
    if (!content) {
        return {};
    }

    try {
        return JSON.parse(content) as Partial<AiLevelHelpResult>;
    } catch (error) {
        const jsonMatch = content.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
            try {
                return JSON.parse(jsonMatch[0]) as Partial<AiLevelHelpResult>;
            } catch {
                return { summary: content.trim() };
            }
        }

        return { summary: content.trim() };
    }
}

function formatOpenAIError(error: any): string {
    if (!error) {
        return 'Unknown AI assistant error occurred';
    }

    if (error.code === 'insufficient_quota' || error.type === 'insufficient_quota') {
        return 'OpenAI API quota exceeded. Please check your billing and add credits to your OpenAI account.';
    }

    if (error.status === 429) {
        return 'OpenAI API rate limit exceeded. Please try again in a few moments.';
    }

    if (error.status === 401) {
        return 'OpenAI API key is invalid. Please check your OPENAI_API_KEY configuration.';
    }

    if (error.status === 500 || error.status === 503) {
        return 'OpenAI API service is temporarily unavailable. Please try again later.';
    }

    return error.message || 'AI assistant request failed';
}

export class AiAssistantService {
    private openai: any = null;

    constructor() {
        this.initializeOpenAI();
    }

    private initializeOpenAI(): void {
        const apiKey = process.env.OPENAI_API_KEY;
        if (apiKey && OpenAI) {
            this.openai = new OpenAI({ apiKey });
            console.log('[AiAssistantService] OpenAI initialized successfully');
            return;
        }

        if (!apiKey) {
            console.warn('[AiAssistantService] OPENAI_API_KEY not found. AI assistant is disabled.');
        }

        if (!OpenAI) {
            console.warn('[AiAssistantService] OpenAI package not installed. Please run: npm install openai');
        }
    }

    isAvailable(): boolean {
        if (!this.openai) {
            const apiKey = process.env.OPENAI_API_KEY;
            if (apiKey && OpenAI) {
                this.initializeOpenAI();
            }
        }

        return this.openai !== null;
    }

    private applyPolicy(request: AiLevelHelpRequest): PolicyResult {
        const warnings: string[] = [];
        const prompt = truncateText(request.userPrompt?.trim() || '', MAX_USER_PROMPT_LENGTH);
        const taskText = truncateText(request.taskText || '', MAX_TASK_TEXT_LENGTH);
        const html = truncateText(request.code.html || '', MAX_CODE_LENGTH);
        const css = truncateText(request.code.css || '', MAX_CODE_LENGTH);
        const js = truncateText(request.code.js || '', MAX_CODE_LENGTH);

        const redactedPrompt = redactSecrets(prompt);
        const redactedTask = redactSecrets(taskText);
        const redactedHtml = redactSecrets(html);
        const redactedCss = redactSecrets(css);
        const redactedJs = redactSecrets(js);

        if (redactedPrompt.redacted || redactedTask.redacted || redactedHtml.redacted || redactedCss.redacted || redactedJs.redacted) {
            warnings.push('You exposed a real secret-like value. Remove API keys, .env values, tokens, passwords, or private keys before asking AI.');
            warnings.push('Sensitive content was redacted before your request was sent to AI.');
        }

        if (request.userPrompt && request.userPrompt.trim().length > MAX_USER_PROMPT_LENGTH) {
            warnings.push('Your custom question was shortened to keep the request focused.');
        }

        const sanitizedRequest: AiLevelHelpRequest = {
            ...request,
            taskText: redactedTask.text || null,
            userPrompt: redactedPrompt.text || undefined,
            code: {
                html: redactedHtml.text,
                css: redactedCss.text,
                js: redactedJs.text
            },
            validation: request.validation ? {
                passed: request.validation.passed,
                errors: request.validation.errors.slice(0, MAX_ERROR_COUNT).map(error => ({
                    type: error.type,
                    category: error.category,
                    text: truncateText(error.text || '', 300),
                    hint: truncateText(error.hint || '', 300) || undefined,
                    strokeNum: typeof error.strokeNum === 'number' ? error.strokeNum : null
                }))
            } : null
        };

        const wantsFullSolution = FULL_SOLUTION_PATTERN.test(prompt);
        if (wantsFullSolution) {
            return {
                blockedReason: 'I can help step by step, explain mistakes, and show a tiny example, but I cannot provide the full solution for this exercise.',
                warnings: normalizeWarnings(warnings),
                sanitizedRequest
            };
        }

        return {
            warnings: normalizeWarnings(warnings),
            sanitizedRequest
        };
    }

    private buildSystemPrompt(): string {
        return [
            'You are an educational coding assistant inside a beginner-friendly coding platform.',
            'Your job is to help the student learn, not to replace their thinking.',
            'You must stay within the current exercise context only.',
            'Never provide a full solution, completed final code, or a full answer that can be copied directly.',
            'You may provide a tiny partial example of at most 8 lines if it helps explain one small step.',
            'Focus on explaining structure, mistakes, and the next useful action.',
            'If there are validation errors, prioritize them.',
            'If the student asks for unsafe help or secrets, refuse and remind them not to share secrets.',
            'Return strict JSON with fields: summary, nextStep, warnings, smallExample, safeUsageNote.',
            `Always include safeUsageNote and remind the student: ${DEFAULT_SAFE_USAGE_NOTE}`
        ].join(' ');
    }

    private buildUserPrompt(request: AiLevelHelpRequest): string {
        const actionGuidance: Record<AiAssistantAction, string> = {
            explain_task: 'Explain the task in simpler words, clarify the goal, and identify what the student should focus on first.',
            next_step: 'Look at the current code and validation state, then suggest the best next step without solving the entire task.',
            explain_error: 'Explain the most important current error and how the student can fix it themselves.',
            tiny_example: 'Provide only a tiny partial example that illustrates one idea, never a full solution.'
        };

        const payload = {
            action: request.action,
            actionGuidance: actionGuidance[request.action],
            context: {
                courseTitle: request.courseTitle || null,
                levelId: request.levelId,
                subLevelId: request.subLevelId,
                selectedLanguage: request.selectedLanguage,
                taskText: request.taskText,
                userPrompt: request.userPrompt || null
            },
            code: request.code,
            validation: request.validation
        };

        return JSON.stringify(payload, null, 2);
    }

    async generateLevelHelp(request: AiLevelHelpRequest): Promise<AiLevelHelpResponse> {
        const policy = this.applyPolicy(request);

        if (policy.blockedReason) {
            return {
                success: true,
                data: {
                    summary: 'I can still help you learn this task, but only in a guided way.',
                    warnings: policy.warnings,
                    safeUsageNote: DEFAULT_SAFE_USAGE_NOTE,
                    blockedReason: policy.blockedReason
                }
            };
        }

        if (!this.openai) {
            throw new Error('OpenAI API key is not configured. Please set OPENAI_API_KEY environment variable.');
        }

        try {
            const response = await this.openai.chat.completions.create({
                model: 'gpt-4o-mini',
                response_format: { type: 'json_object' },
                temperature: 0.3,
                max_tokens: 700,
                messages: [
                    {
                        role: 'system',
                        content: this.buildSystemPrompt()
                    },
                    {
                        role: 'user',
                        content: this.buildUserPrompt(policy.sanitizedRequest)
                    }
                ]
            });

            const content = response.choices[0]?.message?.content;
            const parsed = parseJsonResponse(content);
            const summary = sanitizeExplanationText(parsed.summary, 500)
                || 'Here is a guided explanation based on your current task and code.';

            const nextStep = sanitizeExplanationText(parsed.nextStep, 320);

            const warnings = normalizeWarnings([
                ...policy.warnings,
                ...(Array.isArray(parsed.warnings)
                    ? parsed.warnings.filter((warning): warning is string => typeof warning === 'string')
                    : [])
            ]);

            const safeUsageNote = typeof parsed.safeUsageNote === 'string' && parsed.safeUsageNote.trim().length > 0
                ? parsed.safeUsageNote.trim()
                : DEFAULT_SAFE_USAGE_NOTE;

            const smallExample = normalizeSmallExample(parsed.smallExample);
            const allWarnings = [...warnings];
            if (parsed.smallExample && !smallExample) {
                allWarnings.push('The assistant tried to return an example that was too complete, so it was removed.');
            }

            if (looksLikeFullSolution([summary, nextStep, smallExample])) {
                return {
                    success: true,
                    data: {
                        summary: 'I can guide you, explain the task, and suggest the next step, but I cannot return a ready-to-copy solution.',
                        nextStep: 'Ask for a smaller hint, an explanation of one error, or a tiny example focused on a single concept.',
                        warnings: normalizeWarnings([
                            ...allWarnings,
                            'A too-complete answer was blocked to keep the help educational.'
                        ]),
                        safeUsageNote
                    }
                };
            }

            return {
                success: true,
                data: {
                    summary,
                    nextStep,
                    warnings: allWarnings.length ? normalizeWarnings(allWarnings) : undefined,
                    smallExample,
                    safeUsageNote
                }
            };
        } catch (error: any) {
            console.error('[AiAssistantService] AI request error:', error);
            throw new Error(formatOpenAIError(error));
        }
    }
}
