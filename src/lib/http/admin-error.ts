/** An expected refusal from an admin operation, shown to staff as is. */
export class AdminError extends Error {
  constructor(public code: string, message: string, public status = 409) {
    super(message);
  }
}
