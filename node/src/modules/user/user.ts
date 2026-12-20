// Server functions
import { app, jsonParser } from "../../server";

// Database functions
import { executeQuery, selectQuery } from "../../db";

// CRUD helpers
import { getUserUpsertQuery } from "../../crud/user/user_crud";

// Firebase helpers
import { createAuthUser, sendPasswordResetEmail, verifyFirebaseUser } from "../../firebase-auth";

// Tables & types
import { User } from "../../models/tables";
import { UserComplete } from "../../types";

// Enums
import { Languages } from "../../models/enums/languages.enum";

// Errors
import { ApiError } from "../../utils/api-error";

const DEFAULT_LANGUAGE_ID = Languages.ENGLISH;

const languageStringToId: Record<string, number> = {
    ENGLISH: Languages.ENGLISH,
    FRENCH: Languages.FRENCH
};

function resolveLanguageId(value: unknown): number {
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
        return value;
    }

    if (typeof value === 'string') {
        const trimmed = value.trim();
        const numeric = Number(trimmed);
        if (Number.isFinite(numeric) && numeric > 0) {
            return numeric;
        }

        const upper = trimmed.toUpperCase();
        if (languageStringToId[upper]) {
            return languageStringToId[upper];
        }
    }

    return DEFAULT_LANGUAGE_ID;
}

async function fetchSingleRow<T>(query: string, params: any[] = []): Promise<T | null> {
    const rows = await selectQuery(query, params) as any;
    if (Array.isArray(rows)) {
        return (rows[0] ?? null) as T | null;
    }

    return (rows ?? null) as T | null;
}

function sanitizeUser(user: User) {
    const { id, uid, email, nickname, lastLangId, iconId, isAdmin, theme } = user;
    return { id, uid, email, nickname, lastLangId, iconId, isAdmin, theme };
}

app.post('/testConnection', jsonParser, async (_req: any, res: any, next: any) => {
    try {
        res.status(200).json({ message: 'success' });
    } catch (error: any) {
        console.error('[testConnection] failed:', error);
        next(ApiError.internal('Server error'));
    }
});

app.post('/createUser', jsonParser, async (req: any, res: any, next: any) => {
    try {
        const { email, password, nickname } = req.body ?? {};

        if (!email || !password) {
            return next(ApiError.badRequest('Email and password are required'));
        }

        const existingUser = await fetchSingleRow<User>(
            `SELECT * FROM user WHERE email = ? LIMIT 1`,
            [email]
        );

        if (existingUser) {
            return next(ApiError.badRequest('User with this email already exists'));
        }

        const user: User = {
            id: 0,
            uid: '',
            email,
            nickname: nickname?.trim() || email.split('@')[0],
            lastLangId: DEFAULT_LANGUAGE_ID,
            iconId: 1,
            isAdmin: false
        };

        await createAuthUser(user, password);

        const query = getUserUpsertQuery(user).query;
        await executeQuery(query);

        res.status(200).json({ message: 'User created successfully', user: sanitizeUser(user) });
    } catch (error: any) {
        console.error('[createUser] failed:', error);
        next(ApiError.internal('Error creating user'));
    }
});

app.post('/login', jsonParser, async (req: any, res: any, next: any) => {
    try {
        const { email, password, idToken, uid } = req.body ?? {};

        if (!email || !idToken || !uid) {
            return next(ApiError.badRequest('Email, uid and idToken are required'));
        }

        try {
            const decoded = await verifyFirebaseUser(idToken, uid);
            const tokenEmail = (decoded.email ?? '').toLowerCase();
            const normalizedEmail = String(email).toLowerCase();

            if (!tokenEmail || tokenEmail !== normalizedEmail) {
                return next(ApiError.unauthorized('Authentication token does not match provided email'));
            }
        } catch (_error) {
            return next(ApiError.unauthorized('Invalid authentication token'));
        }

        const user = await fetchSingleRow<User>(
            `SELECT * FROM user WHERE uid = ? LIMIT 1`,
            [uid]
        );

        if (!user) {
            return next(ApiError.unauthorized('Invalid email or password'));
        }

        res.status(200).json({
            message: 'Login successful',
            user: sanitizeUser(user)
        });
    } catch (error: any) {
        console.error('[login] failed:', error);
        next(ApiError.internal('Internal server error', error));
    }
});

app.post('/forgotPassword', jsonParser, async (req: any, res: any, next: any) => {
    try {
        const rawEmail = req.body?.email;
        const email = typeof rawEmail === 'string' ? rawEmail.trim() : '';

        if (!email) {
            return next(ApiError.badRequest('Email is required'));
        }

        await sendPasswordResetEmail(email);
        res.status(200).json({ message: 'Password reset email sent successfully' });
    } catch (error: any) {
        console.error('[forgotPassword] failed:', error);
        if (error?.code === 'auth/user-not-found') {
            return next(ApiError.notFound('No account found for this email'));
        }

        if (typeof error?.message === 'string' && error.message.includes('SMTP is not configured')) {
            return next(ApiError.internal('Password reset email is not configured on the server'));
        }

        next(ApiError.internal('Failed to send password reset email'));
    }
});

app.post('/getOrCreateUserComplete', jsonParser, async (req: any, res: any, next: any) => {
    const { uid, idToken, languageId } = req.body ?? {};

    if (!uid || !idToken) {
        return next(ApiError.badRequest('Missing uid or idToken'));
    }

    try {
        const decoded = await verifyFirebaseUser(idToken, uid);
        const email = decoded.email;

        if (!email) {
            return next(ApiError.badRequest('No email in Firebase token'));
        }

        let user = await fetchSingleRow<User>(
            `SELECT * FROM user WHERE uid = ? LIMIT 1`,
            [uid]
        );

        if (!user) {
            const newUser: User = {
                id: 0,
                uid,
                email,
                nickname: email.split('@')[0],
                lastLangId: resolveLanguageId(languageId),
                iconId: 1,
                isAdmin: false
            };

            await executeQuery(getUserUpsertQuery(newUser).query);
            user = await fetchSingleRow<User>(
                `SELECT * FROM user WHERE uid = ? LIMIT 1`,
                [uid]
            );
        }

        if (!user) {
            return next(ApiError.internal('Failed to load user data'));
        }

        const userComplete: UserComplete = {
            user
        };

        res.status(200).json(userComplete);
    } catch (error: any) {
        console.error('[getOrCreateUserComplete] failed:', error);
        next(ApiError.internal('Failed to get or create user'));
    }
});

app.post('/updateUserProfile', jsonParser, async (req: any, res: any, next: any) => {
    const { uid, idToken, nickname, iconId, theme } = req.body ?? {};

    if (!uid || !idToken) {
        return next(ApiError.badRequest('Missing uid or idToken'));
    }

    try {
        await verifyFirebaseUser(idToken, uid);

        const existingUser = await fetchSingleRow<User>(
            `SELECT * FROM user WHERE uid = ? LIMIT 1`,
            [uid]
        );

        if (!existingUser) {
            return next(ApiError.notFound('User not found'));
        }

        const updatedUser: User = {
            ...existingUser,
            nickname: nickname !== undefined ? nickname.trim() : existingUser.nickname,
            iconId: iconId !== undefined ? Number(iconId) : existingUser.iconId,
            theme: theme !== undefined ? theme : existingUser.theme
        };

        const { query } = getUserUpsertQuery(updatedUser);
        const result = await executeQuery(query);

        res.status(200).json({
            message: 'Profile updated successfully',
            user: sanitizeUser(updatedUser)
        });
    } catch (error: any) {
        console.error('[updateUserProfile] failed:', error);
        next(ApiError.internal('Failed to update user profile'));
    }
});
app.post('/updateUserLastLanguageId', jsonParser, async (req: any, res: any, next: any) => {
    const { uid, idToken, languageId } = req.body ?? {};

    if (!uid || !idToken || languageId === undefined) {
        return next(ApiError.badRequest('Missing uid, idToken, or languageId'));
    }

    try {
        await verifyFirebaseUser(idToken, uid);

        const existingUser = await fetchSingleRow<User>(
            `SELECT * FROM user WHERE uid = ? LIMIT 1`,
            [uid]
        );

        if (!existingUser) {
            return next(ApiError.notFound('User not found'));
        }

        const updatedUser: User = {
            ...existingUser,
            lastLangId: Number(languageId)
        };

        const { query } = getUserUpsertQuery(updatedUser);
        await executeQuery(query);

        res.status(200).json({ message: 'Language updated successfully' });
    } catch (error: any) {
        console.error('[updateUserLastLanguageId] failed:', error);
        next(ApiError.internal('Failed to update language preference'));
    }
});
