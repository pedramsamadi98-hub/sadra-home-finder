import { useQuery } from "@tanstack/react-query";

import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";

export type AppRole = "admin" | "collaborator";

export const ROLE_LABELS: Record<AppRole, string> = {
  admin: "مدیر",
  collaborator: "همکار",
};

export interface Member {
  id: string;
  email: string | null;
  full_name: string | null;
  is_active: boolean;
  created_at: string;
  role: AppRole;
}

export async function fetchMyAccess(): Promise<{ role: AppRole | null; isActive: boolean }> {
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error) throw error;
  if (!user) return { role: null, isActive: false };
  const [rolesRes, profileRes] = await Promise.all([
    supabase.from("user_roles").select("role").eq("user_id", user.id),
    supabase.from("profiles").select("is_active").eq("id", user.id).maybeSingle(),
  ]);
  if (rolesRes.error) throw rolesRes.error;
  if (profileRes.error) throw profileRes.error;

  const roles = (rolesRes.data ?? []).map((row) => row.role as AppRole);
  const role: AppRole | null = roles.includes("admin")
    ? "admin"
    : roles.includes("collaborator")
      ? "collaborator"
      : null;

  return { role, isActive: profileRes.data?.is_active === true };
}

export function useRole() {
  const { user, loading: authLoading } = useAuth();
  const query = useQuery({
    queryKey: ["my-access", user?.id],
    queryFn: fetchMyAccess,
    enabled: Boolean(user),
    staleTime: 60_000,
  });

  return {
    role: query.data?.role ?? null,
    isAdmin: Boolean(user && query.data?.isActive && query.data.role === "admin"),
    isCollaborator: Boolean(user && query.data?.isActive && query.data.role === "collaborator"),
    isActive: Boolean(user && query.data?.isActive),
    loading: authLoading || Boolean(user && query.isLoading),
  };
}

export async function fetchMembers(): Promise<Member[]> {
  const [profiles, roles] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, email, full_name, is_active, created_at")
      .order("created_at", { ascending: true }),
    supabase.from("user_roles").select("user_id, role"),
  ]);
  if (profiles.error) throw profiles.error;
  if (roles.error) throw roles.error;

  const roleMap = new Map<string, AppRole>();
  for (const row of roles.data ?? []) {
    const current = roleMap.get(row.user_id);
    if (current === "admin") continue;
    roleMap.set(row.user_id, row.role as AppRole);
  }

  return (profiles.data ?? []).map((profile) => ({
    ...profile,
    role: roleMap.get(profile.id) ?? "collaborator",
  })) as Member[];
}

export async function setMemberActive(userId: string, isActive: boolean) {
  const { error } = await supabase
    .from("profiles")
    .update({ is_active: isActive })
    .eq("id", userId);
  if (error) throw error;
}

export async function setMemberRole(userId: string, role: AppRole) {
  const { error: delError } = await supabase.from("user_roles").delete().eq("user_id", userId);
  if (delError) throw delError;
  const { error } = await supabase.from("user_roles").insert({ user_id: userId, role });
  if (error) throw error;
}
