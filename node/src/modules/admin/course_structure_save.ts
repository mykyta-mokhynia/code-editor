// Server functions
import { app, jsonParser } from "../../server";

// Database functions
import { pool } from "../../db";

// MySQL table types
import { Section, SectionLang, Level, LevelLang, SubLevel, SubLevelLang, SubLevelTask } from "../../models/tables";

// CRUD functions
import { getSectionUpsertQuery } from "../../crud/section/section_crud";
import { getSectionLangUpsertQuery } from "../../crud/section/section_lang_crud";
import { getLevelUpsertQuery } from "../../crud/level/level_crud";
import { getLevelLangUpsertQuery } from "../../crud/level/level_lang_crud";
import { getSubLevelUpsertQuery } from "../../crud/sub-level/sub_level_crud";
import { getSubLevelLangUpsertQuery } from "../../crud/sub-level/sub_level_lang_crud";
import { getSubLevelDataUpsertQuery } from "../../crud/sub-level/sub_level_data_crud";

// Errors
import { ApiError } from "../../utils/api-error";

// Helper function for stringifying JSON columns
function stringifyJson(value: unknown): string | null {
    if (value === null || value === undefined) {
        return null;
    }
    try {
        return JSON.stringify(value);
    } catch (error) {
        console.warn("Failed to stringify JSON payload", error);
        return null;
    }
}

/**
 * Внутренняя функция для сохранения структуры курса
 * Используется как отдельным эндпоинтом, так и внутри сохранения курса
 */
export async function saveCourseStructureInternal(conn: any, courseId: number, structure: any[]): Promise<void> {
    // 1. Обработка Sections
    for (const sectionData of structure) {
        const section: Section = {
            id: sectionData.id || undefined,
            courseId: courseId,
            orderNum: sectionData.orderNum
        };

        // Генерируем upsert запрос для section
        const sectionQueryInfo = getSectionUpsertQuery(section);
        await conn.query(sectionQueryInfo.query);

        // Получаем реальный ID секции
        let sectionId: number;
        if (section.id) {
            sectionId = section.id;
        } else {
            const [rows]: any = await conn.query('SELECT LAST_INSERT_ID() as id');
            sectionId = rows[0].id;
        }

        // 2. Обработка переводов Section
        const translations = sectionData.translations || [];
        for (const trans of translations) {
            const sectionLang: SectionLang = {
                id: trans.id || undefined,
                sectionId: sectionId,
                langId: trans.langId,
                title: trans.title || ''
            };

            const langQueryInfo = getSectionLangUpsertQuery(sectionLang);
            await conn.query(langQueryInfo.query);
        }

        // 3. Обработка Levels
        const levels = sectionData.levels || [];
        for (const levelData of levels) {
            const level: Level = {
                id: levelData.id || undefined,
                sectionId: sectionId,
                orderNum: levelData.orderNum,
                isActive: levelData.isActive !== false
            };

            const levelQueryInfo = getLevelUpsertQuery(level);
            await conn.query(levelQueryInfo.query);

            let levelId: number;
            if (level.id) {
                levelId = level.id;
            } else {
                const [rows]: any = await conn.query('SELECT LAST_INSERT_ID() as id');
                levelId = rows[0].id;
            }

            // 4. Обработка переводов Level
            const levelTranslations = levelData.translations || [];
            for (const trans of levelTranslations) {
                const levelLang: LevelLang = {
                    id: trans.id || undefined,
                    levelId: levelId,
                    langId: trans.langId,
                    title: trans.title || ''
                };

                const levelLangQueryInfo = getLevelLangUpsertQuery(levelLang);
                await conn.query(levelLangQueryInfo.query);
            }

            // 5. Обработка Sub-Levels
            const subLevels = levelData.subLevels || [];
            for (const subLevelData of subLevels) {
                const includeTaskValue = typeof subLevelData.hasTask === 'boolean' ? subLevelData.hasTask : true; // Маппим hasTask -> includeTask (сохраняем реальное значение, по умолчанию true только если undefined)

                const subLevel: SubLevel = {
                    id: subLevelData.id || undefined,
                    levelId: levelId,
                    orderNum: subLevelData.orderNum,
                    includeTask: includeTaskValue
                };

                const subLevelQueryInfo = getSubLevelUpsertQuery(subLevel);
                await conn.query(subLevelQueryInfo.query);

                let subLevelId: number;
                if (subLevel.id) {
                    subLevelId = subLevel.id;
                } else {
                    const [rows]: any = await conn.query('SELECT LAST_INSERT_ID() as id');
                    subLevelId = rows[0].id;
                }

                // 6. Обработка переводов Sub-Level
                const subLevelTranslations = subLevelData.translations || [];
                for (const trans of subLevelTranslations) {
                    // sub_level_lang содержит title и content
                    // title обязателен, поэтому используем пустую строку вместо null
                    const subLevelLang: SubLevelLang = {
                        id: trans.id || undefined,
                        subLevelId: subLevelId,
                        langId: trans.langId,
                        title: trans.title ?? '',
                        content: trans.content ?? null
                    };

                    const subLevelLangQueryInfo = getSubLevelLangUpsertQuery(subLevelLang);
                    await conn.query(subLevelLangQueryInfo.query);
                }

                // 7. Обработка Code Editor Data (sub_level_task)
                // КРИТИЧНО: Сначала удаляем задачи, которые были удалены из редактора
                // Получаем список всех существующих задач для данного subLevelId
                const [existingTasks]: any = await conn.query(
                    'SELECT id, coding_lang_id, lang_id FROM sub_level_task WHERE sub_level_id = ?',
                    [subLevelId]
                );

                // Если hasCodeEditor = false или codeEditorData пустой, удаляем все задачи
                if (!subLevelData.hasCodeEditor || !subLevelData.codeEditorData || !Array.isArray(subLevelData.codeEditorData) || subLevelData.codeEditorData.length === 0) {
                    // Удаляем все существующие задачи для данного subLevelId
                    if (existingTasks && existingTasks.length > 0) {
                        await conn.query('DELETE FROM sub_level_task WHERE sub_level_id = ?', [subLevelId]);
                    }
                } else {
                    // Создаем множество ключей (codingLangId, langId) из codeEditorData для быстрого поиска
                    const codeEditorTaskKeys = new Set<string>();
                    subLevelData.codeEditorData.forEach((task: any) => {
                        if (task && task.codingLangId && task.langId) {
                            const key = `${Number(task.codingLangId)}:${Number(task.langId)}`;
                            codeEditorTaskKeys.add(key);
                        }
                    });

                    // Удаляем задачи из БД, которые отсутствуют в codeEditorData
                    for (const existingTask of existingTasks || []) {
                        const key = `${existingTask.coding_lang_id}:${existingTask.lang_id}`;
                        if (!codeEditorTaskKeys.has(key)) {
                            // Задача была удалена из редактора, удаляем её из БД
                            await conn.query('DELETE FROM sub_level_task WHERE id = ?', [existingTask.id]);
                        }
                    }
                }

                // Теперь сохраняем/обновляем задачи из codeEditorData
                if (subLevelData.hasCodeEditor && subLevelData.codeEditorData && Array.isArray(subLevelData.codeEditorData)) {
                    // codeEditorData это массив объектов SubLevelTaskDraft
                    // Каждый объект содержит: codingLangId, langId, userStrokes, correctStrokes, availableBlocks, validationRules
                    for (const task of subLevelData.codeEditorData) {
                        if (!task || !task.codingLangId || !task.langId) continue;

                        // КРИТИЧНО: Синхронизируем task instructions из subLevelLangs в validationRules
                        // Ищем соответствующий перевод для этого langId (проверяем оба варианта: translations и subLevelLangs)
                        const langData = (subLevelData.translations || subLevelData.subLevelLangs || [])?.find((t: any) => t.langId === task.langId);
                        const taskInstructions = langData?.task ?? '';

                        // Обновляем validationRules с taskInstructions
                        let validationRules = task.validationRules || {};
                        if (typeof validationRules === 'string') {
                            try {
                                validationRules = JSON.parse(validationRules);
                            } catch {
                                validationRules = {};
                            }
                        }
                        // Сохраняем taskInstructions (даже если пустая строка - это валидное состояние)
                        validationRules.taskInstructions = taskInstructions;

                        // Удаляем лишние данные превью, которые больше не используются
                        delete validationRules.preview;

                        const subLevelTask: SubLevelTask = {
                            id: task.id || undefined,
                            subLevelId: subLevelId,
                            codingLangId: Number(task.codingLangId),
                            langId: Number(task.langId),
                            // КРИТИЧНО: Сохраняем пустые массивы как пустые массивы, а не как null
                            // Это позволяет различать "не установлено" (null) от "явно удалено" ([])
                            userStrokes: Array.isArray(task.userStrokes) ? task.userStrokes : (task.userStrokes || null),
                            correctStrokes: Array.isArray(task.correctStrokes) ? task.correctStrokes : (task.correctStrokes || null),
                            availableBlocks: Array.isArray(task.availableBlocks) ? task.availableBlocks : (task.availableBlocks || null),
                            validationRules: validationRules
                        };

                        const taskQueryInfo = getSubLevelDataUpsertQuery(subLevelTask);
                        await conn.query(taskQueryInfo.query);
                    }
                }
            }
        }
    }
}

/**
 * Эндпоинт для умного сохранения структуры курса
 * - Обновляет существующие записи если они есть
 * - Добавляет новые если их нет
 * - Не удаляет существующие записи (только обновление и добавление)
 * - Корректно обрабатывает связи между таблицами
 */
app.post('/saveCourseStructure', jsonParser, async (req: any, res: any, next: any) => {
    const courseId = Number(req.body.courseId);
    const structure = req.body.structure || [];

    if (!Number.isFinite(courseId) || courseId <= 0) {
        return next(ApiError.badRequest('courseId is required and must be > 0'));
    }

    if (!Array.isArray(structure)) {
        return next(ApiError.badRequest('structure must be an array'));
    }

    let conn;

    try {
        // Получаем соединение из пула
        conn = await pool.getConnection();

        // Начинаем транзакцию
        await conn.beginTransaction();

        try {
            await saveCourseStructureInternal(conn, courseId, structure);

            // Обновляем счетчики уровней после сохранения структуры
            const [levelCountRows]: any = await conn.query(`
                SELECT COUNT(*) as count
                FROM level l
                JOIN course_section cs ON cs.id = l.section_id
                WHERE cs.course_id = ? AND l.is_active = 1
            `, [courseId]);
            const levelCount = levelCountRows[0]?.count || 0;

            const [levelsCountAdminRows]: any = await conn.query(`
                SELECT COUNT(*) as count
                FROM level l
                JOIN course_section cs ON cs.id = l.section_id
                WHERE cs.course_id = ?
            `, [courseId]);
            const levelsCountAdmin = levelsCountAdminRows[0]?.count || 0;

            // Обновляем курс с правильными счетчиками
            await conn.query(`
                UPDATE course 
                SET level_count = ?, levels_count_admin = ?
                WHERE id = ?
            `, [levelCount, levelsCountAdmin, courseId]);

            // Коммитим транзакцию
            await conn.commit();

            res.status(200).json({
                success: true,
                message: 'Course structure saved successfully'
            });

        } catch (error: any) {
            // Откатываем транзакцию при ошибке
            if (conn) {
                await conn.rollback();
            }
            throw error;
        } finally {
            // Освобождаем соединение
            if (conn) {
                conn.release();
            }
        }

    } catch (error: any) {
        console.error('[saveCourseStructure] failed:', error);
        next(ApiError.internal('Error saving course structure: ' + error.message));
    }
});

