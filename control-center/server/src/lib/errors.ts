export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export const badRequest = (message: string, code = "invalid_request") => new ApiError(400, code, message);
export const unauthorized = (message = "Authentication required.") => new ApiError(401, "unauthorized", message);
export const forbidden = (message = "You are not allowed to do this.") => new ApiError(403, "forbidden", message);
export const notFound = (message = "Not found.") => new ApiError(404, "not_found", message);
export const conflict = (message: string, code = "conflict") => new ApiError(409, code, message);
export const locked = (message = "The system is paused (emergency stop).") => new ApiError(423, "paused", message);
export const tooMany = (message = "Too many requests. Try again later.") => new ApiError(429, "rate_limited", message);
