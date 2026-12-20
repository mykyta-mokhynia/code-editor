import { QueryInfo, SQLColumn, generateUpsertQuery } from "../../db";
import { CourseLang } from "../../models/tables/course/course_lang";

export function getCourseLangUpsertQuery(courseLang: CourseLang): QueryInfo {
    const columns: SQLColumn[] = [
        { name: "id", value: courseLang.id },
        { name: "course_id", value: courseLang.courseId },
        { name: "lang_id", value: courseLang.langId },
        { name: "title", value: courseLang.title },
        { name: "description", value: courseLang.description ?? null }
    ];

    const tableName = "course_lang";
    const query = generateUpsertQuery(tableName, columns, courseLang);
    return { tableName, query };
}