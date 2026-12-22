// An error that maps to a specific HTTP response. Anything else becomes a 500.
export class HttpError extends Error {
    constructor(status, message, extra = {}) {
        super(message);
        this.status = status;
        this.extra = extra;
    }
}
