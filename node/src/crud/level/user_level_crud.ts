import { QueryInfo, SQLColumn, generateUpsertQuery } from "../../db";
import { UserLevel } from "../../models/tables/level/user_level";

export function getUserLevelUpsertQuery(userLevel: UserLevel): QueryInfo {
    const columns: SQLColumn[] = [
        { name: "level_id", value: userLevel.levelId },
        { name: "user_id", value: userLevel.userId },
        { name: "is_complete", value: userLevel.isComplete }
    ];

    // Only include id if it's not 0 (auto-increment)
    if (userLevel.id && userLevel.id !== 0) {
        columns.unshift({ name: "id", value: userLevel.id });
    }

    const tableName = "user_level";
    const query = generateUpsertQuery(tableName, columns, userLevel);
    return { tableName, query };
}
