import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { SiteHeader, SiteFooter } from "@/components/site-chrome";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiFetch } from "@/lib/api";
import { isStaff } from "@/hooks/useStaffRedirect";

export const Route = createFileRoute("/profile")({
  component: ProfilePage,
});

const ROLE_LABEL: Record<string, string> = {
  admin: "Administrador",
  customer: "Cliente",
};

function ProfilePage() {
  const { user, roles, loading, signOut, refresh } = useAuth();
  const navigate = useNavigate();
  const staff = isStaff(roles);
  const [saving, setSaving] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<"visa_demo" | "mastercard_demo" | "paypal_demo">("visa_demo");

  useEffect(() => {
    if (!loading && !user) navigate({ to: "/auth" });
  }, [loading, user, navigate]);

  useEffect(() => {
    if (!user) return;
    if (user.payment_method === "paypal_demo") {
      setPaymentMethod("paypal_demo");
    } else if (user.payment_brand === "mastercard") {
      setPaymentMethod("mastercard_demo");
    } else {
      setPaymentMethod("visa_demo");
    }
  }, [user?.payment_brand, user?.payment_method]);

  if (!user) return null;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    const fd = new FormData(event.currentTarget);
    try {
      await apiFetch("/api/profile", {
        method: "PATCH",
        body: JSON.stringify({
          name: fd.get("name"),
          phone: fd.get("phone"),
          address: fd.get("address"),
          city: fd.get("city"),
          state: fd.get("state"),
          zip_code: fd.get("zip_code"),
          payment: {
            method: paymentMethod,
            card_number: fd.get("card_number"),
            card_name: fd.get("card_name"),
            card_exp: fd.get("card_exp"),
            paypal_email: fd.get("paypal_email"),
          },
        }),
      });
      await refresh();
      toast.success("Perfil actualizado");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo actualizar el perfil");
    } finally {
      setSaving(false);
    }
  };

  const clearCard = async () => {
    setSaving(true);
    try {
      await apiFetch("/api/profile", {
        method: "PATCH",
        body: JSON.stringify({ name: user.name, phone: user.phone, payment: { clear: true } }),
      });
      await refresh();
      toast.success("Tarjeta eliminada");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo eliminar la tarjeta");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />
      <div className="mx-auto max-w-6xl px-6 py-16">
        <span className="eyebrow text-muted-foreground">Cuenta</span>
        <h1 className="mt-2 text-5xl">Mi perfil</h1>

        <div className="mt-12 grid gap-10 lg:grid-cols-[1fr_280px]">
          <form onSubmit={submit} className="space-y-10">
            <section className="border border-border p-8">
              <h2 className="font-display text-2xl">Informacion personal</h2>
              <div className="mt-6 grid gap-4 sm:grid-cols-2">
                <Field label="Correo" name="email" defaultValue={user.email ?? ""} disabled />
                <Field label="Rol" name="role" defaultValue={roles.map((r) => ROLE_LABEL[r] ?? r).join(", ") || "Cliente"} disabled />
                <Field label="Nombre" name="name" defaultValue={user.name ?? ""} required />
                <Field label="Telefono" name="phone" defaultValue={user.phone ?? ""} />
              </div>
            </section>

            <section className="border border-border p-8">
              <h2 className="font-display text-2xl">Direccion por defecto</h2>
              <p className="mt-2 text-sm text-muted-foreground">Se usara para precargar tu checkout.</p>
              <div className="mt-6 grid gap-4 sm:grid-cols-2">
                <Field label="Direccion" name="address" defaultValue={user.address ?? ""} className="sm:col-span-2" />
                <Field label="Ciudad" name="city" defaultValue={user.city ?? ""} />
                <Field label="Estado" name="state" defaultValue={user.state ?? ""} />
                <Field label="Codigo postal" name="zip_code" defaultValue={user.zip_code ?? ""} />
              </div>
            </section>

            <section className="border border-border p-8">
              <h2 className="font-display text-2xl">Tarjeta guardada demo</h2>
              <p className="mt-2 text-sm text-muted-foreground">
                Puedes guardar PayPal demo o una tarjeta Visa/Mastercard demo para agilizar el checkout.
              </p>
              {(user.payment_last4 || user.paypal_email) && (
                <div className="mt-4 border border-border bg-secondary/40 p-4 text-sm">
                  {user.payment_method === "paypal_demo"
                    ? `PayPal demo: ${user.paypal_email}`
                    : `Tarjeta actual: ${user.payment_card_name || "Tarjeta"} terminacion ${user.payment_last4}${user.payment_exp ? `, vence ${user.payment_exp}` : ""}`}
                </div>
              )}
              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                <button type="button" className={`border p-3 text-left ${paymentMethod === "visa_demo" ? "border-foreground bg-secondary" : "border-border"}`} onClick={() => setPaymentMethod("visa_demo")}>Visa</button>
                <button type="button" className={`border p-3 text-left ${paymentMethod === "mastercard_demo" ? "border-foreground bg-secondary" : "border-border"}`} onClick={() => setPaymentMethod("mastercard_demo")}>Mastercard</button>
                <button type="button" className={`border p-3 text-left ${paymentMethod === "paypal_demo" ? "border-foreground bg-secondary" : "border-border"}`} onClick={() => setPaymentMethod("paypal_demo")}>PayPal</button>
              </div>
              <div className="mt-6 grid gap-4 sm:grid-cols-2">
                {paymentMethod === "paypal_demo" ? (
                  <Field label="Correo PayPal demo" name="paypal_email" defaultValue={user.paypal_email ?? user.email ?? ""} className="sm:col-span-2" />
                ) : (
                  <>
                    <Field label="Numero de tarjeta demo" name="card_number" placeholder="4111111111111111" />
                    <Field label="Nombre en tarjeta" name="card_name" defaultValue={user.payment_card_name ?? ""} />
                    <Field label="Expiracion" name="card_exp" placeholder="MM/AA" defaultValue={user.payment_exp ?? ""} />
                  </>
                )}
              </div>
              <div className="mt-6 flex flex-wrap gap-3">
                <Button type="submit" disabled={saving} className="rounded-none">
                  {saving ? "Guardando..." : "Guardar cambios"}
                </Button>
                {(user.payment_last4 || user.paypal_email) && (
                  <Button type="button" variant="outline" disabled={saving} className="rounded-none" onClick={() => void clearCard()}>
                    Eliminar tarjeta
                  </Button>
                )}
              </div>
            </section>

            <section className="border border-border p-8">
              <h2 className="font-display text-2xl">CRM y fidelizacion</h2>
              <div className="mt-6 grid gap-4 sm:grid-cols-2">
                <InfoTile label="Segmento" value={user.loyalty_status ?? "Explorador"} />
                <InfoTile label="Categoria preferida" value={user.preferred_category ?? "Sin datos"} />
                <InfoTile label="Afinidad Anime" value={user.anime_affinity ? "Detectada" : "No dominante"} />
                <InfoTile label="Pedidos" value={String(user.order_count ?? 0)} />
              </div>
              {(user.available_coupons?.length ?? 0) > 0 && (
                <div className="mt-6 space-y-3">
                  <div className="eyebrow text-muted-foreground">Cupones activos</div>
                  {user.available_coupons?.map((coupon) => (
                    <div key={coupon.code} className="border border-border p-4 text-sm">
                      <div className="font-medium">{coupon.label}</div>
                      <div className="mt-1 text-muted-foreground">{coupon.code}</div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </form>

          <aside className="space-y-3">
            <h3 className="eyebrow text-muted-foreground">Accesos</h3>
            {!staff && (
              <>
                <Link to="/orders" className="block border border-border p-4 text-sm hover:bg-secondary">
                  Mis pedidos
                </Link>
                <Link to="/cart" className="block border border-border p-4 text-sm hover:bg-secondary">
                  Mi carrito
                </Link>
                <Link to="/customize" className="block border border-border p-4 text-sm hover:bg-secondary">
                  Personaliza
                </Link>
              </>
            )}
            {roles.includes("admin") && (
              <Link to="/admin" className="block border border-border bg-primary p-4 text-sm text-primary-foreground">
                Panel de administracion
              </Link>
            )}
            <Button variant="ghost" className="w-full rounded-none" onClick={() => void signOut()}>
              Cerrar sesion
            </Button>
          </aside>
        </div>
      </div>
      <SiteFooter />
    </div>
  );
}

function Field({
  label,
  name,
  defaultValue,
  placeholder,
  disabled,
  required,
  className = "",
}: {
  label: string;
  name: string;
  defaultValue?: string;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  className?: string;
}) {
  return (
    <div className={className}>
      <Label htmlFor={name}>{label}</Label>
      <Input
        id={name}
        name={name}
        defaultValue={defaultValue}
        placeholder={placeholder}
        disabled={disabled}
        required={required}
        className="mt-2 rounded-none"
      />
    </div>
  );
}

function InfoTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="border border-border p-4">
      <div className="eyebrow text-muted-foreground">{label}</div>
      <div className="mt-2 font-medium">{value}</div>
    </div>
  );
}
