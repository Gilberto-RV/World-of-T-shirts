import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { SiteHeader, SiteFooter } from "@/components/site-chrome";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { useCart } from "@/hooks/useCart";
import { useAuth } from "@/hooks/useAuth";
import { isStaff } from "@/hooks/useStaffRedirect";
import { toast } from "sonner";
import type { ApiProduct, TeeColor } from "@/data/products";
import { apiFetch } from "@/lib/api";
import { trackEvent } from "@/lib/telemetry";

export const Route = createFileRoute("/catalog")({
  component: CatalogPage,
});

const SIZE_GUIDE = [
  { size: "CH", chest: "48-50 cm", length: "66-68 cm" },
  { size: "M", chest: "51-53 cm", length: "69-71 cm" },
  { size: "G", chest: "54-56 cm", length: "72-74 cm" },
  { size: "XG", chest: "57-60 cm", length: "75-78 cm" },
];

function CatalogPage() {
  const { roles, loading } = useAuth();
  const navigate = useNavigate();
  useEffect(() => {
    if (!loading && isStaff(roles)) {
      navigate({
        to: "/admin",
      });
    }
  }, [loading, roles, navigate]);

  const [products, setProducts] = useState<ApiProduct[]>([]);
  const [cats, setCats] = useState<string[]>([]);
  const [stockOnly, setStockOnly] = useState(false);
  const [maxPrice, setMaxPrice] = useState(9999);

  useEffect(() => {
    apiFetch<ApiProduct[]>("/api/products")
      .then(setProducts)
      .catch(() => setProducts([]));
    void trackEvent("catalog_view");
  }, []);

  const categories = useMemo(() => {
    const s = new Set<string>();
    products.forEach((p) => s.add(p.category));
    return [...s].sort();
  }, [products]);

  const filtered = useMemo(() => {
    return products.filter((p) => {
      if (cats.length && !cats.includes(p.category)) return false;
      if (stockOnly && p.strategy !== "push") return false;
      if (p.price > maxPrice) return false;
      return true;
    });
  }, [products, cats, stockOnly, maxPrice]);

  const toggle = (list: string[], v: string, set: (l: string[]) => void) =>
    set(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  const maxProductPrice = useMemo(() => Math.max(400, ...products.map((p) => p.price), 1), [products]);

  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />
      <div className="mx-auto max-w-7xl px-6 py-12">
        <div className="mb-12">
          <span className="eyebrow text-muted-foreground">Coleccion</span>
          <h1 className="mt-2 text-5xl">Catalogo</h1>
          <p className="mt-3 text-sm text-muted-foreground">{filtered.length} piezas</p>
        </div>
        <div className="grid gap-12 lg:grid-cols-[240px_1fr]">
          <aside className="space-y-8 text-sm">
            <FilterGroup title="Disponibilidad">
              <Row id="stock" label="Solo en stock (push)" checked={stockOnly} onChange={() => setStockOnly((s) => !s)} />
            </FilterGroup>
            <FilterGroup title="Categoria">
              {categories.map((c) => (
                <Row key={c} id={c} label={c} checked={cats.includes(c)} onChange={() => toggle(cats, c, setCats)} />
              ))}
            </FilterGroup>
            <FilterGroup title={`Precio maximo - $${maxPrice}`}>
              <Slider value={[maxPrice]} min={100} max={maxProductPrice} step={10} onValueChange={(v) => setMaxPrice(v[0])} />
            </FilterGroup>
          </aside>

          <div className="grid gap-x-6 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((p) => (
              <ProductCard key={p.id} p={p} />
            ))}
            {filtered.length === 0 && (
              <p className="col-span-full py-16 text-center text-sm text-muted-foreground">Sin resultados con esos filtros.</p>
            )}
          </div>
        </div>
      </div>
      <SiteFooter />
    </div>
  );
}

function ProductCard({ p }: { p: ApiProduct }) {
  const { add } = useCart();
  const sizes = p.sizes?.length ? p.sizes : ["M"];
  const [size, setSize] = useState(sizes[0]);
  const inStock = p.strategy === "push" && p.stock > 0;
  const color: TeeColor = "white";

  const onAdd = () => {
    void trackEvent("add_to_cart", {
      productSku: p.sku,
      strategy: p.strategy,
      meta: { category: p.category, size },
    });
    add({
      productId: p.id,
      productSku: p.sku,
      productName: p.name,
      color,
      size: size as "M",
      quantity: 1,
      unitPrice: p.price,
      image: p.image,
      isMadeToOrder: !inStock,
    });
    toast.success(`${p.name} agregada al carrito`);
  };

  return (
    <article className="group">
      <div className="relative aspect-square overflow-hidden bg-secondary">
        <img
          src={p.image}
          alt={p.name}
          loading="lazy"
          width={768}
          height={768}
          className="h-full w-full object-cover transition duration-700 group-hover:scale-105"
        />
        <span
          className={`absolute left-3 top-3 px-2 py-0.5 text-[10px] uppercase tracking-widest ${
            inStock ? "bg-foreground text-background" : "border border-border bg-background text-foreground"
          }`}
        >
          {inStock ? "En stock" : `Bajo pedido${p.lead_time_days ? ` - ${p.lead_time_days}d` : ""}`}
        </span>
      </div>
      <div className="mt-4 flex items-baseline justify-between">
        <h3 className="text-sm font-medium">{p.name}</h3>
        <span className="text-sm">${p.price}</span>
      </div>
      <div className="mt-1 text-xs text-muted-foreground">{p.category}</div>

      <details className="mt-3 border border-border p-3 text-xs text-muted-foreground">
        <summary className="cursor-pointer text-foreground">Guia de tallas</summary>
        <div className="mt-3 grid gap-2">
          {SIZE_GUIDE.filter((entry) => sizes.includes(entry.size)).map((entry) => (
            <div key={entry.size} className="flex justify-between gap-3">
              <span>{entry.size}</span>
              <span>Pecho {entry.chest}</span>
              <span>Largo {entry.length}</span>
            </div>
          ))}
        </div>
      </details>

      <div className="mt-3 flex flex-wrap gap-1">
        {sizes.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setSize(s)}
            className={`min-w-7 border px-2 py-1 text-[11px] ${
              size === s ? "border-foreground bg-foreground text-background" : "border-border hover:border-foreground"
            }`}
          >
            {s}
          </button>
        ))}
      </div>

      <div className="mt-3 flex gap-2">
        <Button size="sm" className="flex-1 rounded-none" onClick={onAdd}>
          Agregar
        </Button>
        <Link to="/customize" search={{ base: p.id }} className="flex-1">
          <Button size="sm" variant="outline" className="w-full rounded-none">
            Personalizar
          </Button>
        </Link>
      </div>
    </article>
  );
}

function FilterGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="eyebrow mb-4 text-muted-foreground">{title}</div>
      <div className="space-y-2.5">{children}</div>
    </div>
  );
}

function Row({ id, label, checked, onChange }: { id: string; label: string; checked: boolean; onChange: () => void }) {
  return (
    <div className="flex items-center gap-3">
      <Checkbox id={id} checked={checked} onCheckedChange={onChange} />
      <Label htmlFor={id} className="cursor-pointer text-sm">
        {label}
      </Label>
    </div>
  );
}
