// Server functions
import { app, jsonParser } from "../../server";

// Database functions
import { pool } from "../../db";

// MySQL table types
import { Course, CourseLang } from "../../models/tables";

// CRUD functions
import { getCourseUpsertQuery } from "../../crud/course/course_crud";
import { getCourseLangUpsertQuery } from "../../crud/course/course_lang_crud";

// Errors
import { ApiError } from "../../utils/api-error";

/**
 * Сохраняет курс и его структуру
 * Эндпоинт: POST /api/courses/save
 * 
 * Payload:
 * {
 *   adminId: number,
 *   courseId?: number,
 *   courseData: {
 *     coverImage: string | null,
 *     difficulty: number | null,
 *     isPublished: boolean,
 *     courseLangs: Array<{ langId: number, title: string, description: string | null, isActive?: boolean }>,
 *     structure: Array<CourseSectionStructure>
 *   }
 * }
 */
app.post('/api/courses/save', jsonParser, async (req: any, res: any, next: any) => {
    const { adminId, courseId, courseData } = req.body;

    if (!adminId || !courseData) {
        return next(ApiError.badRequest('adminId and courseData are required'));
    }

    let conn;
    
    try {
        conn = await pool.getConnection();
        await conn.beginTransaction();

        try {
            // 1. Сохраняем основную информацию о курсе
            let createdAt: string | undefined;
            
            // Если курс существует, получаем текущий created_at из базы
            if (courseId) {
                const [existingRows]: any = await conn.query(
                    'SELECT created_at FROM course WHERE id = ?',
                    [courseId]
                );
                if (existingRows && existingRows.length > 0) {
                    createdAt = existingRows[0].created_at;
                }
            }
            
            // Если курс новый, создаем новую дату
            if (!createdAt) {
                createdAt = new Date().toISOString().slice(0, 19).replace('T', ' ');
            }
            
            const course: Course = {
                id: courseId || undefined,
                adminId: Number(adminId),
                coverImage: courseData.coverImage || null,
                difficulty: courseData.difficulty || null,
                levelCount: 0, // Будет обновлено после сохранения структуры
                levelsCountAdmin: 0, // Будет обновлено после сохранения структуры
                isPublished: Boolean(courseData.isPublished),
                createdAt: createdAt
            };

            const courseQueryInfo = getCourseUpsertQuery(course);
            await conn.query(courseQueryInfo.query);

            // Получаем ID курса
            let savedCourseId: number;
            if (course.id) {
                savedCourseId = course.id;
            } else {
                const [rows]: any = await conn.query('SELECT LAST_INSERT_ID() as id');
                savedCourseId = rows[0].id;
            }

            // 2. Сохраняем переводы курса (course_lang)
            const courseLangs = courseData.courseLangs || [];
            for (const langData of courseLangs) {
                const courseLang: CourseLang = {
                    id: langData.id || undefined,
                    courseId: savedCourseId,
                    langId: langData.langId,
                    title: langData.title || '',
                    description: langData.description || null
                };

                const langQueryInfo = getCourseLangUpsertQuery(courseLang);
                await conn.query(langQueryInfo.query);
            }

            // 3. Сохраняем структуру курса (sections, levels, sub-levels)
            if (courseData.structure && Array.isArray(courseData.structure) && courseData.structure.length > 0) {
                const { saveCourseStructureInternal } = require('./course_structure_save');
                await saveCourseStructureInternal(conn, savedCourseId, courseData.structure);
            }

            // 4. Обновляем счетчики уровней после сохранения структуры
            const [levelCountRows]: any = await conn.query(`
                SELECT COUNT(*) as count
                FROM level l
                JOIN course_section cs ON cs.id = l.section_id
                WHERE cs.course_id = ? AND l.is_active = 1
            `, [savedCourseId]);
            const levelCount = levelCountRows[0]?.count || 0;

            const [levelsCountAdminRows]: any = await conn.query(`
                SELECT COUNT(*) as count
                FROM level l
                JOIN course_section cs ON cs.id = l.section_id
                WHERE cs.course_id = ?
            `, [savedCourseId]);
            const levelsCountAdmin = levelsCountAdminRows[0]?.count || 0;

            // Обновляем курс с правильными счетчиками
            await conn.query(`
                UPDATE course 
                SET level_count = ?, levels_count_admin = ?
                WHERE id = ?
            `, [levelCount, levelsCountAdmin, savedCourseId]);

            await conn.commit();

            res.status(200).json({
                success: true,
                courseId: savedCourseId,
                message: 'Course saved successfully'
            });

        } catch (error: any) {
            await conn.rollback();
            throw error;
        } finally {
            if (conn) {
                conn.release();
            }
        }
    } catch (error: any) {
        console.error('[api/courses/save] failed:', error);
        next(ApiError.internal('Error saving course: ' + error.message));
    }
});

