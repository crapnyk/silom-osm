// Errors that map to an HTTP status. Services throw these; the app turns them into responses.
export class HttpError extends Error {
  constructor(readonly status: number, message: string, readonly code?: string) {
    super(message);
    this.name = new.target.name;
  }
}

export class BadRequestError extends HttpError {
  constructor(message: string) { super(400, message, 'bad-request'); }
}

export class NotFoundError extends HttpError {
  constructor(message: string) { super(404, message, 'not-found'); }
}

export class ConflictError extends HttpError {
  constructor(message: string) { super(409, message, 'conflict'); }
}

/** Well-formed input the domain cannot act on, e.g. an unknown building type. */
export class UnprocessableError extends HttpError {
  constructor(message: string, code: string) { super(422, message, code); }
}

export class UpstreamError extends HttpError {
  constructor(message: string) { super(502, message, 'upstream'); }
}

export class ServiceUnavailableError extends HttpError {
  constructor(message: string) { super(503, message, 'unavailable'); }
}
