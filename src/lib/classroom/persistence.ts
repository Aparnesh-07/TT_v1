import type { SupabaseClient } from "@supabase/supabase-js";
import type { NoticeWithMappings } from "@/lib/classroom/resolver";
import type {
  ClassroomChangeNoticeRecord,
  ClassroomMappingRecord,
} from "@/types/database";

export async function loadNoticesWithMappings(
  supabase: SupabaseClient,
  userId: string
): Promise<NoticeWithMappings[]> {
  const { data: notices, error: noticeErr } = await supabase
    .from("classroom_change_notices")
    .select("*")
    .eq("user_id", userId)
    .order("valid_from", { ascending: false });

  if (noticeErr) {
    throw new Error(`Failed to load classroom notices: ${noticeErr.message}`);
  }

  const noticeRows = (notices ?? []) as ClassroomChangeNoticeRecord[];
  if (noticeRows.length === 0) return [];

  const noticeIds = noticeRows.map((n) => n.id);
  const { data: mappings, error: mapErr } = await supabase
    .from("classroom_mappings")
    .select("*")
    .in("notice_id", noticeIds)
    .order("original_room");

  if (mapErr) {
    throw new Error(`Failed to load classroom mappings: ${mapErr.message}`);
  }

  const mappingsByNotice = new Map<string, ClassroomMappingRecord[]>();
  for (const m of (mappings ?? []) as ClassroomMappingRecord[]) {
    const list = mappingsByNotice.get(m.notice_id) ?? [];
    list.push(m);
    mappingsByNotice.set(m.notice_id, list);
  }

  return noticeRows.map((n) => ({
    ...n,
    mappings: mappingsByNotice.get(n.id) ?? [],
  }));
}
