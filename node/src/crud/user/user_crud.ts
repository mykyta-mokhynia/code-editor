import { QueryInfo, SQLColumn, generateUpsertQuery } from "../../db";
import { User } from "../../models/tables/user/user";

export function getUserUpsertQuery(user: User): QueryInfo {
    const columns: SQLColumn[] = [
        { name: "uid", value: user.uid },
        { name: "email", value: user.email },
        { name: "nickname", value: user.nickname },
        { name: "last_lang_id", value: user.lastLangId },
        { name: "is_admin", value: user.isAdmin },
    ];

    // Only include optional fields if they are defined
    if (user.iconId !== undefined && user.iconId !== null) {
        columns.push({ name: "icon_id", value: user.iconId });
    }
    if (user.theme !== undefined && user.theme !== null) {
        columns.push({ name: "theme", value: user.theme });
    }

    // Only include id if it's not 0 (auto-increment)
    if (user.id && user.id !== 0) {
        columns.unshift({ name: "id", value: user.id });
    }

    const tableName = "user";
    const query = generateUpsertQuery(tableName, columns, user);
    return { tableName, query };
}
