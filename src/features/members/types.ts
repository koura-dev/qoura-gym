export type MemberFilter =
  | "all"
  | "active"
  | "expiring"
  | "expired"
  | "frozen"
  | "balanceDue";

export type MemberSort = "newest" | "name" | "expiration" | "plan";
