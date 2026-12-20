import { QueryInfo, SQLColumn, generateUpsertQuery } from "../../db";
import { SubLevelTask } from "../../models/tables/sub-level/sub_level_task";

function stringifyJson(value: unknown): string | null {
    if (value === null || value === undefined) {
        return null;
    }
    try {
        return JSON.stringify(value);
    } catch (error) {
        console.warn("Failed to stringify JSON payload for sub_level_task", error);
        return null;
    }
}

export function getSubLevelDataUpsertQuery(subLevelTask: SubLevelTask): QueryInfo {
    const columns: SQLColumn[] = [
        { name: "id", value: subLevelTask.id },
        { name: "sub_level_id", value: subLevelTask.subLevelId },
        { name: "coding_lang_id", value: subLevelTask.codingLangId },
        { name: "lang_id", value: subLevelTask.langId },
        { name: "user_strokes", value: stringifyJson(subLevelTask.userStrokes) },
        { name: "correct_strokes", value: stringifyJson(subLevelTask.correctStrokes) },
        { name: "available_blocks", value: stringifyJson(subLevelTask.availableBlocks) },
        { name: "validation_rules", value: stringifyJson(subLevelTask.validationRules) }
    ];

    const tableName = "sub_level_task";
    const query = generateUpsertQuery(tableName, columns, subLevelTask);
    return { tableName, query };
} 