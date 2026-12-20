import { TranslationService } from './translation-service';

/**
 * Represents a translatable text segment in code
 */
export interface TextSegment {
    id: string;              // Unique identifier: "segment-0", "segment-1", etc.
    type: 'string' | 'comment' | 'html_text';
    original: string;        // Original text to translate
    strokeIndex?: number;    // Index in strokes array (if applicable)
    strokeId?: number;       // ID of stroke (if applicable)
    quoteType?: string;      // For strings: 'single', 'double', 'backtick'
    position?: {             // Position in code string (if working with raw code)
        start: number;
        end: number;
    };
}

/**
 * Response from translation with translated segments
 */
export interface TranslatedSegments {
    segments: Array<{
        id: string;
        translated: string;
    }>;
}

/**
 * Extracts translatable text segments from strokes array
 * Works with the actual stroke structure from the editor
 */
export function extractSegmentsFromStrokes(
    strokes: any[],
    codingLangId: number
): TextSegment[] {
    const segments: TextSegment[] = [];
    let segmentCounter = 0;

    if (!Array.isArray(strokes) || strokes.length === 0) {
        return segments;
    }

    // Map codingLangId to language type
    const language = codingLangId === 1 ? 'html' : codingLangId === 2 ? 'css' : 'javascript';

    for (let i = 0; i < strokes.length; i++) {
        const stroke = strokes[i];
        if (!stroke) {
            continue;
        }
        
        // Check if stroke has text property
        if (!stroke.text || typeof stroke.text !== 'string' || stroke.text.trim().length === 0) {
            continue;
        }

        const text = stroke.text;
        const strokeId = stroke.id;
        const strokeType = stroke.type;

        // Handle TEXT type strokes (type=3) - these are pure text nodes that should be translated
        if (strokeType === 3) {
            const trimmedText = text.trim();
            // Skip if empty, whitespace only, or looks like code
            if (trimmedText.length > 0 && 
                !/^[\s\n\r]*$/.test(trimmedText) && 
                !trimmedText.includes('{') && 
                !trimmedText.includes('}') &&
                !/^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(trimmedText)) { // Skip single identifiers
                // For TEXT strokes, we translate the trimmed text but need to preserve original whitespace
                // Store the full text bounds for replacement
                segments.push({
                    id: `segment-${segmentCounter++}`,
                    type: language === 'html' ? 'html_text' : 'string',
                    original: trimmedText, // Translate trimmed version
                    strokeIndex: i,
                    strokeId: strokeId,
                    position: {
                        start: 0,
                        end: text.length // Full text length for replacement
                    }
                });
                continue; // Skip further processing for TEXT type strokes
            }
        }

        if (language === 'html') {
            // Extract text between tags: >text<
            // Match text content between > and <, but not inside attributes
            const textBetweenTags = />([^<]+)</g;
            let match;
            const lastIndex = { value: 0 }; // Track last index to avoid infinite loops
            
            while ((match = textBetweenTags.exec(text)) !== null) {
                // Avoid infinite loop with global regex
                if (match.index === lastIndex.value && match[0] === '') {
                    break;
                }
                lastIndex.value = match.index;
                
                let content = match[1];
                
                // Skip if it's part of an attribute (check if there's = before >)
                const beforeMatch = text.substring(Math.max(0, match.index - 100), match.index);
                const lastEquals = beforeMatch.lastIndexOf('=');
                const lastGreater = beforeMatch.lastIndexOf('>');
                if (lastEquals > lastGreater && lastEquals > -1) {
                    // This is likely inside an attribute, skip
                    continue;
                }
                
                content = content.trim();
                // Skip if empty, whitespace only, or contains code-like syntax
                if (content.length > 0 && 
                    !/^[\s\n\r]*$/.test(content) && 
                    !content.includes('{') && 
                    !content.includes('}') &&
                    !content.startsWith('<!--') &&
                    !/^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(content)) { // Skip single identifiers
                    segments.push({
                        id: `segment-${segmentCounter++}`,
                        type: 'html_text',
                        original: content,
                        strokeIndex: i,
                        strokeId: strokeId,
                        position: {
                            start: match.index + 1,
                            end: match.index + match[0].length - 1
                        }
                    });
                }
            }

            // Extract HTML comments
            const htmlCommentRegex = /<!--([\s\S]*?)-->/g;
            let commentMatch;
            while ((commentMatch = htmlCommentRegex.exec(text)) !== null) {
                const comment = commentMatch[1].trim();
                if (comment.length > 0) {
                    segments.push({
                        id: `segment-${segmentCounter++}`,
                        type: 'comment',
                        original: comment,
                        strokeIndex: i,
                        strokeId: strokeId,
                        position: {
                            start: commentMatch.index + 4,
                            end: commentMatch.index + commentMatch[0].length - 3
                        }
                    });
                }
            }
        } else if (language === 'javascript') {
            // Extract string literals (only UI strings, not code identifiers)
            // Double quotes - handle escaped quotes
            const doubleQuoteRegex = /"((?:\\.|[^"\\])*)"/g;
            let match;
            while ((match = doubleQuoteRegex.exec(text)) !== null) {
                const content = match[1];
                // Skip if looks like code identifier, is very short, or contains only code
                if (content.length > 2 && 
                    !/^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(content) &&
                    !/^(var|let|const|function|class|if|for|while|return|import|export)\s/.test(content.trim())) {
                    segments.push({
                        id: `segment-${segmentCounter++}`,
                        type: 'string',
                        original: content,
                        strokeIndex: i,
                        strokeId: strokeId,
                        quoteType: 'double',
                        position: {
                            start: match.index + 1,
                            end: match.index + match[0].length - 1
                        }
                    });
                }
            }

            // Single quotes - handle escaped quotes
            const singleQuoteRegex = /'((?:\\.|[^'\\])*)'/g;
            while ((match = singleQuoteRegex.exec(text)) !== null) {
                const content = match[1];
                if (content.length > 2 && 
                    !/^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(content) &&
                    !/^(var|let|const|function|class|if|for|while|return|import|export)\s/.test(content.trim())) {
                    segments.push({
                        id: `segment-${segmentCounter++}`,
                        type: 'string',
                        original: content,
                        strokeIndex: i,
                        strokeId: strokeId,
                        quoteType: 'single',
                        position: {
                            start: match.index + 1,
                            end: match.index + match[0].length - 1
                        }
                    });
                }
            }

            // Template literals (backticks) - simplified, no ${} interpolation for now
            const templateRegex = /`((?:\\.|[^`\\])*)`/g;
            while ((match = templateRegex.exec(text)) !== null) {
                const content = match[1];
                // Skip if contains ${} interpolation (too complex to translate safely)
                if (!content.includes('${') && content.length > 2 && 
                    !/^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(content)) {
                    segments.push({
                        id: `segment-${segmentCounter++}`,
                        type: 'string',
                        original: content,
                        strokeIndex: i,
                        strokeId: strokeId,
                        quoteType: 'backtick',
                        position: {
                            start: match.index + 1,
                            end: match.index + match[0].length - 1
                        }
                    });
                }
            }

            // Extract comments
            // Single-line comments
            const singleLineCommentRegex = /\/\/(.*)$/gm;
            while ((match = singleLineCommentRegex.exec(text)) !== null) {
                const comment = match[1].trim();
                if (comment.length > 0) {
                    segments.push({
                        id: `segment-${segmentCounter++}`,
                        type: 'comment',
                        original: comment,
                        strokeIndex: i,
                        strokeId: strokeId,
                        position: {
                            start: match.index + 2,
                            end: match.index + match[0].length
                        }
                    });
                }
            }

            // Multi-line comments
            const multiLineCommentRegex = /\/\*([\s\S]*?)\*\//g;
            while ((match = multiLineCommentRegex.exec(text)) !== null) {
                const comment = match[1].trim();
                if (comment.length > 0) {
                    segments.push({
                        id: `segment-${segmentCounter++}`,
                        type: 'comment',
                        original: comment,
                        strokeIndex: i,
                        strokeId: strokeId,
                        position: {
                            start: match.index + 2,
                            end: match.index + match[0].length - 2
                        }
                    });
                }
            }
        } else if (language === 'css') {
            // Extract CSS comments
            const cssCommentRegex = /\/\*([\s\S]*?)\*\//g;
            let match;
            while ((match = cssCommentRegex.exec(text)) !== null) {
                const comment = match[1].trim();
                if (comment.length > 0) {
                    segments.push({
                        id: `segment-${segmentCounter++}`,
                        type: 'comment',
                        original: comment,
                        strokeIndex: i,
                        strokeId: strokeId,
                        position: {
                            start: match.index + 2,
                            end: match.index + match[0].length - 2
                        }
                    });
                }
            }

            // Extract string values in CSS (e.g., content: "Hello")
            const cssStringRegex = /:\s*["']([^"']+)["']/g;
            while ((match = cssStringRegex.exec(text)) !== null) {
                const content = match[1];
                if (content.length > 0) {
                    segments.push({
                        id: `segment-${segmentCounter++}`,
                        type: 'string',
                        original: content,
                        strokeIndex: i,
                        strokeId: strokeId,
                        quoteType: match[0].includes('"') ? 'double' : 'single',
                        position: {
                            start: match.index + match[0].indexOf('"') + 1,
                            end: match.index + match[0].lastIndexOf('"')
                        }
                    });
                }
            }
        }
    }

    return segments;
}

/**
 * Applies translated segments back to strokes
 */
export function applyTranslatedSegmentsToStrokes(
    strokes: any[],
    segments: TextSegment[],
    translatedSegments: TranslatedSegments
): any[] {
    // Create a map of translated segments
    const translationMap = new Map<string, string>();
    translatedSegments.segments.forEach(item => {
        translationMap.set(item.id, item.translated);
    });

    // Group segments by stroke index
    const segmentsByStroke = new Map<number, TextSegment[]>();
    segments.forEach(segment => {
        if (segment.strokeIndex !== undefined) {
            if (!segmentsByStroke.has(segment.strokeIndex)) {
                segmentsByStroke.set(segment.strokeIndex, []);
            }
            segmentsByStroke.get(segment.strokeIndex)!.push(segment);
        }
    });

    // Apply translations to strokes
    const translatedStrokes = strokes.map((stroke, index) => {
        const strokeSegments = segmentsByStroke.get(index);
        if (!strokeSegments || strokeSegments.length === 0) {
            return { ...stroke };
        }

        let translatedText = stroke.text;
        let wasTranslated = false;
        
        // Sort segments by position (descending) to replace from end to start
        const sortedSegments = [...strokeSegments].sort((a, b) => {
            const aPos = a.position?.end || 0;
            const bPos = b.position?.end || 0;
            return bPos - aPos;
        });

        // Replace each segment in the text (from end to start to preserve positions)
        for (const segment of sortedSegments) {
            const translated = translationMap.get(segment.id);
            if (!translated) {
                continue;
            }

            wasTranslated = true;

            // For TEXT type strokes (type=3), replace the entire text
            // We translate the trimmed text, so we need to preserve leading/trailing whitespace
            if (stroke.type === 3 && segment.position && segment.position.start === 0) {
                const originalText = stroke.text;
                const trimmedOriginal = originalText.trim();
                const leadingWhitespace = originalText.substring(0, originalText.indexOf(trimmedOriginal));
                const trailingWhitespace = originalText.substring(originalText.indexOf(trimmedOriginal) + trimmedOriginal.length);
                
                // Preserve whitespace and apply translation
                translatedText = leadingWhitespace + translated + trailingWhitespace;
                break; // Only one segment per TEXT stroke
            }

            // For other segments, use position-based replacement
            if (!segment.position) {
                continue;
            }

            // Preserve quotes for strings
            let replacementText = translated;
            if (segment.type === 'string' && segment.quoteType) {
                const quote = segment.quoteType === 'single' ? "'" : segment.quoteType === 'double' ? '"' : '`';
                // Check original text to see if it had quotes
                const originalWithQuotes = stroke.text.substring(
                    segment.position.start - 1,
                    segment.position.end + 1
                );
                if (originalWithQuotes.startsWith(quote) && originalWithQuotes.endsWith(quote)) {
                    // Keep the quotes, just replace content
                    replacementText = translated;
                }
            }

            const before = translatedText.substring(0, segment.position.start);
            const after = translatedText.substring(segment.position.end);
            translatedText = before + replacementText + after;
        }

        return {
            ...stroke,
            text: translatedText
        };
    });

    return translatedStrokes;
}

/**
 * Translates code segments from strokes
 */
export async function translateStrokesSegments(
    strokes: any[],
    codingLangId: number,
    sourceLangId: number,
    targetLangId: number,
    translationService: TranslationService
): Promise<any[]> {
    if (!Array.isArray(strokes) || strokes.length === 0) {
        return strokes;
    }
    
    // Extract segments
    const segments = extractSegmentsFromStrokes(strokes, codingLangId);
    
    if (segments.length === 0) {
        return strokes; // Nothing to translate
    }

    // Prepare segments for AI translation
    const segmentTexts = segments.map(seg => ({
        id: seg.id,
        text: seg.original
    }));

    try {
        // Use batch translation with special prompt for code segments
        const texts = segmentTexts.map(seg => seg.text);
        
        // Create a custom batch translation that understands these are code segments
        const sourceLangName = sourceLangId === 1 ? 'English' : 'French';
        const targetLangName = targetLangId === 1 ? 'English' : 'French';
        
        // Use batch translation with improved prompt
        // The batch translation already handles multiple texts well
        const translatedTexts = await translationService.translateBatch(texts, sourceLangId, targetLangId);
        
        const translatedSegments: TranslatedSegments = {
            segments: segmentTexts.map((seg, idx) => ({
                id: seg.id,
                translated: translatedTexts[idx] || seg.text
            }))
        };

        // Apply translations back to strokes
        return applyTranslatedSegmentsToStrokes(strokes, segments, translatedSegments);
    } catch (error) {
        console.error('[translateStrokesSegments] Error:', error);
        return strokes; // Return original on error
    }
}
