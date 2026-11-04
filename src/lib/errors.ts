// Errors whose message is safe to show to the user. Anything else is logged
// and replaced with a generic message.
export class DomainError extends Error {
  constructor(
    message: string,
    public readonly fieldErrors?: Record<string, string>,
  ) {
    super(message);
    this.name = "DomainError";
  }
}

export class ForbiddenError extends DomainError {
  constructor(message = "You do not have permission to do that.") {
    super(message);
    this.name = "ForbiddenError";
  }
}

// Also used for records outside the actor's scope, so that existence is not
// disclosed to someone who may not see the record.
export class NotFoundError extends DomainError {
  constructor(message = "Not found.") {
    super(message);
    this.name = "NotFoundError";
  }
}

export class ConflictError extends DomainError {
  constructor(message: string) {
    super(message);
    this.name = "ConflictError";
  }
}

export function pgConstraint(error: unknown): string | undefined {
  // Prisma wraps driver errors differently across versions, so inspect the text.
  const text = error instanceof Error ? `${error.message} ${JSON.stringify(error)}` : "";
  return text.match(/allocation_no_(?:bed|student)_overlap|invoice_amounts/)?.[0];
}
