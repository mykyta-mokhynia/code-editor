import { ValidationError, RuleConfig } from '../validation-types';
import { StrokeRuleRunner, StrokeCompareContext } from './stroke-rule-runner';

export class StrokeCompareService {
    static validate(
        userStrokes: any[],
        correctStrokes: any[],
        config: RuleConfig
    ): ValidationError[] {
        if (!config.enabled) return [];

        const errors: ValidationError[] = [];
        const ctx: StrokeCompareContext = {
            ignoreWhitespace: config.params?.ignoreWhitespace !== false,
            caseSensitive: config.params?.caseSensitive === true,
            severity: config.severity,
            enableIntent: config.params?.enableIntent === true,
            enableStyle: config.params?.enableStyle === true,
            allUserStrokes: userStrokes,
            allowPunctuationVariance: config.params?.allowPunctuationVariance === true
        };


        let u = 0;
        let c = 0;

        while (u < userStrokes.length || c < correctStrokes.length) {
            const user = userStrokes[u];
            const correct = correctStrokes[c];

            if (user && correct) {
                let bestK = -1;
                let bestRes = { aligned: false, silenced: false };
                let bestJoined = '';

                // Try joining k user strokes (k=1 to 5)
                let currentJoined = '';
                for (let k = 0; k < 5 && u + k < userStrokes.length; k++) {
                    const nextText = userStrokes[u + k].text || '';
                    currentJoined += (k === 0 ? nextText : ' ' + nextText); // Simplified join

                    // We also try without space
                    const joinedNoSpace = currentJoined.replace(/\s+/g, '');

                    const resWithSpace = this.checkAlignment(currentJoined, correct.text, ctx);
                    const resNoSpace = this.checkAlignment(joinedNoSpace, correct.text, ctx);

                    const bestForThisK = resWithSpace.silenced ? resWithSpace : (resNoSpace.silenced ? resNoSpace : (resWithSpace.aligned ? resWithSpace : resNoSpace));

                    if (bestForThisK.aligned) {
                        bestK = k;
                        bestRes = bestForThisK;
                        bestJoined = bestForThisK === resNoSpace ? joinedNoSpace : currentJoined;
                        if (bestRes.silenced) break; // Perfect match found
                    }
                }

                if (bestK !== -1) {
                    const mergedUser = {
                        ...user,
                        text: bestJoined,
                        mergedIds: userStrokes.slice(u, u + bestK + 1).map(s => s.id),
                        isPlaceholderMatch: bestRes.silenced
                    };
                    StrokeRuleRunner.run(mergedUser, correct, ctx, errors, u);
                    u += (bestK + 1);
                    c++;
                    continue;
                }

                // fallback: check one-to-many
                let joinedCorrect = '';
                let bestCJoin = -1;
                for (let k = 1; k < 5 && c + k < correctStrokes.length; k++) {
                    joinedCorrect += (k === 1 ? correct.text + ' ' + correctStrokes[c + k].text : ' ' + correctStrokes[c + k].text);
                    const res = this.checkAlignment(user.text, joinedCorrect, ctx);
                    if (res.aligned) {
                        bestCJoin = k;
                        const mergedCorrect = { ...correct, text: joinedCorrect };
                        const userWithMeta = { ...user, isPlaceholderMatch: res.silenced };
                        StrokeRuleRunner.run(userWithMeta, mergedCorrect, ctx, errors, u);
                        u++;
                        c += (bestCJoin + 1);
                        break;
                    }
                }
                if (bestCJoin !== -1) continue;
            }

            // 4. Default to standard comparison
            StrokeRuleRunner.run(user, correct, ctx, errors, u);
            if (user) u++;
            if (correct) c++;
        }

        return errors;
    }

    private static normalize(text: string, ctx: StrokeCompareContext, aggressive: boolean = false): string {
        let res = (text || '').trim();
        // Special case: "text" is a common temporary filler in the editor
        if (res.toLowerCase() === 'text') {
            return 'TEXT_PLACEHOLDER';
        }

        if (aggressive) {
            // Strip ALL whitespace for alignment matching
            res = res.replace(/\s+/g, '');
        } else if (ctx.ignoreWhitespace) {
            res = res.replace(/\s+/g, ' ').trim();
        }
        if (!ctx.caseSensitive) res = res.toLowerCase();

        if (ctx.allowPunctuationVariance) {
            res = res.replace(/['"]/g, '"'); // Normalize quotes
            res = res.replace(/[.,!?]/g, ''); // Remove basic punctuation
        }
        return res;
    }

    private static checkAlignment(userJoined: string, correctText: string, ctx: StrokeCompareContext): { aligned: boolean, silenced: boolean } {
        const normalize = (val: string) => {
            let res = val;
            if (ctx.ignoreWhitespace) res = res.replace(/\s+/g, '');
            if (!ctx.caseSensitive) res = res.toLowerCase();
            if (ctx.allowPunctuationVariance) {
                res = res.replace(/['"]/g, '"').replace(/[.,!?]/g, '');
            }
            return res;
        };

        // 1. Structural Check
        const correctTags = (correctText.match(/<[a-z0-9\-]+|<\/[a-z0-9\-]+>/gi) || []).map(t => t.toLowerCase());
        const userTags = (userJoined.match(/<[a-z0-9\-]+|<\/[a-z0-9\-]+>/gi) || []).map(t => t.toLowerCase());
        const hasTags = correctTags.length > 0;
        const tagsMatch = hasTags && correctTags.length === userTags.length && correctTags.every((t, i) => t === userTags[i]);

        const correctBraces = correctText.match(/[{}[\]]/g) || [];
        const userBraces = userJoined.match(/[{}[\]]/g) || [];
        const hasBraces = correctBraces.length > 0;
        const bracesMatch = hasBraces && correctBraces.length === userBraces.length && correctBraces.every((b, i) => b === userBraces[i]);

        // 2. Exact match check
        if (normalize(correctText) === normalize(userJoined)) return { aligned: true, silenced: true };

        // 3. Placeholder match check
        const sourceWithWildcard = userJoined
            .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
            .replace(/text/gi, '.*');

        const targetForRegex = ctx.ignoreWhitespace ? correctText.replace(/\s+/g, '') : correctText;
        const sourceForRegex = ctx.ignoreWhitespace ? sourceWithWildcard.replace(/\\s\+/g, '').replace(/\s+/g, '') : sourceWithWildcard;

        const regex = new RegExp(`^${sourceForRegex}$`, ctx.caseSensitive ? '' : 'i');

        let targetFinal = targetForRegex;
        if (ctx.allowPunctuationVariance) {
            targetFinal = targetFinal.replace(/['"]/g, '"').replace(/[.,!?]/g, '');
            // Note: Regex itself might need adjustment if it contains punctuation, 
            // but usually "text" placeholder doesn't contain it.
        }

        if (regex.test(targetFinal)) {
            // If it matches via placeholder, and structure matches, it's a strong alignment
            if (tagsMatch || bracesMatch) return { aligned: true, silenced: true };
        }
        // 4. Structural alignment (for typos)
        if (tagsMatch || bracesMatch) return { aligned: true, silenced: false };

        return { aligned: false, silenced: false };
    }
}
