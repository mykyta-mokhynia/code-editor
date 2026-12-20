// Server functions
import { app, jsonParser } from "../../server";

// Database functions
import { executeQuery, selectQuery } from "../../db";

// CRUD helpers
import { getUserLevelUpsertQuery } from "../../crud/level/user_level_crud";
import { getUserCourseUpsertQuery } from "../../crud/course/user_course_crud";

// Table types
import { UserLevel, UserCourse } from "../../models/tables";

// Errors
import { ApiError } from "../../utils/api-error";
import { recordUserActivityDay } from "./user-activity";
import { verifyFirebaseUser } from "../../firebase-auth";

app.post('/setLevelComplete', jsonParser, async (req: any, res: any, next: any) => {
    const userId = Number(req.body.userId ?? req.query.userId);
    const courseId = Number(req.body.courseId ?? req.query.courseId);
    const levelId = Number(req.body.levelId ?? req.query.levelId);
    const isComplete = req.body.isComplete ?? req.query.isComplete;
    const idToken = req.body.idToken ?? req.query.idToken;
    const uid = req.body.uid ?? req.query.uid;

    if (!Number.isFinite(userId) || userId <= 0 ||
        !Number.isFinite(courseId) || courseId <= 0 ||
        !Number.isFinite(levelId) || levelId <= 0 ||
        typeof isComplete !== 'boolean' ||
        typeof idToken !== 'string' || !idToken.trim() ||
        typeof uid !== 'string' || !uid.trim()) {
        return next(ApiError.badRequest('uid, idToken, userId, courseId, levelId and boolean isComplete are required'));
    }

    try {
        try {
            await verifyFirebaseUser(idToken, uid);
        } catch (_error) {
            return next(ApiError.unauthorized('Invalid authentication token'));
        }

        const userRows = await selectQuery(
            `SELECT id FROM user WHERE uid = ? LIMIT 1`,
            [uid]
        ) as Array<{ id: number }> | { id: number } | null;

        const userByUid = Array.isArray(userRows)
            ? userRows[0] ?? null
            : userRows;

        if (!userByUid?.id) {
            return next(ApiError.unauthorized('User is not registered'));
        }

        if (Number(userByUid.id) !== userId) {
            return next(ApiError.forbidden('You cannot update another user progress'));
        }

        const userLevelRows = await selectQuery(
            `SELECT * FROM user_level WHERE user_id = ? AND level_id = ? LIMIT 1`,
            [userId, levelId]
        ) as UserLevel[] | UserLevel | null;

        const existingUserLevel = Array.isArray(userLevelRows)
            ? userLevelRows[0] ?? null
            : userLevelRows;

        const userLevel: UserLevel = existingUserLevel ? {
            ...existingUserLevel,
            isComplete
        } : {
            id: 0,
            levelId,
            userId,
            isComplete
        };

        const upsertLevelQuery = getUserLevelUpsertQuery(userLevel).query;
        await executeQuery(upsertLevelQuery);

        if (isComplete) {
            await recordUserActivityDay(userId);
        }

        const completionRows = await selectQuery(
            `
                SELECT COUNT(*) AS completed_count
                FROM user_level ul
                INNER JOIN level l ON l.id = ul.level_id
                INNER JOIN course_section s ON s.id = l.section_id
                WHERE ul.user_id = ? AND s.course_id = ? AND ul.is_complete = 1
            `,
            [userId, courseId]
        ) as any[];

        const levelsComplete = Number(completionRows?.[0]?.completedCount ?? 0);

        const userCourseRows = await selectQuery(
            `SELECT * FROM user_course WHERE user_id = ? AND course_id = ? LIMIT 1`,
            [userId, courseId]
        ) as UserCourse[] | UserCourse | null;

        const existingUserCourse = Array.isArray(userCourseRows)
            ? userCourseRows[0] ?? null
            : userCourseRows;

        const userCourse: UserCourse = existingUserCourse ? {
            ...existingUserCourse,
            levelsComplete
        } : {
            id: 0,
            courseId,
            userId,
            isFavourite: false,
            levelsComplete
        };

        const upsertUserCourseQuery = getUserCourseUpsertQuery(userCourse).query;
        await executeQuery(upsertUserCourseQuery);

        res.status(200).json({
            success: true,
            data: {
                userLevel: {
                    levelId,
                    userId,
                    isComplete
                },
                userCourse: {
                    courseId,
                    userId,
                    levelsComplete
                }
            }
        });
    } catch (error: any) {
        console.error('[setLevelComplete] failed:', error);
        next(ApiError.internal('Error updating level completion'));
    }
});
