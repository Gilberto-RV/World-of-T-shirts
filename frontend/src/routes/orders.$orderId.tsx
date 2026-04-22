import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { SiteHeader, SiteFooter } from "@/components/site-chrome";
import { useAuth } from "@/hooks/useAuth";
import { labelStatus } from "@/lib/order-status";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/api";

export const Route = createFileRoute("/orders/$orderId")({
  component: OrderDetailPage,
});

type OrderItem = {
  sku?: string;
  name: string;
  strategy?: string;
  size?: string;
  quantity: number;
  unit_price: number;
  subtotal?: number;
  notes?: string;
  color?: string;
  fabric?: string;
  shirt_type?: string;
  placement?: string;
  reference_url?: string;
  image?: string | null;
  base_sku?: string;
  base_name?: string;
  base_image?: string | null;
};

type OrderDetailData = {
  order_number: string;
  status: string;
  strategy: string;
  totals: { grand_total: number; subtotal: number; shipping: number };
  payment?: { method?: string; status?: string; card_last4?: string; brand?: string; paypal_email?: string };
  customer: { name?: string; email?: string; phone?: string; address?: string; city?: string; state?: string; zip_code?: string };
  items: OrderItem[];
  item_count: number;
  timeline: { label: string; detail?: string; completed_at?: string | null }[];
  tracking_code?: string | null;
  created_at: string;
  ship_eta?: string | null;
  notes?: string;
  actions: { can_cancel: boolean; can_return: boolean };
};

function OrderDetailPage() {
  const { orderId } = Route.useParams();
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const [order, setOrder] = useState<OrderDetailData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && !user) navigate({ to: "/auth" });
  }, [loading, user, navigate]);

  const load = async () => {
    const data = await apiFetch<{ ok: boolean; order: OrderDetailData }>(`/api/orders/${encodeURIComponent(orderId)}`);
    setOrder(data.order);
  };

  useEffect(() => {
    if (!user) return;
    load().catch((e) => setLoadError(e instanceof Error ? e.message : "Error"));
  }, [user, orderId]);

  const cancel = async () => {
    try {
      await apiFetch(`/api/orders/${encodeURIComponent(orderId)}/cancel`, { method: "POST", body: "{}" });
      toast.success("Pedido cancelado");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo cancelar");
    }
  };

  const ret = async () => {
    try {
      await apiFetch(`/api/orders/${encodeURIComponent(orderId)}/return`, { method: "POST", body: "{}" });
      toast.success("Solicitud registrada");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo solicitar");
    }
  };

  if (loadError) {
    return (
      <div className="min-h-screen bg-background">
        <SiteHeader />
        <div className="mx-auto max-w-2xl px-6 py-24 text-center">
          <p className="text-sm text-muted-foreground">{loadError}</p>
          <Link to="/orders" className="mt-6 inline-block">
            <Button variant="outline" className="rounded-none">Volver</Button>
          </Link>
        </div>
        <SiteFooter />
      </div>
    );
  }

  if (!order) {
    return (
      <div className="min-h-screen bg-background">
        <SiteHeader />
        <p className="py-24 text-center text-sm text-muted-foreground">Cargando...</p>
        <SiteFooter />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />
      <div className="mx-auto max-w-7xl px-6 py-12">
        <Link to="/orders" className="text-xs text-muted-foreground hover:text-foreground">
          Volver a mis pedidos
        </Link>

        <div className="mt-4 flex flex-wrap items-end justify-between gap-6">
          <div>
            <span className="eyebrow text-muted-foreground">Pedido</span>
            <h1 className="mt-2 font-display text-5xl">#{order.order_number}</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Creado el {new Date(order.created_at).toLocaleString()}
            </p>
          </div>
          <div className="border border-border px-4 py-3 text-sm">
            <div className="eyebrow text-muted-foreground">Estado</div>
            <div className="mt-1 font-medium">{labelStatus(order.status)}</div>
          </div>
        </div>

        <div className="mt-10 grid gap-6 lg:grid-cols-[1.25fr_0.75fr]">
          <section className="border border-border p-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="eyebrow text-muted-foreground">Resumen general</div>
                <h2 className="mt-2 font-display text-2xl">Datos del pedido</h2>
              </div>
              <div className="font-display text-4xl">${Number(order.totals.grand_total).toFixed(0)}</div>
            </div>

            <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
              <InfoCard label="Entrega aproximada" value={order.ship_eta ?? "Por confirmar"} />
              <InfoCard label="Productos" value={`${order.item_count} pieza(s)`} />
              <InfoCard label="Guia" value={order.tracking_code ?? "Pendiente"} />
              <InfoCard
                label="Metodo de pago"
                value={
                  order.payment?.method === "paypal_demo"
                    ? `PayPal ${order.payment?.paypal_email ?? ""}`.trim()
                    : order.payment?.card_last4
                      ? `${order.payment?.brand ?? "Tarjeta"} ${order.payment.card_last4}`
                      : "Demo"
                }
              />
            </div>

            <div className="mt-6 grid gap-6 border-t border-border pt-6 md:grid-cols-2">
              <div>
                <div className="eyebrow text-muted-foreground">Entrega</div>
                <div className="mt-3 space-y-2 text-sm">
                  <p className="font-medium">{order.customer.name}</p>
                  <p className="text-muted-foreground">{order.customer.phone}</p>
                  <p className="text-muted-foreground">
                    {[order.customer.address, order.customer.city, order.customer.state, order.customer.zip_code]
                      .filter(Boolean)
                      .join(", ")}
                  </p>
                </div>
              </div>

              <div>
                <div className="eyebrow text-muted-foreground">Totales</div>
                <div className="mt-3 space-y-2 text-sm">
                  <MoneyRow label="Subtotal" value={order.totals.subtotal} />
                  <MoneyRow label="Envio" value={order.totals.shipping} />
                  <MoneyRow label="Total" value={order.totals.grand_total} strong />
                </div>
              </div>
            </div>
          </section>

          <section className="border border-border p-6">
            <div className="eyebrow text-muted-foreground">Seguimiento</div>
            <h2 className="mt-2 font-display text-2xl">Historial</h2>
            <ul className="mt-5 grid gap-3 text-sm">
              {order.timeline.map((step, index) => (
                <li key={index} className="border-l-2 border-border pl-4">
                  <div className="font-medium">{step.label}</div>
                  {step.detail && <div className="text-muted-foreground">{step.detail}</div>}
                  {step.completed_at && (
                    <div className="text-xs text-muted-foreground">{new Date(step.completed_at).toLocaleString()}</div>
                  )}
                </li>
              ))}
            </ul>

            {order.notes ? (
              <div className="mt-6 border-t border-border pt-6">
                <div className="eyebrow text-muted-foreground">Notas del pedido</div>
                <p className="mt-3 text-sm text-muted-foreground">{order.notes}</p>
              </div>
            ) : null}
          </section>
        </div>

        <section className="mt-10 border border-border p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <span className="eyebrow text-muted-foreground">Productos</span>
              <h2 className="mt-2 font-display text-2xl">Cada pieza del pedido</h2>
            </div>
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            {order.items.map((item, index) => (
              <article key={`${item.sku}-${index}`} className="overflow-hidden border border-border">
                <div className="grid gap-0 md:grid-cols-[220px_1fr]">
                  <div className="aspect-square overflow-hidden border-b border-border bg-secondary md:border-b-0 md:border-r">
                    {item.image ? (
                      <img src={item.image} alt={item.name} className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full items-center justify-center text-xs uppercase tracking-[0.3em] text-muted-foreground">
                        Sin imagen
                      </div>
                    )}
                  </div>

                  <div className="p-5">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div>
                        <h3 className="text-lg font-medium">{item.name}</h3>
                        <p className="mt-1 text-xs text-muted-foreground">
                          SKU {item.sku ?? "CUSTOM"} · Talla {item.size ?? "-"} ·{" "}
                          {item.strategy === "pull" ? "Bajo pedido" : "En stock"}
                        </p>
                        {item.base_name ? (
                          <p className="mt-2 text-xs text-muted-foreground">
                            Base usada: {item.base_name}
                            {item.base_sku ? ` (${item.base_sku})` : ""}
                          </p>
                        ) : null}
                      </div>

                      <div className="text-left text-sm md:text-right">
                        <div>{item.quantity} x ${Number(item.unit_price).toFixed(0)}</div>
                        <div className="mt-1 font-display text-2xl">
                          ${Number(item.subtotal ?? item.unit_price * item.quantity).toFixed(0)}
                        </div>
                      </div>
                    </div>

                    {(item.color || item.fabric || item.shirt_type || item.placement) && (
                      <div className="mt-4 flex flex-wrap gap-2 text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
                        {item.color ? <span>{item.color}</span> : null}
                        {item.fabric ? <span>{item.fabric}</span> : null}
                        {item.shirt_type ? <span>{item.shirt_type}</span> : null}
                        {item.placement ? <span>{item.placement}</span> : null}
                      </div>
                    )}

                    {item.notes ? <p className="mt-4 text-sm text-muted-foreground whitespace-pre-line">{item.notes}</p> : null}
                    {item.reference_url ? (
                      <p className="mt-3 text-xs text-muted-foreground">Referencia: {item.reference_url}</p>
                    ) : null}
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>

        <div className="mt-10 flex flex-wrap gap-3">
          {order.actions.can_cancel && (
            <Button variant="outline" className="rounded-none" onClick={() => void cancel()}>
              Cancelar pedido
            </Button>
          )}
          {order.actions.can_return && (
            <Button variant="outline" className="rounded-none" onClick={() => void ret()}>
              Solicitar devolucion
            </Button>
          )}
        </div>
      </div>
      <SiteFooter />
    </div>
  );
}

function InfoCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="border border-border p-5">
      <div className="eyebrow text-muted-foreground">{label}</div>
      <div className="mt-2 font-medium">{value}</div>
    </div>
  );
}

function MoneyRow({ label, value, strong }: { label: string; value: number; strong?: boolean }) {
  return (
    <div className={`flex justify-between ${strong ? "border-t border-border pt-3 font-medium" : ""}`}>
      <span className="text-muted-foreground">{label}</span>
      <span>${Number(value).toFixed(0)}</span>
    </div>
  );
}
