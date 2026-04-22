import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { TeeColor, TeeSize } from "@/data/products";
import { apiFetch } from "@/lib/api";
import { getAnalyticsSessionId } from "@/lib/telemetry";

export type CartItem = {
  id: string; // unique line id
  productId: string;
  productSku?: string;
  productName: string;
  color: TeeColor;
  size: TeeSize;
  quantity: number;
  unitPrice: number;
  image: string;
  isMadeToOrder: boolean;
  isCustom?: boolean;
  baseSku?: string;
  baseName?: string;
  baseImage?: string;
  customDesignUrl?: string | null;
  customText?: string | null;
};

type CartCtx = {
  items: CartItem[];
  add: (item: Omit<CartItem, "id">) => void;
  remove: (id: string) => void;
  setQty: (id: string, qty: number) => void;
  clear: () => void;
  total: number;
  count: number;
};

const Ctx = createContext<CartCtx | null>(null);
const KEY = "wot_cart_v1";

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);

  useEffect(() => {
    try {
      const raw = typeof window !== "undefined" ? localStorage.getItem(KEY) : null;
      if (raw) setItems(JSON.parse(raw));
    } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    if (typeof window !== "undefined") {
      localStorage.setItem(KEY, JSON.stringify(items));
      if (items.length > 0) {
        apiFetch("/api/customer/cart/snapshot", {
          method: "POST",
          body: JSON.stringify({ session_id: getAnalyticsSessionId(), items }),
        }).catch(() => { /* ignore */ });
      }
    }
  }, [items]);

  const add: CartCtx["add"] = (item) => {
    setItems((prev) => {
      // merge si mismo producto+color+talla y no es custom
      if (!item.isCustom) {
        const idx = prev.findIndex(
          (p) => p.productId === item.productId && p.color === item.color && p.size === item.size && !p.isCustom,
        );
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = { ...next[idx], quantity: next[idx].quantity + item.quantity };
          return next;
        }
      }
      return [...prev, { ...item, id: crypto.randomUUID() }];
    });
  };

  const remove = (id: string) => setItems((prev) => prev.filter((p) => p.id !== id));
  const setQty = (id: string, qty: number) =>
    setItems((prev) => prev.map((p) => (p.id === id ? { ...p, quantity: Math.max(1, qty) } : p)));
  const clear = () => setItems([]);

  const total = items.reduce((s, i) => s + i.unitPrice * i.quantity, 0);
  const count = items.reduce((s, i) => s + i.quantity, 0);

  return <Ctx.Provider value={{ items, add, remove, setQty, clear, total, count }}>{children}</Ctx.Provider>;
}

export function useCart() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useCart debe usarse dentro de CartProvider");
  return ctx;
}
