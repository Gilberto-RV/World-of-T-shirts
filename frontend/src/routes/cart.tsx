import { createFileRoute, Link } from "@tanstack/react-router";
import { SiteHeader, SiteFooter } from "@/components/site-chrome";
import { useCart } from "@/hooks/useCart";
import { Button } from "@/components/ui/button";
import { teeColors } from "@/data/products";
import { Minus, Plus, Trash2 } from "lucide-react";

export const Route = createFileRoute("/cart")({
  component: Cart,
});

function Cart() {
  const { items, remove, setQty, total } = useCart();

  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />
      <div className="mx-auto max-w-5xl px-6 py-12">
        <span className="eyebrow text-muted-foreground">Tu pedido</span>
        <h1 className="mt-2 text-5xl">Carrito</h1>

        {items.length === 0 ? (
          <div className="mt-16 text-center">
            <p className="text-sm text-muted-foreground">Tu carrito está vacío.</p>
            <Link to="/catalog" className="mt-6 inline-block"><Button className="rounded-none">Ver catálogo</Button></Link>
          </div>
        ) : (
          <div className="mt-12 grid gap-12 lg:grid-cols-[1fr_320px]">
            <ul className="divide-y divide-border border-y border-border">
              {items.map((it) => (
                <li key={it.id} className="grid grid-cols-[80px_1fr_auto] gap-4 py-6">
                  <img src={it.image} alt={it.productName} className="h-20 w-20 object-cover" />
                  <div>
                    <div className="font-medium">{it.productName}</div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      {teeColors[it.color].label} · Talla {it.size}
                      {it.isMadeToOrder && <span className="ml-2 border border-border px-1.5 py-0.5">Bajo pedido</span>}
                      {it.isCustom && <span className="ml-2 border border-border px-1.5 py-0.5">Personalizada</span>}
                    </div>
                    {it.baseName && <div className="mt-1 text-xs text-muted-foreground">Base: {it.baseName}</div>}
                    {it.customText && <div className="mt-1 text-xs text-muted-foreground">Texto: "{it.customText}"</div>}
                    <div className="mt-3 flex items-center gap-2">
                      <button onClick={() => setQty(it.id, it.quantity - 1)} className="border border-border p-1 hover:bg-secondary"><Minus className="h-3 w-3" /></button>
                      <span className="min-w-6 text-center text-sm">{it.quantity}</span>
                      <button onClick={() => setQty(it.id, it.quantity + 1)} className="border border-border p-1 hover:bg-secondary"><Plus className="h-3 w-3" /></button>
                      <button onClick={() => remove(it.id)} className="ml-3 text-muted-foreground hover:text-destructive"><Trash2 className="h-3.5 w-3.5" /></button>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-display text-lg">${(it.unitPrice * it.quantity).toFixed(2)}</div>
                    <div className="text-xs text-muted-foreground">${it.unitPrice} c/u</div>
                  </div>
                </li>
              ))}
            </ul>

            <aside className="h-fit border border-border p-6">
              <h2 className="font-display text-xl">Resumen</h2>
              <dl className="mt-4 space-y-2 text-sm">
                <div className="flex justify-between"><dt className="text-muted-foreground">Subtotal</dt><dd>${total.toFixed(2)}</dd></div>
                <div className="flex justify-between"><dt className="text-muted-foreground">Envío</dt><dd>Calculado en checkout</dd></div>
              </dl>
              <div className="mt-6 flex justify-between border-t border-border pt-4">
                <span>Total</span>
                <span className="font-display text-2xl">${total.toFixed(2)}</span>
              </div>
              <Link to="/checkout" className="mt-6 block">
                <Button className="w-full rounded-none">Continuar al pago</Button>
              </Link>
            </aside>
          </div>
        )}
      </div>
      <SiteFooter />
    </div>
  );
}
