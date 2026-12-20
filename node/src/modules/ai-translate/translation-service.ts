import { Languages } from '../../models/enums/languages.enum';

// Import OpenAI - package should be installed via npm install openai
let OpenAI: any = null;
try {
    const openaiModule = require('openai');
    OpenAI = openaiModule.default || openaiModule;
} catch (error) {
    // OpenAI package not installed - will show warning in constructor
    console.warn('[TranslationService] OpenAI package not found. Please install: npm install openai');
}

/**
 * Maps language IDs to ISO 639-1 language codes for AI translation
 */
const LANGUAGE_CODE_MAP: Record<number, string> = {
    [Languages.ENGLISH]: 'en',
    [Languages.FRENCH]: 'fr',
};

/**
 * Gets the language code for a given language ID
 */
export function getLanguageCode(langId: number): string {
    const code = LANGUAGE_CODE_MAP[langId];
    if (!code) {
        throw new Error(`Unsupported language ID: ${langId}`);
    }
    return code;
}

/**
 * Gets the language name for a given language ID
 */
export function getLanguageName(langId: number): string {
    const names: Record<number, string> = {
        [Languages.ENGLISH]: 'English',
        [Languages.FRENCH]: 'French',
    };
    return names[langId] || `Language ${langId}`;
}

/**
 * Formats OpenAI API errors into user-friendly messages
 */
function formatOpenAIError(error: any): string {
    if (!error) {
        return 'Unknown translation error occurred';
    }

    // Check for specific error types
    if (error.code === 'insufficient_quota' || error.type === 'insufficient_quota') {
        return 'OpenAI API quota exceeded. Please check your billing and add credits to your OpenAI account.';
    }

    if (error.status === 429) {
        if (error.code === 'insufficient_quota') {
            return 'OpenAI API quota exceeded. Please add credits to your OpenAI account.';
        }
        return 'OpenAI API rate limit exceeded. Please try again in a few moments.';
    }

    if (error.status === 401) {
        return 'OpenAI API key is invalid. Please check your OPENAI_API_KEY configuration.';
    }

    if (error.status === 500 || error.status === 503) {
        return 'OpenAI API service is temporarily unavailable. Please try again later.';
    }

    // Return the error message if available, otherwise a generic message
    return error.message || `Translation failed: ${error.status || 'Unknown error'}`;
}

/**
 * AI Translation Service using OpenAI
 */
export class TranslationService {
    private openai: any = null;

    constructor() {
        this.initializeOpenAI();
    }

    private initializeOpenAI(): void {
        const apiKey = process.env.OPENAI_API_KEY;
        if (apiKey && OpenAI) {
            this.openai = new OpenAI({
                apiKey: apiKey,
            });
            console.log('[TranslationService] OpenAI initialized successfully');
        } else {
            if (!apiKey) {
                console.warn('[TranslationService] OPENAI_API_KEY not found in environment variables. AI translation will be disabled.');
                console.log('[TranslationService] Available env vars:', Object.keys(process.env).filter(k => k.includes('OPENAI')));
            }
            if (!OpenAI) {
                console.warn('[TranslationService] OpenAI package not installed. Please run: npm install openai');
            }
        }
    }

    /**
     * Checks if the translation service is available
     * Re-checks environment variable in case it was loaded after service initialization
     */
    isAvailable(): boolean {
        // Re-initialize if not available but API key might be present now
        if (!this.openai) {
            const apiKey = process.env.OPENAI_API_KEY;
            if (apiKey && OpenAI) {
                this.initializeOpenAI();
            }
        }
        return this.openai !== null;
    }

    /**
     * Translates text from source language to target language
     */
    async translateText(
        text: string,
        sourceLangId: number,
        targetLangId: number
    ): Promise<string> {
        if (!this.openai) {
            throw new Error('OpenAI API key is not configured. Please set OPENAI_API_KEY environment variable.');
        }

        if (!text || text.trim().length === 0) {
            return text;
        }

        const sourceLang = getLanguageCode(sourceLangId);
        const targetLang = getLanguageCode(targetLangId);
        const sourceLangName = getLanguageName(sourceLangId);
        const targetLangName = getLanguageName(targetLangId);

        try {
            const response = await this.openai.chat.completions.create({
                model: 'gpt-4o-mini', // Using a cost-effective model
                messages: [
                    {
                        role: 'system',
                        content: `You are a professional translator. Translate the following text from ${sourceLangName} to ${targetLangName}. 
                        Preserve the original formatting, HTML tags if present, and maintain the same tone and style. 
                        Only return the translated text without any additional explanations or comments.`
                    },
                    {
                        role: 'user',
                        content: text
                    }
                ],
                temperature: 0.3,
                max_tokens: 2000,
            });

            const translatedText = response.choices[0]?.message?.content?.trim() || text;
            return translatedText;
        } catch (error: any) {
            console.error('[TranslationService] Translation error:', error);
            const errorMessage = formatOpenAIError(error);
            throw new Error(errorMessage);
        }
    }

    /**
     * Translates multiple texts in batch
     */
    async translateBatch(
        texts: string[],
        sourceLangId: number,
        targetLangId: number
    ): Promise<string[]> {
        if (!this.openai) {
            throw new Error('OpenAI API key is not configured. Please set OPENAI_API_KEY environment variable.');
        }

        // Filter out empty texts
        const nonEmptyTexts = texts.filter(t => t && t.trim().length > 0);
        if (nonEmptyTexts.length === 0) {
            return texts;
        }

        const sourceLang = getLanguageCode(sourceLangId);
        const targetLang = getLanguageCode(targetLangId);
        const sourceLangName = getLanguageName(sourceLangId);
        const targetLangName = getLanguageName(targetLangId);

        try {
            // Combine all texts with separators
            const combinedText = nonEmptyTexts
                .map((text, index) => `[${index}] ${text}`)
                .join('\n\n---\n\n');

            const response = await this.openai.chat.completions.create({
                model: 'gpt-4o-mini',
                messages: [
                    {
                        role: 'system',
                        content: `You are a professional translator. Translate ONLY the text content from ${sourceLangName} to ${targetLangName}. 
                        Each text is marked with [index]. 
                        
                        CRITICAL RULES:
                        - Translate ONLY the text content provided
                        - Do NOT modify, add, or remove any characters except the text itself
                        - Do NOT translate code syntax, HTML tags, CSS selectors, JavaScript variables, functions, or any structural elements
                        - Preserve exact formatting and spacing
                        - If the text contains code-like syntax, translate only the human-readable parts
                        
                        Return the translations in the same format: [index] translated_text
                        Only return the translated texts without any additional explanations or comments.`
                    },
                    {
                        role: 'user',
                        content: combinedText
                    }
                ],
                temperature: 0.3,
                max_tokens: 4000,
            });

            const translatedCombined = response.choices[0]?.message?.content?.trim() || combinedText;
            
            // Parse the translated texts back
            const translatedTexts: string[] = [];
            const lines = translatedCombined.split('\n\n---\n\n');
            
            for (let i = 0; i < texts.length; i++) {
                if (!texts[i] || texts[i].trim().length === 0) {
                    translatedTexts.push(texts[i]);
                } else {
                    // Find the corresponding translated text
                    const match = lines.find((line: string) => line.trim().startsWith(`[${i}]`));
                    if (match) {
                        const translated = match.replace(`[${i}]`, '').trim();
                        translatedTexts.push(translated);
                    } else {
                        // Fallback: translate individually
                        translatedTexts.push(await this.translateText(texts[i], sourceLangId, targetLangId));
                    }
                }
            }

            return translatedTexts;
        } catch (error: any) {
            console.error('[TranslationService] Batch translation error:', error);
            const errorMessage = formatOpenAIError(error);
            
            // For quota/rate limit errors, don't fallback to individual translations
            // as they will likely fail too
            if (error.code === 'insufficient_quota' || error.status === 429) {
                throw new Error(errorMessage);
            }
            
            // Fallback to individual translations for other errors
            const results: string[] = [];
            for (const text of texts) {
                if (!text || text.trim().length === 0) {
                    results.push(text);
                } else {
                    try {
                        results.push(await this.translateText(text, sourceLangId, targetLangId));
                    } catch (err: any) {
                        console.error(`[TranslationService] Failed to translate text at index ${results.length}:`, err);
                        // If it's a quota/rate limit error, throw it instead of continuing
                        if (err?.code === 'insufficient_quota' || err?.status === 429) {
                            throw new Error(formatOpenAIError(err));
                        }
                        results.push(text); // Return original on error
                    }
                }
            }
            return results;
        }
    }
}

