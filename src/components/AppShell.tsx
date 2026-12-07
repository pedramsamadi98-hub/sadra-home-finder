import { Link, useRouter, useRouterState } from "@tanstack/react-router";
import {
  Archive,
  BarChart3,
  MoreHorizontal,
  BellRing,
  Images,
  LayoutDashboard,
  List,
  Moon,
  Plus,
  ShieldCheck,
  UserRound,
  Sun,
  LogOut,
  Users,
} from "lucide-react";
import type { ReactNode } from "react";
import { toast } from "sonner";

import logoIcon from "@/assets/sadra-icon.png";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useTheme } from "@/hooks/useTheme";
import { supabase } from "@/integrations/supabase/client";
import { useRole } from "@/lib/roles";

// Two rows of four; the last slot opens «بیشتر» with the remaining pages.
const adminNav = [
  { to: "/", label: "داشبورد", icon: LayoutDashboard },
  { to: "/listings", label: "املاک", icon: List },
  { to: "/archive", label: "آرشیو", icon: Archive },
  { to: "/listings/new", label: "ثبت ملک", icon: Plus },
  { to: "/brokers", label: "دلال‌ها", icon: Users },
  { to: "/customers", label: "مشتری‌ها", icon: UserRound },
  { to: "/listings/batch", label: "ورود گروهی", icon: Images },
] as const;

const moreNav = [
  { to: "/reports", label: "آمار", icon: BarChart3 },
  { to: "/reminders", label: "یادآورها", icon: BellRing },
  { to: "/users", label: "همکارها", icon: ShieldCheck },
] as const;

const collaboratorNav = [
  { to: "/", label: "داشبورد", icon: LayoutDashboard },
  { to: "/listings", label: "املاک", icon: List },
  { to: "/listings/new", label: "ثبت ملک", icon: Plus },
] as const;

export function AppShell({
  title,
  subtitle,
  brand,
  children,
  action,
}: {
  title: string;
  subtitle?: string;
  brand?: { title: string; subtitle?: string };
  children: ReactNode;
  action?: ReactNode;
}) {
  const { theme, toggle } = useTheme();
  const router = useRouter();
  const { isAdmin } = useRole();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const navItems: ReadonlyArray<{ to: string; label: string; icon: typeof List }> = isAdmin
    ? adminNav
    : collaboratorNav;

  async function signOut() {
    await supabase.auth.signOut();
    toast.success("از حساب خارج شدید");
    router.navigate({ to: "/auth" });
  }

  return (
    <div
      className={`min-h-screen bg-background ${
        isAdmin
          ? "pb-[calc(13rem+env(safe-area-inset-bottom))]"
          : "pb-[calc(6rem+env(safe-area-inset-bottom))]"
      }`}
    >
      <header className="sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-3">
          <img
            src={logoIcon}
            alt="لوگوی صدرا ملک"
            width={512}
            height={512}
            className="size-10 shrink-0 rounded-xl"
          />
          {brand ? (
            <div className="shrink-0 leading-tight">
              <p className="text-lg font-bold text-primary">{brand.title}</p>
              {brand.subtitle ? (
                <p className="text-[11px] font-light text-foreground/80">{brand.subtitle}</p>
              ) : null}
            </div>
          ) : null}
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-base font-bold">{title}</h1>
            {subtitle ? (
              <p className="truncate text-xs text-muted-foreground">{subtitle}</p>
            ) : null}
          </div>
          {action}
          <button
            type="button"
            onClick={toggle}
            aria-label="تغییر پوسته"
            className="flex size-9 items-center justify-center rounded-lg border border-border text-muted-foreground transition-colors hover:bg-secondary"
          >
            {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </button>
          <button
            type="button"
            onClick={signOut}
            aria-label="خروج"
            className="flex size-9 items-center justify-center rounded-lg border border-border text-muted-foreground transition-colors hover:bg-secondary"
          >
            <LogOut className="size-4" />
          </button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl px-4 py-4">{children}</main>

      <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-background/95 backdrop-blur-md">
        <div
          className="mx-auto grid max-w-3xl gap-1 px-2 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))]"
          style={{
            gridTemplateColumns: `repeat(${Math.min(navItems.length + (isAdmin ? 1 : 0), 4)}, minmax(0, 1fr))`,
          }}
        >
          {navItems.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              activeOptions={{ exact: item.to === "/" }}
              className="flex min-w-0 flex-col items-center gap-1 rounded-xl py-2 text-[10px] text-muted-foreground transition-colors"
              activeProps={{ className: "!text-primary bg-primary/10 font-semibold" }}
            >
              <item.icon className="size-5" />
              <span className="w-full truncate text-center">{item.label}</span>
            </Link>
          ))}
          {isAdmin ? (
            <DropdownMenu dir="rtl">
              <DropdownMenuTrigger
                className={`flex min-w-0 flex-col items-center gap-1 rounded-xl py-2 text-[10px] text-muted-foreground transition-colors ${
                  moreNav.some((item) => pathname.startsWith(item.to))
                    ? "!text-primary bg-primary/10 font-semibold"
                    : ""
                }`}
              >
                <MoreHorizontal className="size-5" />
                <span className="w-full truncate text-center">بیشتر</span>
              </DropdownMenuTrigger>
              <DropdownMenuContent side="top" align="end" className="min-w-40">
                {moreNav.map((item) => (
                  <DropdownMenuItem key={item.to} asChild>
                    <Link to={item.to} className="flex items-center gap-2">
                      <item.icon className="size-4" />
                      {item.label}
                    </Link>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
      </nav>
    </div>
  );
}
