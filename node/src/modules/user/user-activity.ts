import { executeQuery, selectQuery } from "../../db";

let ensureActivityTablePromise: Promise<void> | null = null;

interface ActivityDayRow {
    activityDate: string;
}

export function ensureUserActivityTable(): Promise<void> {
    if (!ensureActivityTablePromise) {
        ensureActivityTablePromise = executeQuery(`
            CREATE TABLE IF NOT EXISTS user_activity_day (
                user_id INT NOT NULL,
                activity_date DATE NOT NULL,
                completed_levels INT NOT NULL DEFAULT 1,
                PRIMARY KEY (user_id, activity_date)
            )
        `).then((): void => undefined);
    }

    return ensureActivityTablePromise;
}

export async function recordUserActivityDay(userId: number): Promise<void> {
    await ensureUserActivityTable();

    await executeQuery(
        `
            INSERT INTO user_activity_day (user_id, activity_date, completed_levels)
            VALUES (?, UTC_DATE(), 1)
            ON DUPLICATE KEY UPDATE completed_levels = completed_levels + 1
        `,
        [userId]
    );
}

export async function calculateCurrentStreak(userId: number): Promise<number> {
    await ensureUserActivityTable();

    const activityRows = await selectQuery(
        `
            SELECT activity_date
            FROM user_activity_day
            WHERE user_id = ?
            ORDER BY activity_date DESC
        `,
        [userId],
        true
    ) as ActivityDayRow[];

    if (!activityRows?.length) {
        return 0;
    }

    const activityDays = new Set(
        activityRows
            .map(row => row.activityDate)
            .filter(Boolean)
    );

    const today = new Date();
    let streak = 0;

    for (;;) {
        const targetDate = new Date(Date.UTC(
            today.getUTCFullYear(),
            today.getUTCMonth(),
            today.getUTCDate() - streak
        ));
        const isoDay = targetDate.toISOString().slice(0, 10);

        if (!activityDays.has(isoDay)) {
            break;
        }

        streak += 1;
    }

    return streak;
}
