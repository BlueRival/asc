// Who lets a pull request into the release queue. Only an admin of the repository does, and
// only by approving the commit that is the head of the pull request now. The write role is not
// enough, and the release bot never admits its own work.

/** One approval: who gave it, their role in the repository, and the commit it was given on. */
export interface Approval {
  readonly login: string;
  /** The role as GitHub gives a collaborator's permission: admin, write, read or none. */
  readonly role: string;
  readonly commit: string;
}

/** The admin whose approval of `head` lets the pull request in, or undefined. */
export function admittedBy(
  approvals: readonly Approval[],
  head: string,
  bot: string,
): string | undefined {
  return approvals.find(
    approval =>
      approval.role === 'admin' &&
      approval.login !== bot &&
      approval.commit === head,
  )?.login;
}
