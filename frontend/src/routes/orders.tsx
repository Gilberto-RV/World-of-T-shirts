import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { SiteHeader, SiteFooter } from "@/components/site-chrome";
import { useAuth } from "@/hooks/useAuth";
import { labelStatus } from "@/lib/order-status";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/api";

export const Route = createFileRoute("/orders")({
  component: Orders,
});

type OrderRow = {
  order_number: string;
  created_at: string;
  ship_eta?: string | null;
  totals: { grand_total: number; subtotal: number; shipping: number };
  status: string;
  tracking_code?: string | null;
  item_count: number;
  items: { name: string; quantity: number; unit_price: number; size?: string; sku?: string; image?: string | null }[];
};

function Orders() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [loadingList, setLoadingList] = useState(true);

  useEffect(() => {
    if (!loading && !user) navigate({ to: "/auth" });
  }, [loading, user, navigate]);

  useEffect(() => {
    if (!user) return;
    apiFetch<{ ok: boolean; orders: OrderRow[] }>("/api/customer/orders?filter=all")
      .then((d) => setOrders(d.orders ?? []))
      .catch(() => setOrders([]))
      .finally(() => setLoadingList(false));
  }, [user]);

  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />
      <div className="mx-auto max-w-6xl px-6 py-12">
        <span className="eyebrow text-muted-foreground">Cuenta</span>
        <h1 className="mt-2 text-5xl">Mis pedidos</h1>
        <p className="mt-3 max-w-2xl text-sm text-muted-foreground">
          Consulta estado, entrega aproximada, prendas, costos y guia de tus compras.
        </p>

        {loadingList ? (
          <p className="mt-12 text-sm text-muted-foreground">Cargando...</p>
        ) : orders.length === 0 ? (
          <div className="mt-16 text-center">
            <p className="text-sm text-muted-foreground">No tienes pedidos aun.</p>
            <Link to="/catalog" className="mt-6 inline-block">
              <Button className="rounded-none">Ver catalogo</Button>
            </Link>
          </div>
        ) : (
          <div className="mt-12 grid gap-5">
            {orders.map((order) => {
              const firstItem = order.items?.[0];
              return (
                <Link
                  key={order.order_number}
                  to="/orders/$orderId"
                  params={{ orderId: order.order_number }}
                  className="block border border-border p-6 transition hover:bg-secondary/40"
                >
                  <div className="grid gap-5 lg:grid-cols-[88px_1.1fr_1fr_auto] lg:items-center">
                    <div className="aspect-square overflow-hidden border border-border bg-secondary">
                      {firstItem?.image ? (
                        <img src={firstItem.image} alt={firstItem.name} className="h-full w-full object-cover" />
                      ) : (
                        <div className="flex h-full items-center justify-center text-[10px] uppercase tracking-[0.3em] text-muted-foreground">
                          Pedido
                        </div>
                      )}
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-3">
                        <h2 className="font-display text-2xl">#{order.order_number}</h2>
                        <span className="border border-border px-2 py-1 text-[10px] uppercase tracking-widest">
                          {labelStatus(order.status)}
                        </span>
                      </div>
                      <p className="mt-2 text-xs text-muted-foreground">
                        Pedido el {new Date(order.created_at).toLocaleString()}
                      </p>
                      <p className="mt-2 text-sm">
                        Entrega aproximada: <span className="font-medium">{order.ship_eta ?? "Por confirmar"}</span>
                      </p>
                    </div>

                    <div className="text-sm">
                      <div className="font-medium">
                        {firstItem ? `${firstItem.name} x${firstItem.quantity}` : `${order.item_count} prenda(s)`}
                      </div>
                      <div className="mt-1 text-xs text-muted-foreground">
                        {order.item_count} prenda(s)
                        {order.tracking_code ? " - Guia " + order.tracking_code : " - Guia pendiente"}
                      </div>
                      <div className="mt-2 text-xs text-muted-foreground">
                        Subtotal ${Number(order.totals?.subtotal ?? 0).toFixed(0)} - Envio ${Number(order.totals?.shipping ?? 0).toFixed(0)}
                      </div>
                    </div>

                    <div className="text-left lg:text-right">
                      <div className="font-display text-3xl">${Number(order.totals?.grand_total ?? 0).toFixed(0)}</div>
                      <div className="text-xs text-muted-foreground">MXN</div>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
      <SiteFooter />
    </div>
  );
}
