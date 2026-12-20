import { QueryInfo, SQLColumn, generateUpsertQuery } from "../../db";
import { Level } from "../../models/tables/level/level";

export function getLevelUpsertQuery(level: Level): QueryInfo {
    const columns: SQLColumn[] = [
        { name: "id", value: level.id },
        { name: "section_id", value: level.sectionId },
        { name: "order_num", value: level.orderNum },
        { name: "is_active", value: level.isActive ? 1 : 0 }
    ];

    const tableName = "level";
    const query = generateUpsertQuery(tableName, columns, level);
    return { tableName, query };
}
