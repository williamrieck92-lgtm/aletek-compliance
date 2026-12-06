export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}
export const forbid = (msg = 'Not permitted') => new HttpError(403, msg);
export const bad = (msg: string) => new HttpError(400, msg);
export const notFound = (what = 'Not found') => new HttpError(404, what);
