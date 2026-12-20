import { QueryInfo, SQLColumn, generateUpsertQuery } from "../../db";
import { Course } from "../../models/tables/course/course";

export function getCourseUpsertQuery(course: Course): QueryInfo {
    const columns: SQLColumn[] = [
        { name: "id", value: course.id },
        { name: "admin_id", value: course.adminId },
        { name: "cover_image", value: course.coverImage },
        { name: "difficulty", value: course.difficulty },
        { name: "level_count", value: course.levelCount },
        { name: "levels_count_admin", value: course.levelsCountAdmin ?? course.levelCount },
        { name: "is_published", value: course.isPublished ? 1 : 0 },
        { name: "created_at", value: course.createdAt ?? null }
    ];

    const tableName = "course";
    const query = generateUpsertQuery(tableName, columns, course);
    return { tableName, query };
}