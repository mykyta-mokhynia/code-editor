import { Level, LevelLang, UserLevel } from "../../models/tables";
import { SubLevelComplete } from "../sub-level/sub-level_complete";

export interface LevelComplete {
    level: Level;
    userLevel: UserLevel | null;
    levelLangs: LevelLang[];
    subLevels: SubLevelComplete[];
}