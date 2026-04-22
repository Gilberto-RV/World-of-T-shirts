import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import logo from "@/assets/world-of-tshirts-logo.svg";

export const Route = createFileRoute("/auth")({
  component: AuthPage,
});

function landingRouteForRoles(roles: string[]): "/admin" | "/profile" {
  return roles.includes("admin") ? "/admin" : "/profile";
}

function AuthPage() {
  const navigate = useNavigate();
  const { user, loading, refresh } = useAuth();
  const [busy, setBusy] = useState(false);
  const [resetNotice, setResetNotice] = useState("");
  const [signUpPassword, setSignUpPassword] = useState("");
  const [signInPassword, setSignInPassword] = useState("");
  const [loginHint, setLoginHint] = useState("");

  useEffect(() => {
    if (!loading && user) navigate({ to: landingRouteForRoles(user.roles ?? []) });
  }, [loading, user, navigate]);

  const signUpStrength = useMemo(() => passwordStrength(signUpPassword), [signUpPassword]);
  const signInStrength = useMemo(() => passwordStrength(signInPassword), [signInPassword]);

  const signIn = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    setLoginHint("");
    const fd = new FormData(e.currentTarget);
    try {
      const login = await apiFetch<{ ok: boolean; user?: { roles?: string[] } }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({
          email: fd.get("email") as string,
          password: fd.get("password") as string,
        }),
      });
      const nextUser = await refresh();
      toast.success("Bienvenido de vuelta");
      navigate({ to: landingRouteForRoles(nextUser?.roles ?? login.user?.roles ?? []) });
    } catch (err) {
      const message = err instanceof Error ? err.message : "No se pudo iniciar sesion";
      setLoginHint(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  };

  const signUp = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    const fd = new FormData(e.currentTarget);
    const accepted = fd.get("accepted_terms") === "on";
    try {
      await apiFetch<{ ok: boolean }>("/api/auth/register", {
        method: "POST",
        body: JSON.stringify({
          name: fd.get("full_name") as string,
          email: fd.get("email") as string,
          phone: fd.get("phone") as string,
          password: fd.get("password") as string,
          confirm_password: fd.get("confirm_password") as string,
          accepted_terms: accepted,
        }),
      });
      const nextUser = await refresh();
      toast.success("Cuenta creada");
      navigate({ to: landingRouteForRoles(nextUser?.roles ?? []) });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo registrar");
    } finally {
      setBusy(false);
    }
  };

  const requestPasswordReset = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    setResetNotice("");
    const fd = new FormData(e.currentTarget);
    try {
      const data = await apiFetch<{ ok: boolean; message?: string; local_outbox?: string; reset_url?: string }>(
        "/api/auth/password-reset/request",
        {
          method: "POST",
          body: JSON.stringify({ email: fd.get("email") as string }),
        },
      );
      if (data.reset_url) {
        toast.success("Liga local generada");
        window.location.assign(data.reset_url);
        return;
      }
      setResetNotice(data.local_outbox ? `Si el correo existe, la liga local quedo en ${data.local_outbox}.` : "");
      toast.success(data.message ?? "Solicitud registrada");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo generar la recuperacion");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f3f0ec] px-6 py-10">
      <div className="mx-auto grid min-h-[calc(100vh-5rem)] max-w-7xl gap-10 lg:grid-cols-[1fr_460px]">
        <section className="hidden overflow-hidden border border-black/10 bg-[#efe8dd] lg:block">
          <div className="flex h-full flex-col justify-between p-12">
            <Link to="/" aria-label="World of T-Shirts">
              <img src={logo} alt="World of T-Shirts" className="h-12 w-auto" />
            </Link>
            <div className="max-w-xl">
              <span className="eyebrow text-black/55">Flujo reforzado</span>
              <h1 className="mt-6 text-6xl leading-[0.98] text-[#1d1d1d]">Bienvenido a tu universo.</h1>
              <div className="mt-8 grid gap-4">
                {[
                  "Gestiona tus pedidos y sigue el estado de tus envíos.",
                  "Guarda tus diseños personalizados y accede a ellos fácilmente.",
                  "Disfruta de beneficios exclusivos para miembros.",
                ].map((item) => (
                  <div key={item} className="border border-black/10 bg-white/60 p-4 text-sm text-black/70">
                    {item}
                  </div>
                ))}
              </div>
            </div>
            <div className="text-xs uppercase tracking-[0.25em] text-black/45">World of T-shirts 2026</div>
          </div>
        </section>

        <div className="flex items-center justify-center">
          <div className="w-full max-w-md rounded-[28px] border border-white/10 bg-[#262522] p-8 text-white shadow-[0_30px_90px_rgba(0,0,0,0.28)]">
            <Link to="/" className="mb-8 inline-block lg:hidden" aria-label="World of T-Shirts">
              <img src={logo} alt="World of T-Shirts" className="h-10 w-auto" />
            </Link>
            <Tabs defaultValue="signin">
              <TabsList className="grid w-full grid-cols-3 rounded-[18px] bg-[#32312d]">
                <TabsTrigger value="signin" className="rounded-[16px]">Entrar</TabsTrigger>
                <TabsTrigger value="signup" className="rounded-[16px]">Registro</TabsTrigger>
                <TabsTrigger value="recover" className="rounded-[16px]">Recuperar</TabsTrigger>
              </TabsList>

              <TabsContent value="signin" className="mt-8">
                <h2 className="text-center text-4xl font-semibold">Acceder a tu cuenta</h2>
                <form onSubmit={signIn} className="mt-8 space-y-5">
                  <DarkField label="Correo electronico" name="email" type="email" required />
                  <DarkField
                    label="Contrasena"
                    name="password"
                    type="password"
                    required
                    onValueChange={setSignInPassword}
                  />
                  {loginHint ? <p className="text-sm text-[#ff8c7a]">{loginHint}</p> : null}
                  <Button type="submit" disabled={busy} className="h-14 w-full rounded-[18px] bg-transparent text-lg border border-white/15 hover:bg-white/5">
                    {busy ? "Validando..." : "Continuar"}
                  </Button>
                </form>

                <div className="mt-6 flex gap-3">
                  <SocialButton href="/auth/google?demo=1" label="Google" />
                  <SocialButton href="/auth/apple?demo=1" label="Apple" />
                </div>
                <p className="mt-5 text-center text-sm text-white/50">
                  Protegemos tu cuenta en todo momento.
                </p>
              </TabsContent>

              <TabsContent value="signup" className="mt-8">
                <h2 className="text-center text-4xl font-semibold">Nuevo cliente</h2>
                <p className="mt-3 text-center text-sm text-white/55">
                  Únete y disfruta de una experiencia de compra personalizada.
                </p>
                <form onSubmit={signUp} className="mt-8 space-y-4">
                  <DarkField label="Nombre completo" name="full_name" required />
                  <DarkField label="Correo electronico" name="email" type="email" required />
                  <DarkField label="Telefono" name="phone" type="tel" required />
                  <DarkField label="Contrasena" name="password" type="password" required onValueChange={setSignUpPassword} />
                  <DarkField label="Confirmar contrasena" name="confirm_password" type="password" required />
                  <StrengthBar score={signUpStrength.score} label={`Fortaleza: ${signUpStrength.label}`} />
                  <div className="grid gap-2 rounded-[18px] border border-white/10 bg-[#2f2d29] p-4 text-xs text-white/60">
                    <span>Usa mayúsculas, números y al menos un carácter especial para mayor seguridad.</span>
                  </div>
                  <div className="flex items-start gap-2 rounded-[18px] border border-white/10 bg-[#2f2d29] p-4">
                    <Checkbox id="accepted_terms" name="accepted_terms" required className="mt-1 rounded-none border-white/30" />
                    <Label htmlFor="accepted_terms" className="text-xs font-normal leading-snug text-white/60">
                      Acepto aviso de privacidad y términos del sitio.
                    </Label>
                  </div>
                  <Button type="submit" disabled={busy} className="h-14 w-full rounded-[18px] bg-[#f1efe7] text-[#20201d] hover:bg-white">
                    {busy ? "Creando..." : "Crear cuenta"}
                  </Button>
                </form>
              </TabsContent>

              <TabsContent value="recover" className="mt-8">
                <h2 className="text-center text-4xl font-semibold">Recuperar acceso</h2>
                <p className="mt-3 text-center text-sm text-white/55">
                  Genera una liga local para reset seguro de contrasena.
                </p>
                <form onSubmit={requestPasswordReset} className="mt-8 space-y-5">
                  <DarkField label="Correo electronico" name="email" type="email" required />
                  <Button type="submit" disabled={busy} className="h-14 w-full rounded-[18px] bg-transparent text-lg border border-white/15 hover:bg-white/5">
                    {busy ? "Generando..." : "Generar liga"}
                  </Button>
                </form>
                {resetNotice && (
                  <div className="mt-5 rounded-[18px] border border-white/10 bg-[#2f2d29] p-4 text-sm text-white/65">
                    <p className="font-medium text-white">Solicitud registrada</p>
                    <p className="mt-1">{resetNotice}</p>
                  </div>
                )}
              </TabsContent>
            </Tabs>
          </div>
        </div>
      </div>
    </div>
  );
}

function passwordStrength(password: string) {
  let score = 0;
  if (password.length >= 8) score += 1;
  if (/[A-Z]/.test(password)) score += 1;
  if (/\d/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password)) score += 1;
  const labels = ["baja", "media", "buena", "fuerte"] as const;
  return { score, label: labels[Math.max(0, score - 1)] ?? "baja" };
}

function StrengthBar({ score, label }: { score: number; label: string }) {
  return (
    <div>
      <div className="grid grid-cols-4 gap-2">
        {["#e15554", "#e3a72f", "#2db08d", "#2db08d"].map((color, index) => (
          <div key={color + index} className="h-2 rounded-full bg-white/10">
            <div className="h-2 rounded-full" style={{ width: score > index ? "100%" : "0%", backgroundColor: color }} />
          </div>
        ))}
      </div>
      <p className="mt-3 text-sm text-[#2db08d]">{label}</p>
    </div>
  );
}

function DarkField({
  label,
  name,
  type = "text",
  required,
  onValueChange,
}: {
  label: string;
  name: string;
  type?: string;
  required?: boolean;
  onValueChange?: (value: string) => void;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={name} className="text-lg text-white/80">{label}</Label>
      <Input
        id={name}
        name={name}
        type={type}
        required={required}
        onChange={(event) => onValueChange?.(event.target.value)}
        className="h-14 rounded-[18px] border-white/15 bg-transparent text-lg text-white placeholder:text-white/30"
      />
    </div>
  );
}

function SocialButton({ href, label }: { href: string; label: string }) {
  return (
    <a href={href} className="flex-1">
      <Button type="button" variant="outline" className="h-12 w-full rounded-[16px] border-white/15 bg-transparent text-white hover:bg-white/5">
        {label}
      </Button>
    </a>
  );
}
