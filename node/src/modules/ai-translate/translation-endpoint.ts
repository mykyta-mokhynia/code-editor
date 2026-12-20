// Server functions
import { app, jsonParser } from "../../server";

// Database functions
import { pool } from "../../db";

// Translation service
import { TranslationService, getLanguageCode, getLanguageName } from "./translation-service";
import { translateStrokesSegments } from "./code-translator";
import { CodingLanguages } from "../../models/enums/coding-languages.enum";

// Errors
import { ApiError } from "../../utils/api-error";

const translationService = new TranslationService();

/**
 * Translates sub-level content from provided text (for unsaved sub-levels)
 * POST /api/ai-translate/sub-level-text
 * 
 * Body: {
 *   title: string,
 *   content: string,
 *   task: string (optional),
 *   sourceLangId: number,
 *   targetLangId: number
 * }
 */
app.post('/api/ai-translate/sub-level-text', jsonParser, async (req: any, res: any, next: any) => {
    const { title, content, task, sourceLangId, targetLangId } = req.body;

    if (!Number.isFinite(sourceLangId) || sourceLangId <= 0) {
        return next(ApiError.badRequest('sourceLangId is required and must be > 0'));
    }

    if (!Number.isFinite(targetLangId) || targetLangId <= 0) {
        return next(ApiError.badRequest('targetLangId is required and must be > 0'));
    }

    if (sourceLangId === targetLangId) {
        return next(ApiError.badRequest('sourceLangId and targetLangId must be different'));
    }

    if (!translationService.isAvailable()) {
        return next(ApiError.internal('AI translation service is not available. Please configure OPENAI_API_KEY.'));
    }

    try {
        // Translate title, content, and task
        const textsToTranslate: string[] = [];
        if (title) textsToTranslate.push(title);
        if (content) textsToTranslate.push(content);
        if (task) textsToTranslate.push(task);

        if (textsToTranslate.length === 0) {
            return res.status(200).json({
                success: true,
                message: 'No content to translate',
                data: {
                    title: '',
                    content: '',
                    task: ''
                }
            });
        }

        const translatedTexts = await translationService.translateBatch(
            textsToTranslate,
            sourceLangId,
            targetLangId
        );

        const translatedTitle = title ? translatedTexts[0] : '';
        const translatedContent = content ? translatedTexts[1] : '';
        const translatedTask = task ? translatedTexts[2] : '';

        res.status(200).json({
            success: true,
            message: 'Sub-level translated successfully',
            data: {
                title: translatedTitle,
                content: translatedContent,
                task: translatedTask
            }
        });

    } catch (error: any) {
        console.error('[api/ai-translate/sub-level-text] failed:', error);
        const errorMessage = error.message || 'Error translating sub-level';
        
        if (errorMessage.includes('quota') || errorMessage.includes('rate limit')) {
            return next(ApiError.internal(errorMessage));
        }
        
        next(ApiError.internal(errorMessage));
    }
});

/**
 * Translates course content (title and description) from provided text
 * POST /api/ai-translate/course-text
 * 
 * Body: {
 *   title: string,
 *   description: string,
 *   sourceLangId: number,
 *   targetLangId: number
 * }
 */
app.post('/api/ai-translate/course-text', jsonParser, async (req: any, res: any, next: any) => {
    const { title, description, sourceLangId, targetLangId } = req.body;

    if (!Number.isFinite(sourceLangId) || sourceLangId <= 0) {
        return next(ApiError.badRequest('sourceLangId is required and must be > 0'));
    }

    if (!Number.isFinite(targetLangId) || targetLangId <= 0) {
        return next(ApiError.badRequest('targetLangId is required and must be > 0'));
    }

    if (sourceLangId === targetLangId) {
        return next(ApiError.badRequest('sourceLangId and targetLangId must be different'));
    }

    if (!translationService.isAvailable()) {
        return next(ApiError.internal('AI translation service is not available. Please configure OPENAI_API_KEY.'));
    }

    try {
        // Translate title and description
        const textsToTranslate: string[] = [];
        if (title) textsToTranslate.push(title);
        if (description) textsToTranslate.push(description);

        if (textsToTranslate.length === 0) {
            return res.status(200).json({
                success: true,
                message: 'No content to translate',
                data: {
                    title: '',
                    description: ''
                }
            });
        }

        const translatedTexts = await translationService.translateBatch(
            textsToTranslate,
            sourceLangId,
            targetLangId
        );

        const translatedTitle = title ? translatedTexts[0] : '';
        const translatedDescription = description ? translatedTexts[1] : '';

        res.status(200).json({
            success: true,
            message: 'Course translated successfully',
            data: {
                title: translatedTitle,
                description: translatedDescription
            }
        });

    } catch (error: any) {
        console.error('[api/ai-translate/course-text] failed:', error);
        const errorMessage = error.message || 'Error translating course';
        
        if (errorMessage.includes('quota') || errorMessage.includes('rate limit')) {
            return next(ApiError.internal(errorMessage));
        }
        
        next(ApiError.internal(errorMessage));
    }
});

/**
 * Translates section structure (section, levels, sub-levels titles)
 * POST /api/ai-translate/section-structure
 * 
 * Body: {
 *   texts: string[],
 *   sourceLangId: number,
 *   targetLangId: number
 * }
 */
app.post('/api/ai-translate/section-structure', jsonParser, async (req: any, res: any, next: any) => {
    const { texts, sourceLangId, targetLangId } = req.body;

    if (!Array.isArray(texts)) {
        return next(ApiError.badRequest('texts is required and must be an array'));
    }

    if (!Number.isFinite(sourceLangId) || sourceLangId <= 0) {
        return next(ApiError.badRequest('sourceLangId is required and must be > 0'));
    }

    if (!Number.isFinite(targetLangId) || targetLangId <= 0) {
        return next(ApiError.badRequest('targetLangId is required and must be > 0'));
    }

    if (sourceLangId === targetLangId) {
        return next(ApiError.badRequest('sourceLangId and targetLangId must be different'));
    }

    if (!translationService.isAvailable()) {
        return next(ApiError.internal('AI translation service is not available. Please configure OPENAI_API_KEY.'));
    }

    try {
        if (texts.length === 0) {
            return res.status(200).json({
                success: true,
                message: 'No content to translate',
                data: {
                    translations: []
                }
            });
        }

        const translatedTexts = await translationService.translateBatch(
            texts,
            sourceLangId,
            targetLangId
        );

        res.status(200).json({
            success: true,
            message: 'Section structure translated successfully',
            data: {
                translations: translatedTexts
            }
        });

    } catch (error: any) {
        console.error('[api/ai-translate/section-structure] failed:', error);
        const errorMessage = error.message || 'Error translating section structure';
        
        if (errorMessage.includes('quota') || errorMessage.includes('rate limit')) {
            return next(ApiError.internal(errorMessage));
        }
        
        next(ApiError.internal(errorMessage));
    }
});

/**
 * Translates code segments from strokes array
 * POST /api/ai-translate/code-strokes
 * 
 * Body: {
 *   strokes: Array<any>,
 *   codingLangId: number (1=HTML, 2=CSS, 3=JS),
 *   sourceLangId: number,
 *   targetLangId: number
 * }
 */
app.post('/api/ai-translate/code-strokes', jsonParser, async (req: any, res: any, next: any) => {
    const { strokes, codingLangId, sourceLangId, targetLangId } = req.body;

    if (!Array.isArray(strokes)) {
        return next(ApiError.badRequest('strokes is required and must be an array'));
    }

    if (!Number.isFinite(codingLangId) || codingLangId <= 0) {
        return next(ApiError.badRequest('codingLangId is required and must be > 0'));
    }

    if (!Number.isFinite(sourceLangId) || sourceLangId <= 0) {
        return next(ApiError.badRequest('sourceLangId is required and must be > 0'));
    }

    if (!Number.isFinite(targetLangId) || targetLangId <= 0) {
        return next(ApiError.badRequest('targetLangId is required and must be > 0'));
    }

    if (sourceLangId === targetLangId) {
        return next(ApiError.badRequest('sourceLangId and targetLangId must be different'));
    }

    if (!translationService.isAvailable()) {
        return next(ApiError.internal('AI translation service is not available. Please configure OPENAI_API_KEY.'));
    }

    try {
        const translatedStrokes = await translateStrokesSegments(
            strokes,
            codingLangId,
            sourceLangId,
            targetLangId,
            translationService
        );

        res.status(200).json({
            success: true,
            message: 'Code strokes translated successfully',
            data: {
                strokes: translatedStrokes
            }
        });

    } catch (error: any) {
        console.error('[api/ai-translate/code-strokes] failed:', error);
        const errorMessage = error.message || 'Error translating code strokes';
        next(ApiError.internal(errorMessage));
    }
});
