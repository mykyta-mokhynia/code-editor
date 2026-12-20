import { QueryInfo, SQLColumn, generateUpsertQuery } from "../../db";
import { SubLevel } from "../../models/tables/sub-level/sub_level";

export function getSubLevelUpsertQuery(subLevel: SubLevel): QueryInfo {
    // Правильно обрабатываем boolean: если includeTask === true, то 1, если === false, то 0
    // Если undefined/null, используем значение по умолчанию 1 (true)
    const includeTaskValue = typeof subLevel.includeTask === 'boolean' 
        ? (subLevel.includeTask ? 1 : 0)
        : 1; // По умолчанию true (1) если не определено
    
    const columns: SQLColumn[] = [
        { name: "id", value: subLevel.id },
        { name: "level_id", value: subLevel.levelId },
        { name: "order_num", value: subLevel.orderNum },
        { name: "include_task", value: includeTaskValue }
    ];

    const tableName = "sub_level";
    const query = generateUpsertQuery(tableName, columns, subLevel);
    return { tableName, query };
} 