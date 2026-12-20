import { AllLangAvailableData } from "../../business/coding_languages";

export interface SubLevelTask {
    id: number;
    subLevelId: number;
    codingLangId: number;
    langId: number;
    userStrokes: any; // Stroke[] - парсится из JSON
    correctStrokes: any | null; // Stroke[] - парсится из JSON
    availableBlocks: AllLangAvailableData[] | null; // AllLangAvailableData[] - парсится из JSON
    validationRules: unknown | null;
}   