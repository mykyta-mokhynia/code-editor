// Server functions
import { app, jsonParser } from "../../server";

// Database functions
import { selectQuery } from "../../db";

// MySQL table types
import { Section, SectionLang, Level, UserLevel, LevelLang } from "../../models/tables";

// Enums
import { Languages } from "../../models/enums/languages.enum";

// Errors
import { ApiError } from "../../utils/api-error";

// Types
import { LevelComplete, SectionComplete } from "../../types";

const DEFAULT_LANG_ID = Languages.ENGLISH;

function buildInClausePlaceholders(ids: number[]): string {
    return ids.map(() => '?').join(', ');
}

app.post('/getSectionComplete', jsonParser, async (req: any, res: any, next: any) => {
    const userId = Number(req.body.userId ?? req.query.userId);
    const courseId = Number(req.body.courseId ?? req.query.courseId);
    const langId = Number(req.body.langId ?? req.query.langId);

    if (!Number.isFinite(userId) || userId <= 0 ||
        !Number.isFinite(courseId) || courseId <= 0 ||
        !Number.isFinite(langId) || langId <= 0) {
        return next(ApiError.badRequest('We couldn’t load the course outline because some info was missing. Please refresh and try again.'));
    }

    try {
        const sectionsQuery = `
            SELECT
                s.id              AS section_id,
                s.course_id       AS course_id,
                s.order_num       AS order_num,
                sl.id             AS section_lang_id,
                sl.lang_id        AS section_lang_lang_id,
                sl.title          AS section_lang_title
            FROM course_section s
            LEFT JOIN course_section_lang sl
                ON sl.section_id = s.id
                AND (sl.lang_id = ? OR sl.lang_id = ?)
            WHERE s.course_id = ?
            ORDER BY s.order_num ASC;
        `;

        const sectionRows = await selectQuery(sectionsQuery, [langId, DEFAULT_LANG_ID, courseId]) as any[];

        if (!Array.isArray(sectionRows) || sectionRows.length === 0) {
            return res.status(200).json({ sections: [] });
        }

        const sectionMap: Record<number, SectionComplete> = {};

        for (const row of sectionRows) {
            const sectionId = row.sectionId;

            if (!sectionMap[sectionId]) {
                sectionMap[sectionId] = {
                    section: {
                        id: sectionId,
                        courseId: row.courseId,
                        orderNum: row.orderNum
                    } as Section,
                    sectionLangs: [],
                    levels: []
                };
            }

            if (row.sectionLangId) {
                const lang: SectionLang = {
                    id: row.sectionLangId,
                    sectionId,
                    langId: row.sectionLangLangId ?? DEFAULT_LANG_ID,
                    title: row.sectionLangTitle ?? ''
                };

                const list = sectionMap[sectionId].sectionLangs;
                if (!list.some(l => l.langId === lang.langId)) {
                    list.push(lang);
                }
            }
        }

        const sectionIds = Object.keys(sectionMap).map(Number);

        if (!sectionIds.length) {
            return res.status(200).json({ sections: [] });
        }

        const levelsQuery = `
            SELECT
                l.id            AS level_id,
                l.section_id    AS level_section_id,
                l.order_num     AS level_order_num,
                l.is_active     AS level_is_active,

                ll.id           AS level_lang_id,
                ll.lang_id      AS level_lang_lang_id,
                ll.title        AS level_lang_title,

                ul.id           AS user_level_id,
                ul.user_id      AS user_level_user_id,
                ul.is_complete  AS user_level_is_complete
            FROM level l
            LEFT JOIN level_lang ll
                ON ll.level_id = l.id
                AND (ll.lang_id = ? OR ll.lang_id = ?)
            LEFT JOIN user_level ul
                ON ul.level_id = l.id AND ul.user_id = ?
            WHERE l.section_id IN (${buildInClausePlaceholders(sectionIds)})
                AND l.is_active = 1
            ORDER BY l.section_id ASC, l.order_num ASC;
        `;

        const levelsRows = sectionIds.length
            ? await selectQuery(levelsQuery, [langId, DEFAULT_LANG_ID, userId, ...sectionIds]) as any[]
            : [];

        const levelMap: Record<number, LevelComplete> = {};

        for (const row of levelsRows) {
            const levelId = row.levelId;

            if (!levelMap[levelId]) {
                const level: Level = {
                    id: levelId,
                    sectionId: row.levelSectionId,
                    orderNum: row.levelOrderNum,
                    isActive: Boolean(row.levelIsActive)
                };

                const userLevel: UserLevel | null = row.userLevelId ? {
                    id: row.userLevelId,
                    levelId,
                    userId: row.userLevelUserId ?? userId,
                    isComplete: Boolean(row.userLevelIsComplete)
                } : null;

                levelMap[levelId] = {
                    level,
                    userLevel,
                    levelLangs: [],
                    subLevels: []
                };

                const sectionEntry = sectionMap[row.levelSectionId];
                if (sectionEntry) {
                    sectionEntry.levels.push(levelMap[levelId]);
                }
            }
        
            if (row.levelLangId) {
                const lang: LevelLang = {
                    id: row.levelLangId,
                    levelId,
                    langId: row.levelLangLangId ?? DEFAULT_LANG_ID,
                    title: row.levelLangTitle ?? ''
                };

                const list = levelMap[levelId].levelLangs;
                if (!list.some(l => l.langId === lang.langId)) {
                    list.push(lang);
                }
            }
        }

        res.status(200).json({
            sections: Object.values(sectionMap)
        });
    } catch (error: any) {
        console.error('[getSectionComplete] failed:', error);
        next(ApiError.internal('Error loading section data'));
    }
});