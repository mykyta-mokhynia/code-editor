import { QueryInfo, SQLColumn, generateUpsertQuery } from "../../db";
import { SubLevelLang } from "../../models/tables/sub-level/sub_level_lang";

export function getSubLevelLangUpsertQuery(subLevelLang: SubLevelLang): QueryInfo {
    const columns: SQLColumn[] = [
        { name: "id", value: subLevelLang.id },
        { name: "sub_level_id", value: subLevelLang.subLevelId },
        { name: "lang_id", value: subLevelLang.langId },
        { name: "title", value: subLevelLang.title ?? '' },
        { name: "content", value: subLevelLang.content ?? null }
    ];

    const tableName = "sub_level_lang";
    const query = generateUpsertQuery(tableName, columns, subLevelLang);
    return { tableName, query };
} 