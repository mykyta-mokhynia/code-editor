import { QueryInfo, SQLColumn, generateUpsertQuery } from "../../db";
import { UserCourse } from "../../models/tables/course/user_course";

export function getUserCourseUpsertQuery(userCourse: UserCourse): QueryInfo {
    const columns: SQLColumn[] = [
        { name: "course_id", value: userCourse.courseId },
        { name: "user_id", value: userCourse.userId },
        { name: "is_favourite", value: userCourse.isFavourite },
        { name: "levels_complete", value: userCourse.levelsComplete }
    ];

    // Only include id if it's not 0 (auto-increment)
    if (userCourse.id && userCourse.id !== 0) {
        columns.unshift({ name: "id", value: userCourse.id });
    }

    const tableName = "user_course";
    const query = generateUpsertQuery(tableName, columns, userCourse);
    return { tableName, query };
}