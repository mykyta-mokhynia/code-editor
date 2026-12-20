import { selectQuery } from "../../db";
import { app, jsonParser } from "../../server";
import { ApiError } from "../../utils/api-error";
import { calculateCurrentStreak } from "./user-activity";

interface LeaderboardRow {
    userId: number;
    nickname: string;
    iconId: number | null;
    completedLevels: number;
    completedCourses: number;
    points: number;
}

interface LeaderboardEntry extends LeaderboardRow {
    rank: number;
}

interface CurrentUserEntry extends LeaderboardRow {
    rank: number | null;
    currentStreak: number;
}

const LEADERBOARD_LIMIT = 200;
type LeaderboardCategory = 'all' | 'web' | 'game' | 'mobile' | 'ai';

function normalizeCategory(value: unknown): LeaderboardCategory {
    if (typeof value !== 'string') {
        return 'all';
    }

    const normalized = value.trim().toLowerCase();
    switch (normalized) {
        case 'web':
        case 'game':
        case 'mobile':
        case 'ai':
            return normalized;
        default:
            return 'all';
    }
}

function getCategoryFilterSql(category: LeaderboardCategory): string {
    const titleExpr = "LOWER(COALESCE(cl.title, ''))";

    switch (category) {
        case 'web':
            return `AND ${titleExpr} REGEXP 'web|html|css|javascript|frontend|backend|react|angular|node'`;
        case 'game':
            return `AND ${titleExpr} REGEXP 'game|unity|unreal|godot|roblox'`;
        case 'mobile':
            return `AND ${titleExpr} REGEXP 'mobile|android|ios|flutter|react native|swift|kotlin'`;
        case 'ai':
            return `AND ${titleExpr} REGEXP 'ai|ml|machine learning|data|python'`;
        default:
            return '';
    }
}

app.post('/getLeaderboard', jsonParser, async (req: any, res: any, next: any) => {
    const rawCurrentUserId = req.body.currentUserId ?? req.query.currentUserId;
    const currentUserId = rawCurrentUserId == null ? null : Number(rawCurrentUserId);
    const category = normalizeCategory(req.body.category ?? req.query.category);
    const categoryFilterSql = getCategoryFilterSql(category);

    if (rawCurrentUserId != null && (!Number.isFinite(currentUserId) || currentUserId <= 0)) {
        return next(ApiError.badRequest('currentUserId must be a positive number'));
    }

    try {
        const leaderboardRows = await selectQuery(
            `
                SELECT
                    u.id AS user_id,
                    u.nickname AS nickname,
                    u.icon_id AS icon_id,
                    COUNT(*) AS completed_levels,
                    COUNT(DISTINCT c.id) AS completed_courses,
                    COALESCE(SUM(COALESCE(c.difficulty, 1)), 0) AS points
                FROM user_level ul
                INNER JOIN level l ON l.id = ul.level_id AND l.is_active = 1
                INNER JOIN course_section cs ON cs.id = l.section_id
                INNER JOIN course c ON c.id = cs.course_id AND c.is_published = 1
                LEFT JOIN course_lang cl
                    ON cl.id = (
                        SELECT cl2.id
                        FROM course_lang cl2
                        WHERE cl2.course_id = c.id
                        ORDER BY (cl2.lang_id = 1) DESC, cl2.id ASC
                        LIMIT 1
                    )
                INNER JOIN user u ON u.id = ul.user_id
                WHERE ul.is_complete = 1
                ${categoryFilterSql}
                GROUP BY u.id, u.nickname, u.icon_id
                ORDER BY points DESC, completed_levels DESC, u.nickname ASC
            `,
            true
        ) as LeaderboardRow[];

        const rankedLeaderboard: LeaderboardEntry[] = (leaderboardRows ?? []).map((row, index) => ({
            ...row,
            rank: index + 1,
            completedLevels: Number(row.completedLevels ?? 0),
            completedCourses: Number(row.completedCourses ?? 0),
            points: Number(row.points ?? 0)
        }));

        let currentUser: CurrentUserEntry | null = null;

        if (currentUserId) {
            const currentStreak = await calculateCurrentStreak(currentUserId);
            const rankedCurrentUser = rankedLeaderboard.find(entry => entry.userId === currentUserId);

            if (rankedCurrentUser) {
                currentUser = {
                    ...rankedCurrentUser,
                    currentStreak
                };
            } else {
                const userRows = await selectQuery(
                    `
                        SELECT
                            id AS user_id,
                            nickname,
                            icon_id
                        FROM user
                        WHERE id = ?
                        LIMIT 1
                    `,
                    [currentUserId],
                    true
                ) as LeaderboardRow[];

                const user = userRows?.[0];
                if (user) {
                    currentUser = {
                        userId: user.userId,
                        nickname: user.nickname,
                        iconId: user.iconId ?? null,
                        completedLevels: 0,
                        completedCourses: 0,
                        points: 0,
                        rank: null,
                        currentStreak
                    };
                }
            }
        }

        res.status(200).json({
            success: true,
            data: {
                leaderboard: rankedLeaderboard.slice(0, LEADERBOARD_LIMIT),
                currentUser,
                totalUsers: rankedLeaderboard.length,
                limit: LEADERBOARD_LIMIT,
                category
            }
        });
    } catch (error: any) {
        console.error('[getLeaderboard] failed:', error);
        next(ApiError.internal('Error loading leaderboard'));
    }
});
