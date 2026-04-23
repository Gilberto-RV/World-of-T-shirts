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
import {
  DollarSign, ShoppingCart, Users, HeartPulse, TrendingUp, Target, Receipt, AlertTriangle,
  Truck, Package, Factory, CheckCircle2, BarChart3, Layers, ShieldCheck, Plug,
  UserCheck, Ticket, Heart, Sparkles, ArrowRightCircle
} from "lucide-react";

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
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Ingresos totales" value={dashboard?.metrics.total_revenue ?? "$0 MXN"} hint="Suma de pedidos confirmados" icon={DollarSign} variant="revenue" trend="up" />
        <StatCard label="Pedidos" value={String(dashboard?.metrics.total_orders ?? orders.length)} hint="Total acumulado" icon={ShoppingCart} variant="orders" />
        <StatCard label="Usuarios" value={String(users.length)} hint="Registrados en plataforma" icon={Users} variant="users" />
        <StatCard label="Salud inventario" value={`${dashboard?.metrics.inventory_health ?? 0}%`} hint="Stock vs demanda" icon={HeartPulse} variant="health" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Tasa de conversión" value={`${dashboard?.metrics.conversion_rate ?? 0}%`} icon={TrendingUp} variant="success" />
        <StatCard label="Costo por adquisición" value={dashboard?.metrics.cpa ?? "$0 MXN"} hint="Estimado demo" icon={Target} variant="info" />
        <StatCard label="Ticket promedio" value={dashboard?.metrics.aov ?? "$0 MXN"} icon={Receipt} variant="orders" />
        <StatCard label="Tasa de abandono" value={`${dashboard?.metrics.abandonment_rate ?? 0}%`} icon={AlertTriangle} variant="warning" trend="down" />
      </div>

      <Tabs defaultValue="overview" className="space-y-8">
        <TabsList className="grid w-full grid-cols-2 rounded-lg border border-border bg-secondary/60 p-1 lg:grid-cols-8">
          <TabsTrigger value="overview" className="rounded-md data-[state=active]:bg-foreground data-[state=active]:text-background"><BarChart3 className="mr-1.5 h-3.5 w-3.5" />Resumen</TabsTrigger>
          <TabsTrigger value="orders" className="rounded-md data-[state=active]:bg-foreground data-[state=active]:text-background"><ShoppingCart className="mr-1.5 h-3.5 w-3.5" />Pedidos</TabsTrigger>
          <TabsTrigger value="logistics" className="rounded-md data-[state=active]:bg-foreground data-[state=active]:text-background"><Truck className="mr-1.5 h-3.5 w-3.5" />Logistica</TabsTrigger>
          <TabsTrigger value="inventory" className="rounded-md data-[state=active]:bg-foreground data-[state=active]:text-background"><Layers className="mr-1.5 h-3.5 w-3.5" />Inventario</TabsTrigger>
          <TabsTrigger value="crm" className="rounded-md data-[state=active]:bg-foreground data-[state=active]:text-background"><Heart className="mr-1.5 h-3.5 w-3.5" />CRM</TabsTrigger>
          <TabsTrigger value="users" className="rounded-md data-[state=active]:bg-foreground data-[state=active]:text-background"><Users className="mr-1.5 h-3.5 w-3.5" />Usuarios</TabsTrigger>
          <TabsTrigger value="security" className="rounded-md data-[state=active]:bg-foreground data-[state=active]:text-background"><ShieldCheck className="mr-1.5 h-3.5 w-3.5" />Seguridad</TabsTrigger>
          <TabsTrigger value="odoo" className="rounded-md data-[state=active]:bg-foreground data-[state=active]:text-background"><Plug className="mr-1.5 h-3.5 w-3.5" />Odoo</TabsTrigger>
        </TabsList>

        <TabsContent value="overview">
          <div className="grid gap-8">
            <section className="grid gap-6 md:grid-cols-2">
              <div className="rounded-lg border border-border bg-card p-6">
                <h3 className="font-display text-lg text-muted-foreground">Distribución de Tráfico</h3>
                <div className="mt-2 h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={[{ name: "En stock (Push)", value: dashboard?.traffic_mix.push ?? 0 }, { name: "Bajo pedido (Pull)", value: dashboard?.traffic_mix.pull ?? 0 }]} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={60} outerRadius={90} strokeWidth={2} stroke="hsl(var(--background))">
                        <Cell key="push" fill="#a18072" />
                        <Cell key="pull" fill="#c4a882" />
                      </Pie>
                      <Tooltip contentStyle={{ backgroundColor: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: '8px', color: 'hsl(var(--foreground))' }} />
                      <Legend iconType="circle" wrapperStyle={{ fontSize: '12px' }} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>
              <div className="grid gap-4 grid-rows-2">
                <StatCard label="Retención de clientes" value={`${dashboard?.metrics.retention_rate ?? 0}%`} icon={UserCheck} variant="success" hint="Clientes que regresan" />
                <StatCard label="Rotación de inventario" value={String(dashboard?.metrics.inventory_turnover ?? 0)} icon={ArrowRightCircle} variant="info" hint="Ciclos de rotación" />
              </div>
            </section>
            <section className="rounded-lg border border-border bg-card p-6">
              <h3 className="font-display text-lg text-muted-foreground">Indicadores Clave (%)</h3>
              <div className="mt-2 h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={[{ name: 'Conversión', valor: dashboard?.metrics.conversion_rate ?? 0 }, { name: 'Abandono', valor: dashboard?.metrics.abandonment_rate ?? 0 }, { name: 'Salud Inv.', valor: dashboard?.metrics.inventory_health ?? 0 }, { name: 'Retención', valor: dashboard?.metrics.retention_rate ?? 0 }]} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                    <XAxis dataKey="name" tick={{fill: 'hsl(var(--muted-foreground))', fontSize: 12}} axisLine={false} tickLine={false} />
                    <YAxis tick={{fill: 'hsl(var(--muted-foreground))', fontSize: 12}} axisLine={false} tickLine={false} />
                    <Tooltip contentStyle={{ backgroundColor: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: '8px', color: 'hsl(var(--foreground))' }} />
                    <Bar dataKey="valor" radius={[6, 6, 0, 0]}>{[{ fill: '#a18072' }, { fill: '#c4a882' }, { fill: '#8b7d6b' }, { fill: '#b89e8a' }].map((entry, i) => <Cell key={i} fill={entry.fill} />)}</Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
            <div className="grid gap-6 lg:grid-cols-3">
              <section className="rounded-lg border border-border bg-card p-6 lg:col-span-2">
                <h2 className="font-display text-xl">Pedidos recientes</h2>
                <OrdersTable orders={recent} onAdvance={advanceOrder} compact />
              </section>
              <section className="space-y-4 rounded-lg border border-border bg-card p-6">
                <h2 className="font-display text-xl">Alertas operativas</h2>
                <AlertList items={[...(logistics?.alerts ?? []), ...(inventory?.alerts ?? [])]} />
                <div className="flex items-center gap-2 border-t border-border pt-4 text-sm text-muted-foreground">
                  <Plug className="h-4 w-4" /> Odoo: {odoo?.ok ? <span className="font-medium text-foreground">conectado</span> : <span>{odoo?.message ?? odoo?.error ?? "sin conexion"}</span>}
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
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard label="Pedidos hoy" value={String(logistics?.metrics.orders_today ?? 0)} icon={ShoppingCart} variant="orders" />
              <StatCard label="Listos para enviar" value={String(logistics?.metrics.ready_to_ship ?? 0)} icon={Package} variant="success" />
              <StatCard label="En producción" value={String(logistics?.metrics.in_production ?? 0)} icon={Factory} variant="health" />
              <StatCard label="Enviados" value={String(logistics?.metrics.shipped ?? 0)} icon={Truck} variant="info" />
            </div>
            <AlertList items={logistics?.alerts ?? []} />
            <OrdersTable orders={logistics?.recent_orders ?? orders.slice(0, 8)} onAdvance={advanceOrder} />
          </section>
        </TabsContent>

        <TabsContent value="inventory">
          <section className="space-y-8">
            <SectionHeader title="Inventario" text="Edita stock actual, stock minimo y categoria sin salir del panel." />
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard label="Total SKUs" value={String(inventory?.metrics.total_skus ?? 0)} icon={Layers} variant="info" />
              <StatCard label="Stock bajo" value={String(inventory?.metrics.low_stock ?? 0)} icon={AlertTriangle} variant="warning" />
              <StatCard label="Bajo pedido" value={String(inventory?.metrics.pull_products ?? 0)} icon={Factory} variant="users" />
              <StatCard label="Valor estimado" value={inventory?.metrics.stock_value ?? "$0 MXN"} icon={DollarSign} variant="revenue" />
            </div>
            <div className="grid gap-4 md:grid-cols-3">
              {(inventory?.abc_policies ?? []).map((policy) => {
                const abcColors: Record<string, string> = { A: "border-border bg-secondary/60", B: "border-border bg-secondary/40", C: "border-border bg-accent/20" };
                return (
                  <div key={policy.class_name} className={`rounded-lg border p-6 ${abcColors[policy.class_name] ?? "border-border bg-card"}`}>
                    <div className="flex items-center justify-between">
                      <div className="text-[11px] font-semibold uppercase tracking-[0.15em] text-muted-foreground">Clase {policy.class_name}</div>
                      <Badge variant="outline" className="rounded-md">{policy.count} SKUs</Badge>
                    </div>
                    <div className="mt-3 font-display text-2xl">{policy.label}</div>
                    <div className="mt-3 text-sm text-muted-foreground">{policy.stock_model}</div>
                    <div className="mt-1 text-sm text-muted-foreground">{policy.delivery_window}</div>
                  </div>
                );
              })}
            </div>
            <StatCard label="Rotación de inventario" value={String(inventory?.metrics.inventory_turnover ?? 0)} hint="Relación entre unidades vendidas y stock push" icon={ArrowRightCircle} variant="info" />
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
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              <StatCard label="Clientes en Odoo" value={String(dashboard?.crm.odoo_synced_customers ?? 0)} icon={UserCheck} variant="success" />
              <StatCard label="Carritos perdidos" value={String(dashboard?.crm.abandoned_cart_cases ?? 0)} icon={ShoppingCart} variant="warning" />
              <StatCard label="Cupones activos" value={String(dashboard?.crm.ready_coupons ?? 0)} icon={Ticket} variant="revenue" />
              <StatCard label="Recurrentes" value={String(dashboard?.crm.customers_with_loyalty ?? 0)} icon={Heart} variant="users" />
              <StatCard label="Fans Anime" value={String(dashboard?.crm.anime_fans ?? 0)} icon={Sparkles} variant="info" />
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
            <SectionHeader title="Integración Odoo" text="Estado de conexión local y sincronización de productos." />
            <div className="grid gap-4 lg:grid-cols-3">
              <StatCard label="Estado" value={odoo?.ok ? "Conectado" : "Local"} hint={odoo?.message ?? odoo?.error} icon={Plug} variant={odoo?.ok ? "success" : "warning"} />
              <StatCard label="URL" value={odoo?.url ?? "localhost"} icon={Plug} variant="info" />
              <StatCard label="Base de datos" value={odoo?.database ?? "-"} icon={Layers} variant="default" />
            </div>
            <div className="flex flex-wrap gap-3">
              <Button className="rounded-md" onClick={load}>Actualizar estado</Button>
              <Button variant="outline" className="rounded-md" onClick={() => void syncOdooProducts()}>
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
    return (
      <div className="flex items-center gap-2 rounded-lg border border-border bg-secondary/40 p-4 text-sm text-muted-foreground">
        <CheckCircle2 className="h-4 w-4 shrink-0" /> Todo en orden. Sin alertas.
      </div>
    );
  }
  return (
    <ul className="space-y-2">
      {items.map((item, index) => (
        <li key={`${item}-${index}`} className="flex items-start gap-2 rounded-lg border border-border bg-accent/30 p-3 text-sm text-foreground">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

function OrdersTable({ orders, onAdvance, compact = false }: { orders: OrderRow[]; onAdvance: (order: OrderRow) => void; compact?: boolean }) {
  const statusColor: Record<string, string> = {
    "pedido recibido": "border-border bg-secondary/50 text-foreground",
    "produccion bajo demanda": "border-border bg-secondary/50 text-foreground",
    "preparacion de pedido": "border-border bg-accent/40 text-foreground",
    empaquetado: "border-border bg-accent/40 text-foreground",
    enviado: "border-border bg-secondary/60 text-foreground",
    entregado: "border-border bg-secondary/60 text-foreground",
    cancelado: "border-border bg-muted text-muted-foreground",
  };
  return (
    <div className="mt-4 overflow-hidden rounded-lg border border-border">
      <Table>
        <TableHeader>
          <TableRow className="bg-secondary/40">
            <TableHead>Pedido</TableHead>
            <TableHead>Cliente</TableHead>
            {!compact && <TableHead>Destino</TableHead>}
            {!compact && <TableHead>Guía</TableHead>}
            <TableHead>Estatus</TableHead>
            <TableHead className="text-right">Total</TableHead>
            <TableHead className="text-right">Acción</TableHead>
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
            <TableRow key={order.order_number} className="transition-colors hover:bg-secondary/30">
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
                <Badge variant="outline" className={`rounded-md border ${statusColor[order.status.trim().toLowerCase()] ?? "border-border"}`}>
                  {labelStatus(order.status)}
                </Badge>
              </TableCell>
              <TableCell className="text-right font-medium">${Number(order.totals?.grand_total ?? 0).toFixed(0)}</TableCell>
              <TableCell className="text-right">
                <Button size="sm" variant="outline" className="rounded-md" onClick={() => onAdvance(order)}>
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
