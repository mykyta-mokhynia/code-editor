// Server functions
import { app, jsonParser } from "../../server";

// Database functions
import { selectQuery, executeQuery } from "../../db";

// MySQL table types
import { Course, CourseLang } from "../../models/tables";

// CRUD helpers
import { getCourseUpsertQuery } from "../../crud/course/course_crud";

// Types
import { AdminCourseComplete } from "../../types/course/course_complete";

// Errors
import { ApiError } from "../../utils/api-error";

app.post('/getAllCourses', jsonParser, async (req: any, res: any, next: any) => {
    try {
        // Получаем все курсы со всеми языками (без фильтрации по isPublished)
        const query = `
            SELECT
                c.id             AS course_id,
                c.admin_id       AS admin_id,
                c.cover_image    AS cover_image,
                c.difficulty     AS difficulty,
                c.level_count    AS level_count,
                c.levels_count_admin AS levels_count_admin,
                c.is_published   AS is_published,
                c.created_at     AS created_at,

                cl.id            AS lang_id,
                cl.lang_id       AS lang_lang_id,
                cl.title         AS lang_title,
                cl.description   AS lang_description

            FROM course c

            LEFT JOIN course_lang cl
                ON cl.course_id = c.id

            ORDER BY c.id ASC, cl.lang_id ASC;
        `;

        const rows = await selectQuery(query, []) as any[];

        const courseMap: { [courseId: number]: AdminCourseComplete } = {};

        for (const row of rows) {
            const courseId = row.courseId;
        
            // 1. Course
            if (!courseMap[courseId]) {
                courseMap[courseId] = {
                    course: {
                        id: courseId,
                        adminId: row.adminId,
                        coverImage: row.coverImage,
                        difficulty: row.difficulty,
                        levelCount: row.levelCount,
                        levelsCountAdmin: row.levelsCountAdmin ?? row.levelCount,
                        isPublished: Boolean(row.isPublished),
                        createdAt: row.createdAt
                    } as Course,
                    courseLang: [],
                    sections: [] // Всегда пустой массив для админ-панели
                };
            }
        
            // 2. CourseLang - добавляем все языки (оба перевода)
            if (row.langId) {
                const lang: CourseLang = {
                    id: row.langId,
                    courseId,
                    langId: row.langLangId,
                    title: row.langTitle ?? '',
                    description: row.langDescription ?? null
                };
        
                const list = courseMap[courseId].courseLang;
                // Проверяем, что язык еще не добавлен
                if (!list.some(l => l.langId === lang.langId)) {
                    list.push(lang);
                }
            }
        }

        res.status(200).json({
            courses: Object.values(courseMap)
        });        
    } catch (error: any) {
        console.error('[getAllCourses] failed:', error);
        next(ApiError.internal('Error loading all courses'));
    }
});

app.post('/toggleCoursePublished', jsonParser, async (req: any, res: any, next: any) => {
    const courseId = Number(req.body.courseId ?? req.query.courseId);
    const isPublished = req.body.isPublished ?? req.query.isPublished;

    if (!Number.isFinite(courseId) || courseId <= 0 ||
        typeof isPublished !== 'boolean') {
        return next(ApiError.badRequest('courseId and boolean isPublished are required'));
    }

    try {
        // Получаем текущий курс
        const courseRows = await selectQuery(
            `SELECT * FROM course WHERE id = ? LIMIT 1`,
            [courseId]
        ) as Course[] | Course | null;

        const existingCourse = Array.isArray(courseRows) ? courseRows[0] : courseRows;

        if (!existingCourse) {
            return next(ApiError.badRequest('Course not found'));
        }

        // Обновляем isPublished
        const updatedCourse: Course = {
            ...existingCourse,
            isPublished: Boolean(isPublished)
        };

        const upsertQuery = getCourseUpsertQuery(updatedCourse).query;
        await executeQuery(upsertQuery);

        res.status(200).json({
            success: true,
            course: updatedCourse
        });
    } catch (error: any) {
        console.error('[toggleCoursePublished] failed:', error);
        next(ApiError.internal('Error updating course publication status'));
    }
});