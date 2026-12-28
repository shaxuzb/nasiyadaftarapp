export type OrganizationSelectionBackAction<T> =
  | { type: "restore"; organization: T }
  | { type: "logout" };

export function getOrganizationSelectionBackAction<T>(
  organization: T | null,
): OrganizationSelectionBackAction<T> {
  return organization
    ? { type: "restore", organization }
    : { type: "logout" };
}

/**
 * The shops to work with after asking the server. An empty answer while the
 * sign-in (or the saved session) listed shops is not taken as "no shops":
 * that sent an owner to "create a shop" and into a new, empty one.
 */
export function organizationsToUse<T>(fetched: readonly T[], known: readonly T[] | undefined): T[] {
  return fetched.length === 0 && known?.length ? [...known] : [...fetched];
}

/** The shop the user was last in, from what is kept with the session. */
export function savedOrganization<T extends { id: number }>(
  user: { organizationId?: number | null; organizations?: readonly T[] | null } | null | undefined,
): T | null {
  if (!user || typeof user.organizationId !== "number") return null;
  return user.organizations?.find((organization) => organization.id === user.organizationId) ?? null;
}
