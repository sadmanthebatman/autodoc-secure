/** An expected problem. Its message is shown to the user. */
export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}
export const notFound = (what: string) => new HttpError(404, `${what} not found`);
export const forbidden = (message = 'You do not have permission to do this') => new HttpError(403, message);
export const invalid = (message: string) => new HttpError(400, message);
