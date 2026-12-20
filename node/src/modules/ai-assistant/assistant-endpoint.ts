import { app, jsonParser } from "../../server";
import { ApiError } from "../../utils/api-error";
import {
    AiAssistantAction,
    AiAssistantService,
    AiLevelHelpRequest
} from "./assistant-service";

const assistantService = new AiAssistantService();
const VALID_ACTIONS: AiAssistantAction[] = ['explain_task', 'next_step', 'explain_error', 'tiny_example'];

function isValidAction(value: unknown): value is AiAssistantAction {
    return typeof value === 'string' && VALID_ACTIONS.includes(value as AiAssistantAction);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

app.post('/api/ai-assistant/level-help', jsonParser, async (req: any, res: any, next: any) => {
    const body = req.body as Partial<AiLevelHelpRequest> | undefined;

    if (!isPlainObject(body)) {
        return next(ApiError.badRequest('Request body must be an object'));
    }

    if (!isValidAction(body.action)) {
        return next(ApiError.badRequest('action is required and must be a supported AI assistant action'));
    }

    if (!Number.isFinite(body.selectedLanguage) || Number(body.selectedLanguage) <= 0) {
        return next(ApiError.badRequest('selectedLanguage is required and must be > 0'));
    }

    if (!isPlainObject(body.code)) {
        return next(ApiError.badRequest('code is required and must be an object'));
    }

    if (body.userPrompt !== undefined && typeof body.userPrompt !== 'string') {
        return next(ApiError.badRequest('userPrompt must be a string when provided'));
    }

    if (body.taskText !== undefined && body.taskText !== null && typeof body.taskText !== 'string') {
        return next(ApiError.badRequest('taskText must be a string or null when provided'));
    }

    if (body.validation !== undefined && body.validation !== null) {
        if (!isPlainObject(body.validation) || !Array.isArray(body.validation['errors'])) {
            return next(ApiError.badRequest('validation must include an errors array when provided'));
        }
    }

    if (!assistantService.isAvailable()) {
        return next(ApiError.internal('AI assistant service is not available. Please configure OPENAI_API_KEY.'));
    }

    try {
        const response = await assistantService.generateLevelHelp({
            levelId: typeof body.levelId === 'number' ? body.levelId : null,
            subLevelId: typeof body.subLevelId === 'number' ? body.subLevelId : null,
            courseTitle: typeof body.courseTitle === 'string' ? body.courseTitle : null,
            selectedLanguage: Number(body.selectedLanguage),
            taskText: typeof body.taskText === 'string' ? body.taskText : null,
            userPrompt: typeof body.userPrompt === 'string' ? body.userPrompt : undefined,
            action: body.action,
            code: {
                html: typeof body.code['html'] === 'string' ? body.code['html'] : '',
                css: typeof body.code['css'] === 'string' ? body.code['css'] : '',
                js: typeof body.code['js'] === 'string' ? body.code['js'] : ''
            },
            validation: body.validation && isPlainObject(body.validation) ? {
                passed: Boolean(body.validation['passed']),
                errors: Array.isArray(body.validation['errors'])
                    ? body.validation['errors']
                        .filter(isPlainObject)
                        .map(error => ({
                            type: typeof error['type'] === 'string' ? error['type'] : 'hint',
                            category: typeof error['category'] === 'string' ? error['category'] : undefined,
                            text: typeof error['text'] === 'string' ? error['text'] : '',
                            hint: typeof error['hint'] === 'string' ? error['hint'] : undefined,
                            strokeNum: typeof error['strokeNum'] === 'number' ? error['strokeNum'] : null
                        }))
                    : []
            } : null
        });

        res.status(200).json(response);
    } catch (error: any) {
        console.error('[api/ai-assistant/level-help] failed:', error);
        next(ApiError.internal(error.message || 'Error getting AI assistant help'));
    }
});
