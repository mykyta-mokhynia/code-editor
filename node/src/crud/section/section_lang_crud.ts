import { QueryInfo, SQLColumn, generateUpsertQuery } from "../../db";
import { SectionLang } from "../../models/tables/section/section_lang";

export function getSectionLangUpsertQuery(sectionLang: SectionLang): QueryInfo {
    const columns: SQLColumn[] = [
        { name: "id", value: sectionLang.id },
        { name: "section_id", value: sectionLang.sectionId },
        { name: "lang_id", value: sectionLang.langId },
        { name: "title", value: sectionLang.title }
    ];

    const tableName = "course_section_lang";
    const query = generateUpsertQuery(tableName, columns, sectionLang);
    return { tableName, query };
}

