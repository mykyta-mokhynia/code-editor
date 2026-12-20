// Server functions
import { app, jsonParser } from "../../server";

// Database functions
import { selectQuery } from "../../db";

// MySQL table types
import { Section, SectionLang, Level, LevelLang, SubLevel, SubLevelLang, SubLevelTask } from "../../models/tables";

// Types
import { SectionComplete } from "../../types/sections/section_complete";
import { LevelComplete } from "../../types/level/level_complete";
import { SubLevelComplete } from "../../types/sub-level/sub-level_complete";

// Errors
import { ApiError } from "../../utils/api-error";

// Helper function for parsing JSON columns
function parseJsonColumn<T = unknown>(value: any): T | null {
    if (value === null || value === undefined) {
        return null;
    }

    if (typeof value === 'string') {
        try {
            return JSON.parse(value) as T;
        } catch {
            return null;
        }
    }

    return value as T;
}

/**
 * Загружает полную структуру курса со всеми переводами для админ-редактора
 * Возвращает все sectionLangs, levelLangs, subLevelLangs и subLevelTasks
 */
app.post('/getCourseStructureComplete', jsonParser, async (req: any, res: any, next: any) => {
    const courseId = Number(req.body.courseId ?? req.query.courseId);

    if (!Number.isFinite(courseId) || courseId <= 0) {
        return next(ApiError.badRequest('courseId is required and must be > 0'));
    }

    try {
        // 1. Загружаем все секции со всеми переводами
        const sectionsQuery = `
            SELECT
                s.id              AS section_id,
                s.course_id       AS course_id,
                s.order_num       AS order_num,
                sl.id             AS section_lang_id,
                sl.lang_id        AS section_lang_lang_id,
                sl.title          AS section_lang_title
            FROM course_section s
            LEFT JOIN course_section_lang sl
                ON sl.section_id = s.id
            WHERE s.course_id = ?
            ORDER BY s.order_num ASC, sl.lang_id ASC;
        `;

        const sectionRows = await selectQuery(sectionsQuery, [courseId]) as any[];

        const sectionMap: Record<number, SectionComplete> = {};

        for (const row of sectionRows) {
            const sectionId = row.sectionId;

            if (!sectionMap[sectionId]) {
                sectionMap[sectionId] = {
                    section: {
                        id: sectionId,
                        courseId: row.courseId,
                        orderNum: row.orderNum
                    } as Section,
                    sectionLangs: [],
                    levels: []
                };
            }

            // Добавляем все переводы секции
            if (row.sectionLangId) {
                const sectionLang: SectionLang = {
                    id: row.sectionLangId,
                    sectionId,
                    langId: row.sectionLangLangId,
                    title: row.sectionLangTitle ?? ''
                };

                if (!sectionMap[sectionId].sectionLangs.some(l => l.langId === sectionLang.langId)) {
                    sectionMap[sectionId].sectionLangs.push(sectionLang);
                }
            }
        }

        const sectionIds = Object.keys(sectionMap).map(Number);

        if (sectionIds.length === 0) {
            return res.status(200).json({ sections: [] });
        }

        // 2. Загружаем все уровни со всеми переводами
        const levelsQuery = `
            SELECT
                l.id              AS level_id,
                l.section_id      AS level_section_id,
                l.order_num       AS level_order_num,
                ll.id             AS level_lang_id,
                ll.lang_id        AS level_lang_lang_id,
                ll.title          AS level_lang_title
            FROM level l
            LEFT JOIN level_lang ll
                ON ll.level_id = l.id
            WHERE l.section_id IN (${sectionIds.map(() => '?').join(',')})
            ORDER BY l.order_num ASC, ll.lang_id ASC;
        `;

        const levelRows = await selectQuery(levelsQuery, sectionIds) as any[];

        const levelMap: Record<number, LevelComplete> = {};

        for (const row of levelRows) {
            const levelId = row.levelId;
            const sectionId = row.levelSectionId;

            if (!levelMap[levelId]) {
                levelMap[levelId] = {
                    level: {
                        id: levelId,
                        sectionId,
                        orderNum: row.levelOrderNum
                    } as Level,
                    userLevel: null, // Для админ-панели не нужен
                    levelLangs: [],
                    subLevels: []
                };

                // Добавляем уровень в секцию
                if (sectionMap[sectionId]) {
                    sectionMap[sectionId].levels.push(levelMap[levelId]);
                }
            }

            // Добавляем все переводы уровня
            if (row.levelLangId) {
                const levelLang: LevelLang = {
                    id: row.levelLangId,
                    levelId,
                    langId: row.levelLangLangId,
                    title: row.levelLangTitle ?? ''
                };

                if (!levelMap[levelId].levelLangs.some(l => l.langId === levelLang.langId)) {
                    levelMap[levelId].levelLangs.push(levelLang);
                }
            }
        }

        const levelIds = Object.keys(levelMap).map(Number);

        if (levelIds.length === 0) {
            return res.status(200).json({ sections: Object.values(sectionMap) });
        }

        // 3. Загружаем все sub-levels со всеми переводами и задачами
        const subLevelsQuery = `
            SELECT
                sl.id              AS sub_level_id,
                sl.level_id        AS sub_level_level_id,
                sl.order_num       AS sub_level_order_num,
                sl.include_task    AS sub_level_include_task,
                sll.id             AS sub_level_lang_id,
                sll.lang_id        AS sub_level_lang_lang_id,
                sll.title          AS sub_level_lang_title,
                sll.content        AS sub_level_lang_content,
                slt.id             AS sub_level_task_id,
                slt.lang_id        AS sub_level_task_lang_id,
                slt.coding_lang_id AS sub_level_task_coding_lang_id,
                slt.correct_strokes AS sub_level_task_correct_strokes,
                slt.user_strokes   AS sub_level_task_user_strokes,
                slt.available_blocks AS sub_level_task_available_blocks,
                slt.validation_rules AS sub_level_task_validation_rules
            FROM sub_level sl
            LEFT JOIN sub_level_lang sll
                ON sll.sub_level_id = sl.id
            LEFT JOIN sub_level_task slt
                ON slt.sub_level_id = sl.id
            WHERE sl.level_id IN (${levelIds.map(() => '?').join(',')})
            ORDER BY sl.order_num ASC, sll.lang_id ASC, slt.coding_lang_id ASC;
        `;

        const subLevelRows = await selectQuery(subLevelsQuery, levelIds) as any[];

        const subLevelMap: Record<number, SubLevelComplete> = {};

        for (const row of subLevelRows) {
            const subLevelId = row.subLevelId;
            const levelId = row.subLevelLevelId;

            if (!subLevelMap[subLevelId]) {
                // Правильно маппим 1/0/true/false -> true/false
                // Если значение строго равно 1 или true, то true, иначе false
                const includeTaskValue = row.subLevelIncludeTask === 1 || row.subLevelIncludeTask === true || row.subLevelIncludeTask === '1';
                subLevelMap[subLevelId] = {
                    subLevel: {
                        id: subLevelId,
                        levelId,
                        orderNum: row.subLevelOrderNum,
                        includeTask: includeTaskValue
                    } as SubLevel,
                    subLevelLangs: [],
                    subLevelTasks: []
                };

                // Добавляем sub-level в уровень
                if (levelMap[levelId]) {
                    levelMap[levelId].subLevels.push(subLevelMap[subLevelId]);
                }
            }

            // Добавляем все переводы sub-level
            if (row.subLevelLangId) {
                const subLevelLang: SubLevelLang = {
                    id: row.subLevelLangId,
                    subLevelId,
                    langId: row.subLevelLangLangId,
                    title: row.subLevelLangTitle ?? '',
                    content: row.subLevelLangContent ?? ''
                };

                if (!subLevelMap[subLevelId].subLevelLangs.some(l => l.langId === subLevelLang.langId)) {
                    subLevelMap[subLevelId].subLevelLangs.push(subLevelLang);
                }
            }

            // Добавляем все задачи sub-level (для каждого codingLangId + langId)
            if (row.subLevelTaskId) {
                const subLevelTask: SubLevelTask = {
                    id: row.subLevelTaskId,
                    subLevelId,
                    langId: row.subLevelTaskLangId,
                    codingLangId: row.subLevelTaskCodingLangId,
                    correctStrokes: parseJsonColumn(row.subLevelTaskCorrectStrokes),
                    userStrokes: parseJsonColumn(row.subLevelTaskUserStrokes),
                    availableBlocks: parseJsonColumn(row.subLevelTaskAvailableBlocks),
                    validationRules: parseJsonColumn(row.subLevelTaskValidationRules)
                };

                // Проверяем уникальность по codingLangId + langId
                if (!subLevelMap[subLevelId].subLevelTasks.some(t => 
                    t.codingLangId === subLevelTask.codingLangId && t.langId === subLevelTask.langId
                )) {
                    subLevelMap[subLevelId].subLevelTasks.push(subLevelTask);
                }
            }
        }

        res.status(200).json({
            sections: Object.values(sectionMap)
        });
    } catch (error: any) {
        console.error('[getCourseStructureComplete] failed:', error);
        next(ApiError.internal('Error loading course structure'));
    }
});
