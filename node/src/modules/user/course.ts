// Server functions
import { app, jsonParser } from "../../server";

// Database functions
import { executeQuery, selectQuery } from "../../db";

// MySQL table types
import { Course, CourseLang, UserCourse } from "../../models/tables";

// CRUD helpers
import { getUserCourseUpsertQuery } from "../../crud/course/user_course_crud";

// Types
import { CourseComplete } from "../../types/course/course_complete";

// Errors
import { ApiError } from "../../utils/api-error";

app.post('/getCourseComplete', jsonParser, async (req: any, res: any, next: any) => {
    const userId = Number(req.body.userId || req.query.userId);
    const userLastLangId = Number(req.body.userLastLangId || req.query.userLastLangId);

    if (!Number.isFinite(userId) || userId <= 0 ||
        !Number.isFinite(userLastLangId) || userLastLangId <= 0) {
        return next(ApiError.badRequest('We couldn’t load your data because some parameters were missing. Please try again or restart the app'));
    }

    try {
        const query = `
            SELECT
                c.id             AS course_id,
                c.admin_id       AS admin_id,
                c.cover_image    AS cover_image,
                c.difficulty     AS difficulty,
                c.level_count    AS level_count,
                c.is_published   AS is_published,
                c.created_at     AS created_at,

                cl.id            AS lang_id,
                cl.lang_id       AS lang_lang_id,
                cl.title         AS lang_title,
                cl.description   AS lang_description,

                uc.id              AS user_course_id,
                uc.is_favourite     AS user_course_is_favourite,
                uc.levels_complete  AS user_course_levels_complete

            FROM course c

            LEFT JOIN course_lang cl
                ON cl.id = (
                    SELECT sub_cl.id 
                    FROM course_lang sub_cl 
                    WHERE sub_cl.course_id = c.id 
                    ORDER BY (sub_cl.lang_id = ?) DESC, (sub_cl.lang_id = 1) DESC 
                    LIMIT 1
                )

            LEFT JOIN user_course uc
                ON uc.course_id = c.id AND uc.user_id = ?

            WHERE c.is_published = 1

            ORDER BY c.id ASC;
        `;

        const rows = await selectQuery(query, [userLastLangId, userId]) as any[];

        const courseMap: { [courseId: number]: CourseComplete } = {};

        for (const row of rows) {
            const courseId = row.courseId;

            // 1. Course
            if (!courseMap[courseId]) {
                courseMap[courseId] = {
                    course: {
                        id: row.courseId,
                        adminId: row.adminId,
                        coverImage: row.coverImage,
                        difficulty: row.difficulty,
                        levelCount: row.levelCount,
                        isPublished: row.isPublished,
                        createdAt: row.createdAt
                    } as Course,
                    courseLang: [],
                    userCourse: null,
                    sections: []
                };
            }

            // 2. CourseLang
            if (row.langId) {
                const lang: CourseLang = {
                    id: row.langId,
                    courseId,
                    langId: row.langLangId,
                    title: row.langTitle ?? '',
                    description: row.langDescription ?? null
                };

                const list = courseMap[courseId].courseLang;
                if (!list.some(l => l.langId === lang.langId)) {
                    list.push(lang);
                }
            }

            // 3. UserCourse
            if (row.userCourseId) {
                courseMap[courseId].userCourse = {
                    id: row.userCourseId,
                    courseId,
                    userId,
                    isFavourite: Boolean(row.userCourseIsFavourite),
                    levelsComplete: Number(row.userCourseLevelsComplete ?? 0)
                };
            }
        }

        res.status(200).json({
            courses: Object.values(courseMap)
        });
    } catch (error: any) {
        console.error('[getCourseComplete] failed:', error);
        next(ApiError.internal('Error loading courses'));
    }
});

app.post('/toggleCourseFavorite', jsonParser, async (req: any, res: any, next: any) => {
    const { userId, courseId, isFavourite } = req.body;

    if (!userId || !courseId || typeof isFavourite !== 'boolean') {
        return next(ApiError.badRequest('userId, courseId, and isFavourite are required'));
    }

    try {
        const existingRows = await selectQuery(
            `SELECT * FROM user_course WHERE user_id = ? AND course_id = ? LIMIT 1`,
            [userId, courseId]
        ) as UserCourse[];

        const existingUserCourse = Array.isArray(existingRows) ? existingRows[0] : null;

        let userCourse: UserCourse;
        if (existingUserCourse) {
            userCourse = {
                ...existingUserCourse,
                isFavourite: Boolean(isFavourite)
            };
        } else {
            userCourse = {
                id: 0,
                courseId,
                userId,
                isFavourite: Boolean(isFavourite),
                levelsComplete: 0
            };
        }

        const upsertQuery = getUserCourseUpsertQuery(userCourse).query;
        await executeQuery(upsertQuery);

        res.status(200).json({ success: true, message: 'Favorite status updated' });
    } catch (error: any) {
        console.error('[toggleCourseFavorite] failed:', error);
        next(ApiError.internal('Error toggling favorite status'));
    }
});