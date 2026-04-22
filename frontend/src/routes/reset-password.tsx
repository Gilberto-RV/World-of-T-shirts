import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiFetch } from "@/lib/api";
import logo from "@/assets/world-of-tshirts-logo.svg";

export const Route = createFileRoute("/reset-password")({
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const navigate = useNavigate();
  const token = useMemo(() => new URLSearchParams(window.location.search).get("token") ?? "", []);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    const fd = new FormData(e.currentTarget);
    try {
      const data = await apiFetch<{ ok: boolean; message?: string }>("/api/auth/password-reset/confirm", {
        method: "POST",
        body: JSON.stringify({
          token,
          password: fd.get("password") as string,
          confirm_password: fd.get("confirm_password") as string,
        }),
      });
      toast.success(data.message ?? "Contrasena actualizada");
      navigate({ to: "/auth" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo actualizar la contrasena");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-screen grid-cols-1 lg:grid-cols-2">
      <div className="hidden bg-secondary lg:block">
        <div className="flex h-full flex-col justify-between p-12">
          <Link to="/" aria-label="World of T-Shirts">
            <img src={logo} alt="World of T-Shirts" className="h-12 w-auto" />
          </Link>
          <div>
            <h1 className="font-display text-5xl leading-tight">Vuelve a tu cuenta.</h1>
            <p className="mt-4 max-w-sm text-sm text-muted-foreground">
              Cambia tu contrasena con una liga local de un solo uso.
            </p>
          </div>
          <div className="text-xs text-muted-foreground">World of T-shirts</div>
        </div>
      </div>

      <div className="flex flex-col items-center justify-center p-8">
        <div className="w-full max-w-sm">
          <Link to="/" className="mb-8 inline-block lg:hidden" aria-label="World of T-Shirts">
            <img src={logo} alt="World of T-Shirts" className="h-12 w-auto" />
          </Link>
          <h2 className="font-display text-3xl">Nueva contrasena</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Usa una combinacion segura con mayusculas, minusculas, numero y caracter especial.
          </p>

          {!token ? (
            <div className="mt-6 border border-border bg-secondary/40 p-4 text-sm">
              <p>La liga no tiene token de recuperacion.</p>
              <Button asChild variant="outline" className="mt-4 w-full rounded-none">
                <Link to="/auth">Solicitar otra liga</Link>
              </Button>
            </div>
          ) : (
            <form onSubmit={submit} className="mt-6 space-y-4">
              <div className="space-y-2">
                <Label htmlFor="password">Contrasena</Label>
                <Input id="password" name="password" type="password" required className="rounded-none" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="confirm_password">Confirmar contrasena</Label>
                <Input
                  id="confirm_password"
                  name="confirm_password"
                  type="password"
                  required
                  className="rounded-none"
                />
              </div>
              <Button type="submit" disabled={busy} className="w-full rounded-none" size="lg">
                {busy ? "Guardando..." : "Actualizar contrasena"}
              </Button>
              <Button asChild variant="ghost" className="w-full rounded-none">
                <Link to="/auth">Volver a entrar</Link>
              </Button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
