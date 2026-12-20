// Server functions
import { app, jsonParser } from "../../server";

// Database functions
import { selectQuery } from "../../db";

// Tables & types
import { SubLevel, SubLevelLang, SubLevelTask } from "../../models/tables";
import { SubLevelComplete } from "../../types";
import { AllLangAvailableData } from "../../models/business/coding_languages";

// Enums
import { Languages } from "../../models/enums/languages.enum";

// Errors
import { ApiError } from "../../utils/api-error";

const DEFAULT_LANG_ID = Languages.ENGLISH;

function buildInClausePlaceholders(ids: number[]): string {
    return ids.map(() => '?').join(', ');
}

function parseJsonColumn<T = unknown>(value: any): T | null {
    if (value === null || value === undefined) {
        return null;
    }

    if (typeof value === 'string') {
        try {
            return JSON.parse(value) as T;
        } catch (error) {
            console.warn('[getSubLevels] Failed to parse JSON column', error);
            return null;
        }
    }

    return value as T;
}

function normalizeTasks(tasks: SubLevelTask[], useCorrectData: boolean): SubLevelTask[] {
    // Если уровень НЕ завершен, всегда удаляем correctStrokes
    if (!useCorrectData) {
        return tasks.map(task => {
            const { correctStrokes, ...rest } = task; // Exclude correctStrokes
            return rest as SubLevelTask;
        });
    }

    // Если уровень завершен, оставляем как есть (или можно изменить логику по требованию)
    // Текущая логика заменяла userStrokes на correctStrokes. 
    // Если мы хотим чтобы correctStrokes вообще не уходили, то надо их убирать и здесь,
    // но тогда "показ решения" может сломаться. 
    // Оставим пока старую логику для useCorrectData=true, так как это 'completed' state.

    return tasks.map(task => {
        const hasCorrectStrokes = task.correctStrokes &&
            Array.isArray(task.correctStrokes) &&
            task.correctStrokes.length > 0;

        return {
            ...task,
            userStrokes: hasCorrectStrokes ? task.correctStrokes : task.userStrokes
            // Мы все равно отправляем correctStrokes как есть в объекте task (он не удален явно выше)
            // Если нужно скрыть, то:
            // const { correctStrokes, ...rest } = task;
            // return { ...rest, userStrokes: hasCorrectStrokes ? task.correctStrokes : task.userStrokes };
        };
    });
}



async function fetchSingleRow<T>(query: string, params: any[]): Promise<T | null> {
    const rows = await selectQuery(query, params) as any[];
    if (Array.isArray(rows) && rows.length > 0) {
        return rows[0] as T;
    }
    return null;
}

app.post('/getSubLevels', jsonParser, async (req: any, res: any, next: any) => {
    const levelId = Number(req.body.levelId ?? req.query.levelId);
    const userId = Number(req.body.userId ?? req.query.userId);
    const langParam = Number(req.body.langId ?? req.query.langId);

    if (!Number.isFinite(levelId) || levelId <= 0) {
        return next(ApiError.badRequest('levelId is required and must be > 0'));
    }

    let langId = Number.isFinite(langParam) && langParam > 0 ? langParam : DEFAULT_LANG_ID;
    let isLevelCompleted = false;

    if (Number.isFinite(userId) && userId > 0) {
        try {
            const userRow = await fetchSingleRow<{ lastLangId?: number }>(
                `SELECT last_lang_id FROM user WHERE id = ? LIMIT 1`,
                [userId]
            );

            if (!Number.isFinite(langParam) && Number.isFinite(userRow?.lastLangId) && (userRow!.lastLangId as number) > 0) {
                langId = Number(userRow!.lastLangId);
            }

            const userLevelRow = await fetchSingleRow<{ isComplete?: number }>(
                `SELECT is_complete FROM user_level WHERE user_id = ? AND level_id = ? LIMIT 1`,
                [userId, levelId]
            );

            // is_complete может быть 0 или 1, проверяем явно на === 1
            isLevelCompleted = userLevelRow?.isComplete === 1;
        } catch (error) {
            console.error('[getSubLevels] Failed to resolve user language or completion', error);
        }
    }

    try {
        // Явно указываем все поля, включая include_task, чтобы убедиться, что оно выбирается
        const subLevelsRaw = await selectQuery(
            `SELECT id, level_id, order_num, include_task FROM sub_level WHERE level_id = ? ORDER BY order_num ASC`,
            [levelId]
        ) as any[];

        if (!Array.isArray(subLevelsRaw) || subLevelsRaw.length === 0) {
            return res.status(200).json({ subLevels: [] });
        }

        // Правильно маппим include_task (1/0) -> includeTask (true/false)
        // Важно: после selectQuery поля преобразуются из snake_case в camelCase (include_task -> includeTask)
        // Также typeCast в db/index.ts преобразует TINYINT(1) в boolean (1 -> true, 0 -> false)
        const subLevels: SubLevel[] = subLevelsRaw.map((row: any) => {
            // После snakeToCamelObj поле include_task становится includeTask
            // После typeCast TINYINT(1) становится boolean (true/false)
            const rawValue = row.includeTask;
            // Если rawValue === true или === 1, то includeTask = true
            // Если rawValue === false или === 0, то includeTask = false
            // Если rawValue === undefined или === null, то по умолчанию true (включено)
            let includeTaskValue: boolean;
            if (rawValue === false || rawValue === 0 || rawValue === '0') {
                includeTaskValue = false;
            } else if (rawValue === true || rawValue === 1 || rawValue === '1') {
                includeTaskValue = true;
            } else {
                // По умолчанию true (включено), если undefined/null
                includeTaskValue = true;
            }
            return {
                id: row.id,
                levelId: row.levelId,
                orderNum: row.orderNum,
                includeTask: includeTaskValue
            };
        });

        // Фильтруем subLevels с включенными задачами для загрузки tasks
        const subLevelsWithTasks = subLevels.filter(subLevel => subLevel.includeTask !== false);
        const subLevelIdsWithTasks = subLevelsWithTasks.map(subLevel => subLevel.id);
        const subLevelIds = subLevels.map(subLevel => subLevel.id);

        let subLevelLangs: SubLevelLang[] = [];
        if (subLevelIds.length) {
            const placeholders = buildInClausePlaceholders(subLevelIds);
            subLevelLangs = await selectQuery(
                `SELECT * FROM sub_level_lang WHERE sub_level_id IN (${placeholders}) AND lang_id = ?`,
                [...subLevelIds, langId]
            ) as SubLevelLang[];
        }

        if (langId !== DEFAULT_LANG_ID) {
            const missingSubLevelIds = subLevels
                .filter(subLevel => !subLevelLangs.some(lang => lang.subLevelId === subLevel.id))
                .map(subLevel => subLevel.id);

            if (missingSubLevelIds.length) {
                const placeholders = buildInClausePlaceholders(missingSubLevelIds);
                const fallbackLangs = await selectQuery(
                    `SELECT * FROM sub_level_lang WHERE sub_level_id IN (${placeholders}) AND lang_id = ?`,
                    [...missingSubLevelIds, DEFAULT_LANG_ID]
                ) as SubLevelLang[];
                subLevelLangs.push(...fallbackLangs);
            }
        }

        const langMap: Record<number, SubLevelLang[]> = {};
        for (const lang of subLevelLangs) {
            (langMap[lang.subLevelId] ||= []).push(lang);
        }

        // Загружаем tasks только для subLevels с включенными задачами (includeTask !== false)
        let subLevelTasksRaw: SubLevelTask[] = [];
        if (subLevelIdsWithTasks.length) {
            const placeholders = buildInClausePlaceholders(subLevelIdsWithTasks);
            subLevelTasksRaw = await selectQuery(
                `SELECT * FROM sub_level_task WHERE sub_level_id IN (${placeholders}) AND lang_id = ?`,
                [...subLevelIdsWithTasks, langId]
            ) as SubLevelTask[];

            // Добавляем фолбэк на английский (DEFAULT_LANG_ID), если для текущего языка задач нет
            if (langId !== DEFAULT_LANG_ID) {
                const missingTaskSubLevelIds = subLevelIdsWithTasks.filter(
                    id => !subLevelTasksRaw.some(task => task.subLevelId === id)
                );

                if (missingTaskSubLevelIds.length) {
                    const fallbackPlaceholders = buildInClausePlaceholders(missingTaskSubLevelIds);
                    const fallbackTasks = await selectQuery(
                        `SELECT * FROM sub_level_task WHERE sub_level_id IN (${fallbackPlaceholders}) AND lang_id = ?`,
                        [...missingTaskSubLevelIds, DEFAULT_LANG_ID]
                    ) as SubLevelTask[];
                    subLevelTasksRaw.push(...fallbackTasks);
                }
            }
        }

        const subLevelTasks = subLevelTasksRaw.map(task => ({
            ...task,
            userStrokes: parseJsonColumn(task.userStrokes),
            correctStrokes: parseJsonColumn(task.correctStrokes),
            availableBlocks: parseJsonColumn<AllLangAvailableData[]>(task.availableBlocks),
            validationRules: parseJsonColumn(task.validationRules)
        }));

        const taskMap: Record<number, SubLevelTask[]> = {};
        for (const task of subLevelTasks) {
            (taskMap[task.subLevelId] ||= []).push(task);
        }

        const subLevelsComplete: SubLevelComplete[] = subLevels.map(subLevel => {
            const result = {
                subLevel,
                subLevelLangs: langMap[subLevel.id] ?? [],
                // Если includeTask === false, возвращаем пустой массив задач
                subLevelTasks: subLevel.includeTask !== false
                    ? normalizeTasks(taskMap[subLevel.id] ?? [], isLevelCompleted)
                    : []
            };
            return result;
        });

        res.status(200).json({ subLevels: subLevelsComplete });
    } catch (error: any) {
        console.error('[getSubLevels] failed:', error);
        next(ApiError.internal('Error loading sub-levels'));
    }
});


