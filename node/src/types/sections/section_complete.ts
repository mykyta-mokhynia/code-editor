import { Section, SectionLang } from "../../models/tables";
import { LevelComplete } from "../level/level_complete";

export interface SectionComplete {
    section: Section;
    sectionLangs: SectionLang[];
    levels: LevelComplete[];
}