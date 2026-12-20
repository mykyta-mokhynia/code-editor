// Server functions
import { app, jsonParser } from "../../server";

// Database functions
import { selectQuery } from "../../db";

// Errors
import { ApiError } from "../../utils/api-error";

// Tables
import { SubLevelTask } from "../../models/tables";

// Validation Pipeline
import { ValidationPipeline } from "./validation-pipeline";
import { ProjectType, RuleRegistry } from "./validation-types";

function parseJsonColumn<T = unknown>(value: any): T | null {
    if (value === null || value === undefined) {
        return null;
    }

    if (typeof value === 'string') {
        try {
            return JSON.parse(value) as T;
        } catch (error) {
            console.warn('[Validation] Failed to parse JSON column', error);
            return null;
        }
    }

    return value as T;
}

async function fetchSingleRow<T>(query: string, params: any[]): Promise<T | null> {
    const rows = await selectQuery(query, params) as any[];
    if (Array.isArray(rows) && rows.length > 0) {
        return rows[0] as T;
    }
    return null;
}

const pipeline = new ValidationPipeline();

// Endpoint: POST /validators/checkTask
app.post('/validators/checkTask', jsonParser, async (req: any, res: any, next: any) => {
    const taskId = Number(req.body.taskId);
    const userStrokes = req.body.userStrokes || [];

    if (!Number.isFinite(taskId) || taskId <= 0) {
        return next(ApiError.badRequest('taskId is required and must be > 0'));
    }

    try {
        const taskRow = await fetchSingleRow<SubLevelTask>(
            `SELECT * FROM sub_level_task WHERE id = ? LIMIT 1`,
            [taskId]
        );

        if (!taskRow) {
            return next(ApiError.notFound('Task not found'));
        }

        const correctStrokes = parseJsonColumn<any[]>(taskRow.correctStrokes) || [];
        const validationRules = parseJsonColumn<any>(taskRow.validationRules) || {};

        // Infer ProjectType if not provided
        let projectType = validationRules.projectType as ProjectType;
        if (!projectType) {
            switch (taskRow.codingLangId) {
                case 1: projectType = ProjectType.WEB_HTML; break;
                case 2: projectType = ProjectType.WEB_HTML_CSS; break;
                case 3: projectType = ProjectType.WEB_FULL; break;
                default: projectType = ProjectType.WEB_HTML;
            }
        }

        // Construct Rule Registry
        const registry: RuleRegistry = {
            'STROKE_COMPARE': {
                enabled: true,
                severity: 'error',
                params: {
                    ignoreWhitespace: validationRules.ignoreWhitespace !== false,
                    caseSensitive: validationRules.caseSensitive === true,
                    allowPunctuationVariance: validationRules.allowPunctuationVariance === true,
                    enableIntent: validationRules.enableIntentValidation === true,
                    enableStyle: validationRules.enableStyleValidation === true
                }
            },
            'HTML_LINTER': {
                enabled: true,
                severity: 'error',
                params: {
                    validateStructure: validationRules.validateHtmlStructure === true
                }
            }
        };

        // Add custom regex rules from validationRules if any
        if (validationRules.rules) {
            Object.assign(registry, validationRules.rules);
        }

        const result = await pipeline.run(
            projectType,
            userStrokes,
            correctStrokes,
            registry,
            taskRow.codingLangId
        );

        res.status(200).json(result);

    } catch (error) {
        console.error('[checkTask] failed:', error);
        next(ApiError.internal('Error checking task'));
    }
});
