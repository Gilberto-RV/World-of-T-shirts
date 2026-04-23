import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";
import { useAuth, type AppRole } from "@/hooks/useAuth";
import { SiteHeader, SiteFooter } from "@/components/site-chrome";
import { Button } from "@/components/ui/button";
import type { LucideIcon } from "lucide-react";

export function RoleGuard({ role, title, eyebrow, children }: { role: AppRole; title: string; eyebrow: string; children: ReactNode }) {
  const { user, hasRole, loading } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (!loading && !user) navigate({ to: "/auth" });
  }, [loading, user, navigate]);

  if (loading || !user) {
    return <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">Cargando...</div>;
  }

  if (!hasRole(role)) {
    return (
      <div className="min-h-screen bg-background">
        <SiteHeader />
        <div className="mx-auto max-w-xl px-6 py-32 text-center">
          <span className="eyebrow text-muted-foreground">Acceso restringido</span>
          <h1 className="mt-4 text-4xl">Sin permisos</h1>
          <p className="mt-4 text-sm text-muted-foreground">
            Esta seccion requiere el rol <span className="font-medium text-foreground">{role}</span>. Pide a un administrador que te lo asigne.
          </p>
          <Link to="/" className="mt-8 inline-block"><Button variant="outline" className="rounded-none">Volver al inicio</Button></Link>
        </div>
        <SiteFooter />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />
      <div className="mx-auto max-w-[1440px] px-6 py-12">
        <span className="eyebrow text-muted-foreground">{eyebrow}</span>
        <h1 className="mt-2 text-5xl">{title}</h1>
        <div className="mt-12">{children}</div>
      </div>
      <SiteFooter />
    </div>
  );
}

type StatVariant = "default" | "revenue" | "orders" | "users" | "health" | "warning" | "info" | "success";

const variantStyles: Record<StatVariant, { bg: string; border: string; accent: string }> = {
  default:  { bg: "bg-card",           border: "border-border", accent: "text-foreground" },
  revenue:  { bg: "bg-secondary/50",   border: "border-border", accent: "text-foreground" },
  orders:   { bg: "bg-secondary/50",   border: "border-border", accent: "text-foreground" },
  users:    { bg: "bg-secondary/50",   border: "border-border", accent: "text-foreground" },
  health:   { bg: "bg-secondary/50",   border: "border-border", accent: "text-foreground" },
  warning:  { bg: "bg-accent/30",      border: "border-border", accent: "text-foreground" },
  info:     { bg: "bg-secondary/50",   border: "border-border", accent: "text-foreground" },
  success:  { bg: "bg-secondary/50",   border: "border-border", accent: "text-foreground" },
};

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  variant = "default",
  trend,
}: {
  label: string;
  value: string;
  hint?: string;
  icon?: LucideIcon;
  variant?: StatVariant;
  trend?: "up" | "down" | "neutral";
}) {
  const s = variantStyles[variant];
  return (
    <div
      className={`relative overflow-hidden rounded-lg border p-5 transition-all duration-300 hover:shadow-soft ${s.bg} ${s.border}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="text-[11px] font-semibold uppercase tracking-[0.15em] text-muted-foreground">{label}</div>
          <div className="mt-2 truncate font-display text-3xl leading-none text-foreground">{value}</div>
        </div>
        {Icon && (
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border bg-background/60">
            <Icon className="h-5 w-5 text-muted-foreground" />
          </div>
        )}
      </div>
      {(hint || trend) && (
        <div className="mt-3 flex items-center gap-2">
          {trend && (
            <span className="text-xs font-medium text-muted-foreground">
              {trend === "up" ? "↑" : trend === "down" ? "↓" : "→"}
            </span>
          )}
          {hint && <span className="truncate text-xs text-muted-foreground">{hint}</span>}
        </div>
      )}
    </div>
  );
}
