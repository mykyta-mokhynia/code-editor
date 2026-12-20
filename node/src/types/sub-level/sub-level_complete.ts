import { SubLevel, SubLevelLang, SubLevelTask } from "../../models/tables";

export interface SubLevelComplete {
    subLevel: SubLevel;
    subLevelLangs: SubLevelLang[];
    subLevelTasks: SubLevelTask[];
}