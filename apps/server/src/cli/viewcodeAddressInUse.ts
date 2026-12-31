import * as Predicate from "effect/Predicate";

/** A listen that failed because something already holds the address. */
// Upstream wraps the listen failure in a CLI usage error whose cause is the ServeError.
export function isAddressInUse(error: unknown): boolean {
  if (Predicate.isTagged(error, "UserError") && Predicate.hasProperty(error, "cause")) {
    return isAddressInUse(error.cause);
  }
  return (
    Predicate.isTagged(error, "ServeError") &&
    Predicate.hasProperty(error, "cause") &&
    Predicate.hasProperty(error.cause, "code") &&
    error.cause.code === "EADDRINUSE"
  );
}

export function addressInUseMessage(port: number): string {
  return `Port ${port} is already in use. Stop what is using it, or start ViewCode on another port with --port <number>.`;
}
