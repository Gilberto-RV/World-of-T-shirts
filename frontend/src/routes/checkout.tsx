import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { SiteHeader, SiteFooter } from "@/components/site-chrome";
import { useCart } from "@/hooks/useCart";
import { useAuth } from "@/hooks/useAuth";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { z } from "zod";
import { apiFetch } from "@/lib/api";
import { normalizeSizeForSku } from "@/data/products";
import { getAnalyticsSessionId, trackEvent } from "@/lib/telemetry";

export const Route = createFileRoute("/checkout")({
  component: Checkout,
});

const shippingSchema = z.object({
  ship_full_name: z.string().trim().min(2).max(100),
  ship_phone: z.string().trim().min(7).max(20).regex(/^[0-9+\-\s()]+$/, "Telefono invalido"),
  ship_address: z.string().trim().min(5).max(200),
  ship_city: z.string().trim().min(2).max(80),
  ship_state: z.string().trim().min(2).max(80),
  ship_zip: z.string().trim().min(4).max(10).regex(/^[0-9A-Za-z\-\s]+$/, "Codigo postal invalido"),
  ship_notes: z.string().max(300).optional(),
});

const paymentSchema = z.object({
  card_number: z.string().regex(/^[0-9\s]{15,19}$/, "Numero de tarjeta invalido"),
  card_name: z.string().trim().min(2).max(100),
  card_exp: z.string().regex(/^(0[1-9]|1[0-2])\/[0-9]{2}$/, "Formato MM/AA"),
  card_cvc: z.string().regex(/^[0-9]{3,4}$/, "CVC invalido"),
});

const paypalSchema = z.object({
  paypal_email: z.string().trim().email("Correo de PayPal invalido"),
});

function Checkout() {
  const { items, total, clear } = useCart();
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const autoCoupon = user?.available_coupons?.find((c) => c.origin === "cart_boost" || c.origin === "abandoned_cart");
  const discountAmount = autoCoupon ? total * (autoCoupon.value / 100) : 0;
  const grandTotal = total - discountAmount;
  const [submitting, setSubmitting] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<"visa_demo" | "mastercard_demo" | "paypal_demo">("visa_demo");
  const [useSavedCard, setUseSavedCard] = useState(false);

  const [ship, setShip] = useState({
    ship_full_name: "",
    ship_phone: "",
    ship_address: "",
    ship_city: "",
    ship_state: "",
    ship_zip: "",
    ship_notes: "",
  });
  const [pay, setPay] = useState({
    card_number: "",
    card_name: "",
    card_exp: "",
    card_cvc: "",
    paypal_email: "",
  });

  useEffect(() => {
    if (!loading && !user) navigate({ to: "/auth" });
  }, [loading, user, navigate]);

  useEffect(() => {
    if (items.length === 0) navigate({ to: "/cart" });
  }, [items, navigate]);

  useEffect(() => {
    if (!items.length) return;
    void trackEvent("begin_checkout", {
      strategy: items.some((item) => item.isMadeToOrder) ? "pull" : "push",
      meta: { itemCount: items.length, total, discountAmount },
    });
  }, [items, total, discountAmount]);

  useEffect(() => {
    if (!user) return;
    setShip((s) => ({
      ...s,
      ship_full_name: user.name || "",
      ship_phone: user.phone || "",
      ship_address: user.address || "",
      ship_city: user.city || "",
      ship_state: user.state || "",
      ship_zip: user.zip_code || "",
    }));
    setPay((p) => ({
      ...p,
      card_name: user.payment_card_name || user.name || "",
      card_exp: user.payment_exp || "",
      paypal_email: user.paypal_email || user.email || "",
    }));
    if (user.payment_method === "paypal_demo") {
      setPaymentMethod("paypal_demo");
      if (user.paypal_email) setUseSavedCard(true);
    } else if (user.payment_brand === "mastercard") {
      setPaymentMethod("mastercard_demo");
      if (user.payment_last4) setUseSavedCard(true);
    } else if (user.payment_last4) {
      setUseSavedCard(true);
    }
  }, [user]);

  const detectedBrand = useMemo(() => {
    const normalized = pay.card_number.replace(/\D/g, "");
    if (normalized.startsWith("4")) return "visa";
    if (/^(5[1-5]|2[2-7])/.test(normalized)) return "mastercard";
    return paymentMethod === "mastercard_demo" ? "mastercard" : "visa";
  }, [pay.card_number, paymentMethod]);

  const submit = async () => {
    if (!user) return;
    const sParse = shippingSchema.safeParse(ship);
    if (!sParse.success) {
      toast.error(sParse.error.issues[0].message);
      return;
    }

    if (!useSavedCard) {
      if (paymentMethod === "paypal_demo") {
        const paypalParse = paypalSchema.safeParse({ paypal_email: pay.paypal_email });
        if (!paypalParse.success) {
          toast.error(paypalParse.error.issues[0].message);
          return;
        }
      } else {
        const pParse = paymentSchema.safeParse(pay);
        if (!pParse.success) {
          toast.error(pParse.error.issues[0].message);
          return;
        }
      }
    }

    setSubmitting(true);
    const last4 = pay.card_number.replace(/\D/g, "").slice(-4);

    const normalItems = items.filter((i) => !i.isCustom);
    const customItems = items.filter((i) => i.isCustom);

    const payload = {
      customer: {
        name: sParse.data.ship_full_name,
        email: user.email,
        phone: sParse.data.ship_phone.replace(/\D/g, ""),
        address: sParse.data.ship_address,
        city: sParse.data.ship_city,
        state: sParse.data.ship_state,
        zip_code: sParse.data.ship_zip,
      },
      items: normalItems.map((it) => ({
        product_id: it.productId,
        quantity: it.quantity,
        size: normalizeSizeForSku(String(it.size)),
      })),
      custom_requests: customItems.map((it) => ({
        design_title: it.customText?.trim() || "Personalizado",
        color: String(it.color),
        size: normalizeSizeForSku(String(it.size)),
        quantity: it.quantity,
        reference_url: it.customDesignUrl ? "Imagen cargada en el configurador" : "",
        notes: it.customText || "",
        base_sku: it.baseSku || it.productSku || "",
        base_name: it.baseName || it.productName,
        base_price: it.unitPrice,
        base_image: it.baseImage || it.image,
        preview_image: it.image,
        fabric: "algodon",
        shirt_type: "clasica",
        placement: "centro",
        print_scale: 100,
        print_offset_x: 0,
        print_offset_y: 0,
      })),
      payment: {
        use_saved_card: useSavedCard,
        method: paymentMethod,
        brand: paymentMethod === "paypal_demo" ? "paypal" : detectedBrand,
        card_last4: last4,
        card_number: pay.card_number.replace(/\D/g, ""),
        paypal_email: pay.paypal_email,
      },
      coupon_code: autoCoupon?.code,
      notes: sParse.data.ship_notes || "",
      session_id: getAnalyticsSessionId(),
    };

    try {
      const res = await apiFetch<{ ok: boolean; order: { order_number: string } }>("/api/orders", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      clear();
      toast.success("Pedido confirmado");
      navigate({ to: "/orders/$orderId", params: { orderId: res.order.order_number } });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo crear el pedido");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />
      <div className="mx-auto max-w-5xl px-6 py-12">
        <span className="eyebrow text-muted-foreground">Finalizar compra</span>
        <h1 className="mt-2 text-5xl">Checkout</h1>

        <div className="mt-12 grid gap-12 lg:grid-cols-[1fr_320px]">
          <div className="space-y-10">
            <section>
              <h2 className="font-display text-2xl">Datos de envio</h2>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <Field label="Nombre completo" value={ship.ship_full_name} onChange={(v) => setShip({ ...ship, ship_full_name: v })} />
                <Field label="Telefono" value={ship.ship_phone} onChange={(v) => setShip({ ...ship, ship_phone: v })} />
                <Field label="Direccion" value={ship.ship_address} onChange={(v) => setShip({ ...ship, ship_address: v })} className="sm:col-span-2" />
                <Field label="Ciudad" value={ship.ship_city} onChange={(v) => setShip({ ...ship, ship_city: v })} />
                <Field label="Estado" value={ship.ship_state} onChange={(v) => setShip({ ...ship, ship_state: v })} />
                <Field label="Codigo postal" value={ship.ship_zip} onChange={(v) => setShip({ ...ship, ship_zip: v })} />
                <div className="sm:col-span-2">
                  <Label>Notas (opcional)</Label>
                  <Textarea className="mt-2 rounded-none" value={ship.ship_notes} onChange={(e) => setShip({ ...ship, ship_notes: e.target.value })} />
                </div>
              </div>
            </section>
            <section className="space-y-4 border border-border p-6">
              <h2 className="font-display text-2xl">Pago</h2>
              <p className="text-sm text-muted-foreground">
                Selecciona tu método de pago para finalizar tu compra.
              </p>
              <div className="grid gap-4 md:grid-cols-3">
                <PaymentMethodCard active={paymentMethod === "visa_demo"} title="Visa" text="Tarjeta credito/debito" onClick={() => setPaymentMethod("visa_demo")} />
                <PaymentMethodCard active={paymentMethod === "mastercard_demo"} title="Mastercard" text="Tarjeta credito/debito" onClick={() => setPaymentMethod("mastercard_demo")} />
                <PaymentMethodCard active={paymentMethod === "paypal_demo"} title="PayPal" text="Checkout express" onClick={() => setPaymentMethod("paypal_demo")} />
              </div>
              {(user?.payment_last4 || user?.paypal_email) && (
                <div className="mt-4 flex items-center space-x-2 border border-border bg-secondary/40 p-4">
                  <input
                    type="checkbox"
                    id="useSavedCard"
                    checked={useSavedCard}
                    onChange={(e) => setUseSavedCard(e.target.checked)}
                    className="h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary"
                  />
                  <Label htmlFor="useSavedCard" className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70">
                    Usar mi método guardado ({user.payment_method === "paypal_demo" ? user.paypal_email : `terminación ${user.payment_last4}`})
                  </Label>
                </div>
              )}
              {!useSavedCard && (
                <>
                  {paymentMethod === "paypal_demo" ? (
                    <div className="mt-4 grid gap-4 sm:grid-cols-2">
                      <Field label="Correo PayPal" value={pay.paypal_email} onChange={(v) => setPay({ ...pay, paypal_email: v })} className="sm:col-span-2" />
                    </div>
                  ) : (
                    <div className="mt-4 grid gap-4 sm:grid-cols-2">
                      <Field label="Numero de tarjeta" value={pay.card_number} onChange={(v) => setPay({ ...pay, card_number: v })} className="sm:col-span-2" />
                      <Field label="Nombre en tarjeta" value={pay.card_name} onChange={(v) => setPay({ ...pay, card_name: v })} className="sm:col-span-2" />
                      <Field label="Vencimiento (MM/AA)" value={pay.card_exp} onChange={(v) => setPay({ ...pay, card_exp: v })} />
                      <Field label="CVC" value={pay.card_cvc} onChange={(v) => setPay({ ...pay, card_cvc: v })} />
                      <div className="sm:col-span-2 text-xs text-muted-foreground">
                        Marca detectada: {detectedBrand === "mastercard" ? "Mastercard" : "Visa"}
                      </div>
                    </div>
                  )}
                </>
              )}
              <div className="mt-3 text-xs text-muted-foreground">
                {paymentMethod === "paypal_demo"
                  ? "Serás redirigido a PayPal para autorizar tu pago de forma segura."
                  : "Se valida el formato, la expiración y el CVC antes de autorizar la compra."}
              </div>
            </section>
          </div>

          <aside className="border border-border p-6">
            <div className="eyebrow text-muted-foreground">Resumen</div>
            <div className="mt-4 space-y-2 text-sm">
              {items.map((it) => (
                <div key={it.id} className="flex justify-between gap-4">
                  <span className="text-muted-foreground">
                    {it.productName} x{it.quantity}
                  </span>
                  <span>${(it.unitPrice * it.quantity).toFixed(0)}</span>
                </div>
              ))}
            </div>
            <div className="mt-6 flex justify-between border-t border-border pt-4 font-medium">
              <span>Subtotal</span>
              <span>${total.toFixed(0)} MXN</span>
            </div>
            {discountAmount > 0 ? (
              <div className="mt-2 flex justify-between text-green-600 font-medium">
                <span>Descuento ({autoCoupon?.label})</span>
                <span>-${discountAmount.toFixed(0)} MXN</span>
              </div>
            ) : null}
            <div className="mt-4 flex justify-between border-t border-border pt-4 font-bold text-xl">
              <span>Total</span>
              <span>${grandTotal.toFixed(0)} MXN</span>
            </div>
            <div className="mt-3 text-xs text-muted-foreground">
              Metodo: {paymentMethod === "paypal_demo" ? "PayPal" : detectedBrand === "mastercard" ? "Mastercard" : "Visa"}
            </div>
            <Button className="mt-6 w-full rounded-none" size="lg" disabled={submitting} onClick={() => void submit()}>
              {submitting ? "Procesando..." : "Confirmar pedido"}
            </Button>
          </aside>
        </div>
      </div>
      <SiteFooter />
    </div>
  );
}

function PaymentMethodCard({
  active,
  title,
  text,
  onClick,
}: {
  active: boolean;
  title: string;
  text: string;
  onClick: () => void;
}) {
  return (
    <button type="button" onClick={onClick} className={`border p-4 text-left transition ${active ? "border-foreground bg-secondary" : "border-border"}`}>
      <div className="font-medium">{title}</div>
      <div className="mt-1 text-xs text-muted-foreground">{text}</div>
    </button>
  );
}

function Field({
  label,
  value,
  onChange,
  className = "",
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  className?: string;
}) {
  return (
    <div className={className}>
      <Label>{label}</Label>
      <Input className="mt-2 rounded-none" value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}
