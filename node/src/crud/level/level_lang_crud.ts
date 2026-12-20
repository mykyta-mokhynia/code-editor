import { QueryInfo, SQLColumn, generateUpsertQuery } from "../../db";
import { LevelLang } from "../../models/tables/level/level_lang";

export function getLevelLangUpsertQuery(levelLang: LevelLang): QueryInfo {
    const columns: SQLColumn[] = [
        { name: "id", value: levelLang.id },
        { name: "level_id", value: levelLang.levelId },
        { name: "lang_id", value: levelLang.langId },
        { name: "title", value: levelLang.title }
    ];

    const tableName = "level_lang";
    const query = generateUpsertQuery(tableName, columns, levelLang);
    return { tableName, query };
}

