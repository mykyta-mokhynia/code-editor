import { QueryInfo, SQLColumn, generateUpsertQuery } from "../../db";
import { Section } from "../../models/tables/section/section";

export function getSectionUpsertQuery(section: Section): QueryInfo {
    const columns: SQLColumn[] = [
        { name: "id", value: section.id },
        { name: "course_id", value: section.courseId },
        { name: "order_num", value: section.orderNum }
    ];

    const tableName = "course_section";
    const query = generateUpsertQuery(tableName, columns, section);
    return { tableName, query };
}

