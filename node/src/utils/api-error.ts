export class ApiError extends Error {
    statusCode: number;
    details?: any;

    constructor(statusCode: number, message: string, details?: any) {
        super(message);
        this.statusCode = statusCode;
        this.details = details;
    }

    static badRequest(msg: string, details?: any) {
        return new ApiError(400, msg, details);
    }

    static unauthorized(msg = "Unauthorized") {
        return new ApiError(401, msg);
    }

    static forbidden(msg = "Forbidden") {
        return new ApiError(403, msg);
    }

    static notFound(msg = "Not Found") {
        return new ApiError(404, msg);
    }

    static internal(msg = "Internal server error", details?: any) {
        return new ApiError(500, msg, details);
    }
}
