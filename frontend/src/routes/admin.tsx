import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { RoleGuard, StatCard } from "@/components/role-guard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiFetch } from "@/lib/api";
import { labelStatus } from "@/lib/order-status";
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip, Legend, BarChart, Bar, XAxis, YAxis, CartesianGrid } from "recharts";

export const Route = createFileRoute("/admin")({
  component: () => (
    <RoleGuard role="admin" eyebrow="Administracion" title="Panel unico">
      <Admin />
    </RoleGuard>
  ),
});

type AuditEvent = {
  from_status?: string;
  to_status: string;
  note?: string;
  changed_by: string;
  changed_at: string;
};

type OrderRow = {
  order_number: string;
  created_at: string;
  status: string;
  strategy?: string;
  tracking_code?: string | null;
  totals: { grand_total: number };
  customer: { name?: string; email?: string; city?: string; state?: string };
  status_audit?: AuditEvent[];
};

type ProductRow = {
  sku: string;
  name: string;
  category: string;
  stock: number;
  safety_stock: number;
  price?: number;
};

type UserRow = {
  email: string;
  name: string;
  phone: string;
  role: "admin" | "customer";
  is_locked: boolean;
  manual_locked: boolean;
  failed_login_attempts: number;
  last_login_at?: string | null;
  odoo_partner_id?: number | null;
  odoo_partner_sync_status?: string;
};

type ResetOutboxItem = {
  created_at: string;
  email: string;
  reset_url: string;
};

type AbandonedCartOutboxItem = {
  created_at: string;
  email: string;
  coupon_code: string;
  summary: string;
};

type Dashboard = {
  metrics: {
    total_orders: number;
    total_revenue: string;
    avg_ticket: string;
    custom_orders: number;
    inventory_health: number;
    conversion_rate: number;
    cpa: string;
    aov: string;
    abandonment_rate: number;
    retention_rate: number;
    inventory_turnover: number;
  };
  traffic_mix: { push: number; pull: number };
  crm: {
    odoo_synced_customers: number;
    customers_with_loyalty: number;
    anime_fans: number;
    ready_coupons: number;
    abandoned_cart_cases: number;
  };
  recent_orders: OrderRow[];
};

type LogisticsDashboard = {
  metrics: { orders_today: number; ready_to_ship: number; in_production: number; shipped: number };
  alerts: string[];
  recent_orders: OrderRow[];
};

type InventoryDashboard = {
  metrics: { total_skus: number; low_stock: number; pull_products: number; stock_value: string; inventory_turnover: number };
  alerts: string[];
  products: ProductRow[];
  low_stock: ProductRow[];
  abc_policies: { class_name: string; label: string; stock_model: string; delivery_window: string; count: number }[];
};

type OdooStatus = {
  ok: boolean;
  enabled?: boolean;
  message?: string;
  error?: string;
  url?: string;
  database?: string;
};

const NEXT_STATUS: Record<string, string> = {
  "pedido recibido": "Preparacion de pedido",
  "produccion bajo demanda": "Empaquetado",
  "preparacion de pedido": "Empaquetado",
  empaquetado: "Enviado",
  enviado: "Entregado",
};

function Admin() {
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [logistics, setLogistics] = useState<LogisticsDashboard | null>(null);
  const [inventory, setInventory] = useState<InventoryDashboard | null>(null);
  const [users, setUsers] = useState<UserRow[]>([]);
  const [outbox, setOutbox] = useState<ResetOutboxItem[]>([]);
  const [abandonedOutbox, setAbandonedOutbox] = useState<AbandonedCartOutboxItem[]>([]);
  const [odoo, setOdoo] = useState<OdooStatus | null>(null);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    Promise.allSettled([
      apiFetch<{ ok: boolean; dashboard: Dashboard }>("/api/dashboard"),
      apiFetch<{ ok: boolean; orders: OrderRow[] }>("/api/staff/orders?limit=200"),
      apiFetch<{ ok: boolean; dashboard: LogisticsDashboard }>("/api/logistics/dashboard"),
      apiFetch<{ ok: boolean; dashboard: InventoryDashboard }>("/api/inventory/dashboard"),
      apiFetch<{ ok: boolean; users: UserRow[] }>("/api/admin/users"),
      apiFetch<{ ok: boolean; items: ResetOutboxItem[] }>("/api/admin/security/password-reset-outbox"),
      apiFetch<{ ok: boolean; items: AbandonedCartOutboxItem[] }>("/api/admin/crm/abandoned-cart-outbox"),
      apiFetch<OdooStatus>("/api/admin/odoo/status"),
    ])
      .then(([dashResult, ordersResult, logisticsResult, inventoryResult, usersResult, outboxResult, abandonedResult, odooResult]) => {
        setDashboard(dashResult.status === "fulfilled" ? dashResult.value.dashboard : null);
        setOrders(ordersResult.status === "fulfilled" ? ordersResult.value.orders ?? [] : []);
        setLogistics(logisticsResult.status === "fulfilled" ? logisticsResult.value.dashboard : null);
        setInventory(inventoryResult.status === "fulfilled" ? inventoryResult.value.dashboard : null);
        setUsers(usersResult.status === "fulfilled" ? usersResult.value.users ?? [] : []);
        setOutbox(outboxResult.status === "fulfilled" ? outboxResult.value.items ?? [] : []);
        setAbandonedOutbox(abandonedResult.status === "fulfilled" ? abandonedResult.value.items ?? [] : []);
        setOdoo(odooResult.status === "fulfilled" ? odooResult.value : { ok: false, message: "Odoo no disponible" });
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const advanceOrder = async (order: OrderRow) => {
    const next = NEXT_STATUS[order.status.trim().toLowerCase()];
    if (!next) {
      toast.error("No hay siguiente estado automatico para este pedido.");
      return;
    }
    try {
      await apiFetch(`/api/admin/orders/${encodeURIComponent(order.order_number)}/status`, {
        method: "POST",
        body: JSON.stringify({ status: next, note: "Actualizacion desde administracion" }),
      });
      toast.success(`Pedido actualizado a ${next}`);
      load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo actualizar el pedido");
    }
  };

  const setUserRole = async (email: string, role: "admin" | "customer") => {
    try {
      await apiFetch(`/api/admin/users/${encodeURIComponent(email)}/role`, {
        method: "POST",
        body: JSON.stringify({ role }),
      });
      toast.success("Rol actualizado");
      load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo actualizar el rol");
    }
  };

  const toggleUserLock = async (user: UserRow) => {
    try {
      await apiFetch(`/api/admin/users/${encodeURIComponent(user.email)}/${user.is_locked ? "unlock" : "lock"}`, {
        method: "POST",
      });
      toast.success(user.is_locked ? "Usuario desbloqueado" : "Usuario bloqueado");
      load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo actualizar el bloqueo");
    }
  };

  const saveProduct = async (sku: string, form: HTMLFormElement) => {
    const data = new FormData(form);
    try {
      await apiFetch(`/api/admin/products/${encodeURIComponent(sku)}`, {
        method: "PATCH",
        body: JSON.stringify({
          stock: Number(data.get("stock")),
          safety_stock: Number(data.get("safety_stock")),
          category: String(data.get("category") ?? ""),
        }),
      });
      toast.success("Inventario actualizado");
      load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo actualizar el producto");
    }
  };

  const syncOdooProducts = async () => {
    try {
      await apiFetch("/api/admin/odoo/sync-products", {
        method: "POST",
        body: JSON.stringify({ prune_missing: false }),
      });
      toast.success("Sincronizacion con Odoo ejecutada");
      load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo sincronizar Odoo");
    }
  };

  if (loading && !dashboard) {
    return <p className="text-sm text-muted-foreground">Cargando panel...</p>;
  }

  const recent = dashboard?.recent_orders ?? orders.slice(0, 6);
  const auditEvents = orders
    .flatMap((order) => (order.status_audit ?? []).map((event) => ({ ...event, order_number: order.order_number })))
    .sort((a, b) => b.changed_at.localeCompare(a.changed_at))
    .slice(0, 12);

  return (
    <div className="space-y-10">
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-8">
        <StatCard label="Ingresos" value={dashboard?.metrics.total_revenue ?? "$0 MXN"} hint="Suma de pedidos" />
        <StatCard label="Pedidos" value={String(dashboard?.metrics.total_orders ?? orders.length)} />
        <StatCard label="Usuarios" value={String(users.length)} />
        <StatCard label="Salud inventario" value={`${dashboard?.metrics.inventory_health ?? 0}%`} />
        <StatCard label="Conversion" value={`${dashboard?.metrics.conversion_rate ?? 0}%`} />
        <StatCard label="CPA" value={dashboard?.metrics.cpa ?? "$0 MXN"} hint="Estimado demo" />
        <StatCard label="AOV" value={dashboard?.metrics.aov ?? "$0 MXN"} />
        <StatCard label="Abandono" value={`${dashboard?.metrics.abandonment_rate ?? 0}%`} />
      </div>

      <Tabs defaultValue="overview" className="space-y-8">
        <TabsList className="grid w-full grid-cols-2 rounded-none bg-secondary lg:grid-cols-8">
          <TabsTrigger value="overview" className="rounded-none">Resumen</TabsTrigger>
          <TabsTrigger value="orders" className="rounded-none">Pedidos</TabsTrigger>
          <TabsTrigger value="logistics" className="rounded-none">Logistica</TabsTrigger>
          <TabsTrigger value="inventory" className="rounded-none">Inventario</TabsTrigger>
          <TabsTrigger value="crm" className="rounded-none">CRM</TabsTrigger>
          <TabsTrigger value="users" className="rounded-none">Usuarios</TabsTrigger>
          <TabsTrigger value="security" className="rounded-none">Seguridad</TabsTrigger>
          <TabsTrigger value="odoo" className="rounded-none">Odoo</TabsTrigger>
        </TabsList>

        <TabsContent value="overview">
          <div className="grid gap-8">
            <section className="grid gap-6 md:grid-cols-2">
              <div className="border border-border p-6 flex flex-col items-center">
                <h3 className="font-display text-xl mb-4 w-full text-left">Distribución de Tráfico</h3>
                <div className="h-48 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={[
                          { name: "Push", value: dashboard?.traffic_mix.push ?? 0 },
                          { name: "Pull", value: dashboard?.traffic_mix.pull ?? 0 }
                        ]}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={50}
                        outerRadius={80}
                        fill="#8884d8"
                      >
                        <Cell key="push" fill="#3b82f6" />
                        <Cell key="pull" fill="#10b981" />
                      </Pie>
                      <Tooltip />
                      <Legend />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>
              <div className="grid gap-6 grid-rows-2">
                <StatCard label="Retencion" value={`${dashboard?.metrics.retention_rate ?? 0}%`} />
                <StatCard label="Rotacion inventario" value={String(dashboard?.metrics.inventory_turnover ?? 0)} />
              </div>
            </section>
            <section className="border border-border p-6 mt-6">
              <h3 className="font-display text-xl mb-4 text-left">Resumen de Métricas</h3>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={[
                      { name: 'Conversión', valor: dashboard?.metrics.conversion_rate ?? 0 },
                      { name: 'Abandono', valor: dashboard?.metrics.abandonment_rate ?? 0 },
                      { name: 'Salud Inv.', valor: dashboard?.metrics.inventory_health ?? 0 }
                    ]}
                    margin={{ top: 20, right: 30, left: 20, bottom: 5 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#333" />
                    <XAxis dataKey="name" tick={{fill: '#888'}} />
                    <YAxis tick={{fill: '#888'}} />
                    <Tooltip contentStyle={{ backgroundColor: '#1f2937', border: 'none', color: '#fff' }} />
                    <Bar dataKey="valor" fill="#8b5cf6" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
            <div className="grid gap-8 lg:grid-cols-3 mt-8">
            <section className="border border-border p-6 lg:col-span-2">
              <h2 className="font-display text-2xl">Pedidos recientes</h2>
              <OrdersTable orders={recent} onAdvance={advanceOrder} compact />
            </section>
            <section className="space-y-4 border border-border p-6">
              <h2 className="font-display text-2xl">Alertas</h2>
              <AlertList items={[...(logistics?.alerts ?? []), ...(inventory?.alerts ?? [])]} />
              <div className="border-t border-border pt-4 text-sm text-muted-foreground">
                Odoo: {odoo?.ok ? "conectado" : odoo?.message ?? odoo?.error ?? "sin conexion"}
              </div>
            </section>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="orders">
          <section className="space-y-8">
            <SectionHeader
              title="Gestion de pedidos"
              text="Consulta ventas, cliente, destino, guia y avance operativo desde un solo lugar."
            />
            <OrdersTable orders={orders} onAdvance={advanceOrder} />
            <AuditTable events={auditEvents} />
          </section>
        </TabsContent>

        <TabsContent value="logistics">
          <section className="space-y-8">
            <SectionHeader title="Operacion logistica" text="Seguimiento de pedidos por preparar, producir, enviar y entregar." />
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard label="Hoy" value={String(logistics?.metrics.orders_today ?? 0)} />
              <StatCard label="Listos" value={String(logistics?.metrics.ready_to_ship ?? 0)} />
              <StatCard label="Produccion" value={String(logistics?.metrics.in_production ?? 0)} />
              <StatCard label="Enviados" value={String(logistics?.metrics.shipped ?? 0)} />
            </div>
            <AlertList items={logistics?.alerts ?? []} />
            <OrdersTable orders={logistics?.recent_orders ?? orders.slice(0, 8)} onAdvance={advanceOrder} />
          </section>
        </TabsContent>

        <TabsContent value="inventory">
          <section className="space-y-8">
            <SectionHeader title="Inventario" text="Edita stock actual, stock minimo y categoria sin salir del panel." />
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard label="SKUs" value={String(inventory?.metrics.total_skus ?? 0)} />
              <StatCard label="Stock bajo" value={String(inventory?.metrics.low_stock ?? 0)} />
              <StatCard label="Bajo pedido" value={String(inventory?.metrics.pull_products ?? 0)} />
              <StatCard label="Valor estimado" value={inventory?.metrics.stock_value ?? "$0 MXN"} />
            </div>
            <div className="grid gap-6 md:grid-cols-3">
              {(inventory?.abc_policies ?? []).map((policy) => (
                <div key={policy.class_name} className="border border-border p-6">
                  <div className="eyebrow text-muted-foreground">Clasificacion {policy.class_name}</div>
                  <div className="mt-2 font-display text-2xl">{policy.label}</div>
                  <div className="mt-3 text-sm text-muted-foreground">{policy.stock_model}</div>
                  <div className="mt-1 text-sm text-muted-foreground">{policy.delivery_window}</div>
                  <div className="mt-4 text-xs uppercase tracking-[0.2em] text-muted-foreground">{policy.count} SKU(s)</div>
                </div>
              ))}
            </div>
            <StatCard label="Rotacion de inventario" value={String(inventory?.metrics.inventory_turnover ?? 0)} hint="Relacion demo entre unidades vendidas y stock push" />
            <AlertList items={inventory?.alerts ?? []} />
            <InventoryTable rows={inventory?.products ?? []} onSave={saveProduct} />
          </section>
        </TabsContent>

        <TabsContent value="crm">
          <section className="space-y-8">
            <SectionHeader
              title="CRM comercial"
              text="Centralizacion de clientes en Odoo, recuperacion de carrito, fidelizacion y lectura de preferencia Anime."
            />
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-5">
              <StatCard label="Clientes en Odoo" value={String(dashboard?.crm.odoo_synced_customers ?? 0)} />
              <StatCard label="Carritos perdidos" value={String(dashboard?.crm.abandoned_cart_cases ?? 0)} />
              <StatCard label="Cupones activos" value={String(dashboard?.crm.ready_coupons ?? 0)} />
              <StatCard label="Recurrentes" value={String(dashboard?.crm.customers_with_loyalty ?? 0)} />
              <StatCard label="Fans Anime" value={String(dashboard?.crm.anime_fans ?? 0)} />
            </div>
            <div className="grid gap-6 lg:grid-cols-2">
              <section className="border border-border p-6">
                <h3 className="font-display text-2xl">Flujos activos</h3>
                <ul className="mt-4 space-y-3 text-sm text-muted-foreground">
                  <li>Centralizacion de cliente en Odoo al registrar, editar perfil o confirmar pedido.</li>
                  <li>Correo demo de carrito abandonado con cupon local y seguimiento en outbox.</li>
                  <li>Programa de fidelizacion con regalo por aniversario y cupones visibles al cliente.</li>
                  <li>Deteccion de preferencia Anime para recomendaciones y portada personalizada.</li>
                </ul>
              </section>
              <AbandonedCartTable items={abandonedOutbox} />
            </div>
          </section>
        </TabsContent>

        <TabsContent value="users">
          <section className="space-y-8">
            <SectionHeader title="Usuarios" text="Administra permisos y bloqueos de cuentas desde un solo lugar." />
            <UsersTable users={users} onRole={setUserRole} onLock={toggleUserLock} />
          </section>
        </TabsContent>

        <TabsContent value="security">
          <section className="space-y-8">
            <SectionHeader
              title="Seguridad"
              text="Revisa ligas locales de recuperacion generadas durante pruebas sin exponerlas en respuestas publicas."
            />
            <ResetOutboxTable items={outbox} />
          </section>
        </TabsContent>

        <TabsContent value="odoo">
          <section className="space-y-8">
            <SectionHeader title="Integracion Odoo" text="Estado de conexion local y sincronizacion de productos." />
            <div className="grid gap-6 lg:grid-cols-3">
              <StatCard label="Estado" value={odoo?.ok ? "Conectado" : "Local"} hint={odoo?.message ?? odoo?.error} />
              <StatCard label="URL" value={odoo?.url ?? "localhost"} />
              <StatCard label="Base" value={odoo?.database ?? "-"} />
            </div>
            <div className="flex flex-wrap gap-3">
              <Button className="rounded-none" onClick={load}>Actualizar estado</Button>
              <Button variant="outline" className="rounded-none" onClick={() => void syncOdooProducts()}>
                Sincronizar productos
              </Button>
            </div>
          </section>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function SectionHeader({ title, text }: { title: string; text: string }) {
  return (
    <div>
      <h2 className="font-display text-2xl">{title}</h2>
      <p className="mt-2 max-w-2xl text-sm text-muted-foreground">{text}</p>
    </div>
  );
}

function AlertList({ items }: { items: string[] }) {
  if (!items.length) {
    return <p className="text-sm text-muted-foreground">Sin alertas por ahora.</p>;
  }
  return (
    <ul className="list-disc space-y-2 pl-5 text-sm text-muted-foreground">
      {items.map((item, index) => (
        <li key={`${item}-${index}`}>{item}</li>
      ))}
    </ul>
  );
}

function OrdersTable({ orders, onAdvance, compact = false }: { orders: OrderRow[]; onAdvance: (order: OrderRow) => void; compact?: boolean }) {
  return (
    <div className="mt-4 border border-border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Pedido</TableHead>
            <TableHead>Cliente</TableHead>
            {!compact && <TableHead>Destino</TableHead>}
            {!compact && <TableHead>Guia</TableHead>}
            <TableHead>Estatus</TableHead>
            <TableHead className="text-right">Total</TableHead>
            <TableHead className="text-right">Accion</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {orders.length === 0 && (
            <TableRow>
              <TableCell colSpan={compact ? 5 : 7} className="py-8 text-center text-sm text-muted-foreground">
                Sin pedidos
              </TableCell>
            </TableRow>
          )}
          {orders.map((order) => (
            <TableRow key={order.order_number}>
              <TableCell className="font-medium">
                <Link to="/orders/$orderId" params={{ orderId: order.order_number }} className="hover:underline">
                  #{order.order_number}
                </Link>
              </TableCell>
              <TableCell>{order.customer?.name ?? order.customer?.email ?? "-"}</TableCell>
              {!compact && (
                <TableCell className="text-xs text-muted-foreground">
                  {[order.customer?.city, order.customer?.state].filter(Boolean).join(", ") || "-"}
                </TableCell>
              )}
              {!compact && <TableCell className="font-mono text-xs">{order.tracking_code ?? "-"}</TableCell>}
              <TableCell>
                <Badge variant="outline" className="rounded-none">
                  {labelStatus(order.status)}
                </Badge>
              </TableCell>
              <TableCell className="text-right">${Number(order.totals?.grand_total ?? 0).toFixed(0)}</TableCell>
              <TableCell className="text-right">
                <Button size="sm" variant="outline" className="rounded-none" onClick={() => onAdvance(order)}>
                  Avanzar
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function AuditTable({ events }: { events: (AuditEvent & { order_number: string })[] }) {
  return (
    <section>
      <h3 className="font-display text-2xl">Auditoria reciente</h3>
      <div className="mt-4 border border-border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Pedido</TableHead>
              <TableHead>Cambio</TableHead>
              <TableHead>Usuario</TableHead>
              <TableHead>Nota</TableHead>
              <TableHead className="text-right">Fecha</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {events.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="py-8 text-center text-sm text-muted-foreground">
                  Sin cambios auditados
                </TableCell>
              </TableRow>
            )}
            {events.map((event, index) => (
              <TableRow key={`${event.order_number}-${event.changed_at}-${index}`}>
                <TableCell>#{event.order_number}</TableCell>
                <TableCell>{`${event.from_status ?? "-"} -> ${event.to_status}`}</TableCell>
                <TableCell>{event.changed_by}</TableCell>
                <TableCell className="text-muted-foreground">{event.note || "-"}</TableCell>
                <TableCell className="text-right text-muted-foreground">
                  {new Date(event.changed_at).toLocaleString()}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </section>
  );
}

function InventoryTable({ rows, onSave }: { rows: ProductRow[]; onSave: (sku: string, form: HTMLFormElement) => void }) {
  return (
    <div className="border border-border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>SKU</TableHead>
            <TableHead>Producto</TableHead>
            <TableHead>Categoria</TableHead>
            <TableHead className="text-right">Stock</TableHead>
            <TableHead className="text-right">Minimo</TableHead>
            <TableHead className="text-right">Accion</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.length === 0 && (
            <TableRow>
              <TableCell colSpan={6} className="py-8 text-center text-sm text-muted-foreground">
                Sin productos
              </TableCell>
            </TableRow>
          )}
          {rows.map((product) => (
            <TableRow key={product.sku}>
              <TableCell className="font-mono text-xs">{product.sku}</TableCell>
              <TableCell>{product.name}</TableCell>
              <TableCell colSpan={4}>
                <form
                  className="grid gap-2 md:grid-cols-[1.2fr_0.7fr_0.7fr_auto]"
                  onSubmit={(event: FormEvent<HTMLFormElement>) => {
                    event.preventDefault();
                    onSave(product.sku, event.currentTarget);
                  }}
                >
                  <Input name="category" defaultValue={product.category} className="rounded-none" />
                  <Input name="stock" type="number" min={0} defaultValue={product.stock} className="rounded-none text-right" />
                  <Input name="safety_stock" type="number" min={0} defaultValue={product.safety_stock} className="rounded-none text-right" />
                  <Button type="submit" size="sm" variant="outline" className="rounded-none">Guardar</Button>
                </form>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function UsersTable({ users, onRole, onLock }: { users: UserRow[]; onRole: (email: string, role: "admin" | "customer") => void; onLock: (user: UserRow) => void }) {
  return (
    <div className="border border-border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Usuario</TableHead>
            <TableHead>Rol</TableHead>
            <TableHead>CRM/Odoo</TableHead>
            <TableHead>Estado</TableHead>
            <TableHead>Intentos</TableHead>
            <TableHead>Ultimo acceso</TableHead>
            <TableHead className="text-right">Acciones</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {users.map((user) => (
            <TableRow key={user.email}>
              <TableCell>
                <div className="font-medium">{user.name || user.email}</div>
                <div className="text-xs text-muted-foreground">{user.email}</div>
              </TableCell>
              <TableCell>
                <Badge variant="outline" className="rounded-none">{user.role}</Badge>
              </TableCell>
              <TableCell className="text-xs text-muted-foreground">
                {user.odoo_partner_sync_status === "synced" ? `Partner ${user.odoo_partner_id ?? "-"}` : user.odoo_partner_sync_status ?? "pendiente"}
              </TableCell>
              <TableCell>{user.is_locked ? "Bloqueado" : "Activo"}</TableCell>
              <TableCell>{user.failed_login_attempts}</TableCell>
              <TableCell className="text-sm text-muted-foreground">
                {user.last_login_at ? new Date(user.last_login_at).toLocaleString() : "-"}
              </TableCell>
              <TableCell className="space-x-2 text-right">
                <Button
                  size="sm"
                  variant="outline"
                  className="rounded-none"
                  onClick={() => onRole(user.email, user.role === "admin" ? "customer" : "admin")}
                >
                  {user.role === "admin" ? "Hacer cliente" : "Hacer admin"}
                </Button>
                <Button size="sm" variant="ghost" className="rounded-none" onClick={() => onLock(user)}>
                  {user.is_locked ? "Desbloquear" : "Bloquear"}
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function ResetOutboxTable({ items }: { items: ResetOutboxItem[] }) {
  return (
    <div className="border border-border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Correo</TableHead>
            <TableHead>Liga local</TableHead>
            <TableHead className="text-right">Fecha</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.length === 0 && (
            <TableRow>
              <TableCell colSpan={3} className="py-8 text-center text-sm text-muted-foreground">
                Sin ligas locales recientes
              </TableCell>
            </TableRow>
          )}
          {items.map((item) => (
            <TableRow key={`${item.email}-${item.created_at}`}>
              <TableCell>{item.email}</TableCell>
              <TableCell className="max-w-md break-all font-mono text-xs">
                <a href={item.reset_url} className="hover:underline">{item.reset_url}</a>
              </TableCell>
              <TableCell className="text-right text-muted-foreground">{new Date(item.created_at).toLocaleString()}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function AbandonedCartTable({ items }: { items: AbandonedCartOutboxItem[] }) {
  return (
    <section className="border border-border p-6">
      <h3 className="font-display text-2xl">Outbox carrito abandonado</h3>
      <div className="mt-4 border border-border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Correo</TableHead>
              <TableHead>Cupon</TableHead>
              <TableHead>Resumen</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.length === 0 && (
              <TableRow>
                <TableCell colSpan={3} className="py-8 text-center text-sm text-muted-foreground">
                  Sin seguimientos generados por ahora
                </TableCell>
              </TableRow>
            )}
            {items.map((item) => (
              <TableRow key={`${item.email}-${item.created_at}`}>
                <TableCell>{item.email}</TableCell>
                <TableCell className="font-mono text-xs">{item.coupon_code}</TableCell>
                <TableCell className="text-xs text-muted-foreground">{item.summary}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </section>
  );
}
