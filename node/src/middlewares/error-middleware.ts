import { ApiError } from "../utils/api-error";

export function errorMiddleware(err: any, req: any, res: any, next: any) {
    console.error('[ErrorMiddleware]', err);
    const isProduction = process.env.NODE_ENV === 'production';

    if (err instanceof ApiError) {
        const shouldHideDetails = isProduction && err.statusCode >= 500;
        return res.status(err.statusCode).json({
            success: false,
            message: err.message,
            details: shouldHideDetails ? null : (err.details ?? null)
        });
    }

    // fallback — неожиданные ошибки
    res.status(500).json({
        success: false,
        message: "Internal server error",
        details: isProduction ? null : (err?.message ?? String(err))
    });
}
