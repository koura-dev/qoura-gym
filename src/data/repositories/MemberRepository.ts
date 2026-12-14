import type { Member } from "@/domain/models";

export interface MemberRepository {
  getById(id: string): Promise<Member | null>;
  list(): Promise<Member[]>;
  save(member: Member): Promise<void>;
  archive(id: string, archivedAt: string): Promise<void>;
}
