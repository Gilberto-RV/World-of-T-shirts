import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";
import { useAuth, type AppRole } from "@/hooks/useAuth";
import { SiteHeader, SiteFooter } from "@/components/site-chrome";
import { Button } from "@/components/ui/button";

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
      <div className="mx-auto max-w-7xl px-6 py-12">
        <span className="eyebrow text-muted-foreground">{eyebrow}</span>
        <h1 className="mt-2 text-5xl">{title}</h1>
        <div className="mt-12">{children}</div>
      </div>
      <SiteFooter />
    </div>
  );
}

export function StatCard({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="border border-border p-6">
      <div className="eyebrow text-muted-foreground">{label}</div>
      <div className="mt-3 font-display text-4xl">{value}</div>
      {hint && <div className="mt-2 text-xs text-muted-foreground">{hint}</div>}
    </div>
  );
}
