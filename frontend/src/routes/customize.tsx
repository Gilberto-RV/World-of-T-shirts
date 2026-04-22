import { createFileRoute, useSearch } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";
import { SiteHeader, SiteFooter } from "@/components/site-chrome";
import {
  CUSTOM_PRIMARY_BASE_SKU,
  getCustomBaseProducts,
  getProductBySku,
  resolveCustomPreviewImage,
  resolvePrimaryBaseProduct,
  supportedCustomColors,
  teeColors,
  type ApiProduct,
  type TeeColor,
} from "@/data/products";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { useCart } from "@/hooks/useCart";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api";
import { trackEvent } from "@/lib/telemetry";

const searchSchema = z.object({ base: z.string().optional() });

export const Route = createFileRoute("/customize")({
  validateSearch: searchSchema,
  component: Customize,
});

const SIZES = ["CH", "M", "G", "XG", "XS", "S", "L", "XL"] as const;

function Customize() {
  const search = useSearch({ from: "/customize" });
  const [products, setProducts] = useState<ApiProduct[]>([]);
  const [selectedBaseSku, setSelectedBaseSku] = useState(CUSTOM_PRIMARY_BASE_SKU);
  const [color, setColor] = useState<TeeColor>("white");
  const [size, setSize] = useState<(typeof SIZES)[number]>("M");
  const [text, setText] = useState("Tu texto aqui");
  const [textColor, setTextColor] = useState("#1a1a1a");
  const [textSize, setTextSize] = useState(28);
  const [textY, setTextY] = useState(50);
  const [logo, setLogo] = useState<string | null>(null);
  const [logoSize, setLogoSize] = useState(40);
  const [logoY, setLogoY] = useState(35);
  const fileRef = useRef<HTMLInputElement>(null);
  const { add } = useCart();

  useEffect(() => {
    apiFetch<ApiProduct[]>("/api/products")
      .then(setProducts)
      .catch(() => setProducts([]));
    void trackEvent("customize_view", { strategy: "pull" });
  }, []);

  const requestedBase = useMemo(() => {
    const value = String(search.base ?? "").trim();
    if (!value) return undefined;
    return products.find((product) => product.id === value || product.sku === value);
  }, [products, search.base]);

  useEffect(() => {
    if (requestedBase) {
      setSelectedBaseSku(requestedBase.sku);
      return;
    }
    if (!products.length) return;
    if (!getProductBySku(products, selectedBaseSku)) {
      setSelectedBaseSku(CUSTOM_PRIMARY_BASE_SKU);
    }
  }, [products, requestedBase, selectedBaseSku]);

  const selectedBaseProduct = useMemo(
    () => getProductBySku(products, selectedBaseSku) ?? requestedBase,
    [products, requestedBase, selectedBaseSku],
  );
  const isPrimaryBase = !selectedBaseProduct || selectedBaseProduct.sku === CUSTOM_PRIMARY_BASE_SKU;
  const primaryColorProduct = useMemo(
    () => resolvePrimaryBaseProduct(products, color),
    [products, color],
  );
  const previewImage = useMemo(
    () => resolveCustomPreviewImage(products, selectedBaseProduct, color),
    [products, selectedBaseProduct, color],
  );
  const baseOptions = useMemo(() => {
    const options = getCustomBaseProducts(products);
    if (selectedBaseProduct && !options.some((product) => product.sku === selectedBaseProduct.sku)) {
      return [selectedBaseProduct, ...options];
    }
    return options;
  }, [products, selectedBaseProduct]);
  const availableSizes = useMemo(() => {
    const fromProduct = selectedBaseProduct?.sizes?.filter((entry): entry is (typeof SIZES)[number] =>
      SIZES.includes(entry as (typeof SIZES)[number]),
    );
    return fromProduct?.length ? fromProduct : ["M"];
  }, [selectedBaseProduct]);
  const displayBaseSku = isPrimaryBase ? primaryColorProduct?.sku ?? CUSTOM_PRIMARY_BASE_SKU : selectedBaseProduct?.sku ?? "";
  const displayBaseName = isPrimaryBase
    ? primaryColorProduct?.name ?? "Base DTF Blanca"
    : selectedBaseProduct?.name ?? "Base personalizada";

  useEffect(() => {
    if (!availableSizes.includes(size)) {
      setSize(availableSizes[0]);
    }
  }, [availableSizes, size]);

  useEffect(() => {
    if (!isPrimaryBase && color !== "white") {
      setColor("white");
    }
  }, [isPrimaryBase, color]);

  const onUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      toast.error("La imagen debe pesar menos de 4 MB");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setLogo(reader.result as string);
    reader.readAsDataURL(file);
  };

  const handleAdd = () => {
    const selectedProduct = selectedBaseProduct ?? getProductBySku(products, CUSTOM_PRIMARY_BASE_SKU);
    const price = selectedProduct?.price ?? 400;
    void trackEvent("add_to_cart", {
      productSku: displayBaseSku,
      strategy: "pull",
      meta: { baseName: displayBaseName, color: isPrimaryBase ? color : "white" },
    });
    add({
      productId: selectedProduct?.id ?? "custom",
      productSku: selectedProduct?.sku ?? CUSTOM_PRIMARY_BASE_SKU,
      productName: `Playera personalizada - ${displayBaseName}`,
      color: isPrimaryBase ? color : "white",
      size,
      quantity: 1,
      unitPrice: price,
      image: previewImage,
      isMadeToOrder: true,
      isCustom: true,
      baseSku: displayBaseSku,
      baseName: displayBaseName,
      baseImage: previewImage,
      customDesignUrl: logo,
      customText: text,
    });
    toast.success("Playera personalizada agregada al carrito");
  };

  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />
      <div className="mx-auto max-w-7xl px-6 py-12">
        <div className="mb-10">
          <span className="eyebrow text-muted-foreground">Estudio</span>
          <h1 className="mt-2 text-5xl">Personaliza</h1>
          <p className="mt-3 max-w-3xl text-sm text-muted-foreground">
            La base principal usa la playera blanca como molde y cambia a negro, arena o verde con la imagen
            correspondiente del catalogo. Tambien puedes elegir otras diez playeras base del catalogo para usarlas
            como molde directo.
          </p>
        </div>

        <div className="grid gap-10 lg:grid-cols-[1fr_380px]">
          <section className="space-y-6">
            <div className="relative aspect-square overflow-hidden border border-border bg-secondary">
              <img
                key={`${displayBaseSku}-${color}`}
                src={previewImage}
                alt={`Molde ${displayBaseName}`}
                className="h-full w-full object-contain transition-opacity duration-200"
              />
              <div className="pointer-events-none absolute inset-0">
                {logo && (
                  <img
                    src={logo}
                    alt=""
                    className="absolute left-1/2 -translate-x-1/2 -translate-y-1/2 object-contain"
                    style={{ top: `${logoY}%`, width: `${logoSize}%`, maxHeight: "40%" }}
                  />
                )}
                {text && (
                  <div
                    className="absolute left-1/2 w-[42%] -translate-x-1/2 -translate-y-1/2 text-center"
                    style={{
                      top: `${textY}%`,
                      color: textColor,
                      fontSize: `${textSize}px`,
                      lineHeight: 1.1,
                      fontWeight: 700,
                    }}
                  >
                    {text}
                  </div>
                )}
              </div>
            </div>

            <div className="border border-border p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="eyebrow text-muted-foreground">Molde activo</div>
                  <h2 className="mt-2 font-display text-2xl">{displayBaseName}</h2>
                </div>
                <div className="border border-border px-3 py-2 text-xs uppercase tracking-[0.2em] text-muted-foreground">
                  {displayBaseSku || "Base libre"}
                </div>
              </div>

              <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {baseOptions.map((product) => {
                  const active = product.sku === selectedBaseSku;
                  const cardImage =
                    product.sku === CUSTOM_PRIMARY_BASE_SKU
                      ? resolveCustomPreviewImage(products, product, color)
                      : product.image;
                  return (
                    <button
                      key={product.sku}
                      type="button"
                      onClick={() => setSelectedBaseSku(product.sku)}
                      className={`overflow-hidden border text-left transition ${
                        active ? "border-foreground bg-secondary" : "border-border hover:border-foreground/40"
                      }`}
                    >
                      <div className="aspect-square overflow-hidden bg-secondary">
                        <img src={cardImage} alt={product.name} className="h-full w-full object-cover" />
                      </div>
                      <div className="p-3">
                        <div className="text-sm font-medium">{product.name}</div>
                        <div className="mt-1 text-xs text-muted-foreground">{product.category}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          <aside className="space-y-8 border border-border p-6">
            <div>
              <Label>Color base</Label>
              <div className="mt-3 flex flex-wrap gap-2">
                {supportedCustomColors.map((entry) => (
                  <button
                    key={entry}
                    type="button"
                    onClick={() => isPrimaryBase && setColor(entry)}
                    disabled={!isPrimaryBase}
                    className={`h-10 w-10 rounded-md border transition ${
                      color === entry ? "ring-2 ring-foreground" : ""
                    } ${!isPrimaryBase ? "cursor-not-allowed opacity-40" : ""}`}
                    style={{ backgroundColor: teeColors[entry].hex }}
                    aria-label={teeColors[entry].label}
                    title={teeColors[entry].label}
                  />
                ))}
              </div>
              <p className="mt-3 text-xs text-muted-foreground">
                {isPrimaryBase
                  ? "La base principal cambia entre blanco, negro, arena y verde usando la imagen real del catalogo."
                  : "Las otras bases del catalogo usan su propia imagen como molde, por eso el color se fija en esa base."}
              </p>
            </div>

            <div>
              <Label>Talla</Label>
              <div className="mt-3 flex flex-wrap gap-2">
                {availableSizes.map((entry) => (
                  <button
                    key={entry}
                    type="button"
                    onClick={() => setSize(entry)}
                    className={`border px-3 py-1.5 text-xs ${
                      size === entry ? "border-foreground bg-foreground text-background" : "border-border"
                    }`}
                  >
                    {entry}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <Label>Texto</Label>
              <Input className="mt-2 rounded-none" value={text} onChange={(e) => setText(e.target.value)} />
            </div>

            <div>
              <Label>Color del texto</Label>
              <Input
                className="mt-2 rounded-none"
                type="color"
                value={textColor}
                onChange={(e) => setTextColor(e.target.value)}
              />
            </div>

            <div>
              <Label>Subir imagen</Label>
              <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onUpload} />
              <Button
                type="button"
                variant="outline"
                className="mt-2 w-full rounded-none"
                onClick={() => fileRef.current?.click()}
              >
                Elegir archivo
              </Button>
            </div>

            <div>
              <Label>Tamano del texto ({textSize}px)</Label>
              <Slider value={[textSize]} min={14} max={60} onValueChange={(value) => setTextSize(value[0])} />
            </div>

            <div>
              <Label>Posicion vertical del texto ({textY}%)</Label>
              <Slider value={[textY]} min={10} max={90} onValueChange={(value) => setTextY(value[0])} />
            </div>

            <div>
              <Label>Tamano del logo ({logoSize}%)</Label>
              <Slider value={[logoSize]} min={15} max={70} onValueChange={(value) => setLogoSize(value[0])} />
            </div>

            <div>
              <Label>Posicion vertical del logo ({logoY}%)</Label>
              <Slider value={[logoY]} min={10} max={90} onValueChange={(value) => setLogoY(value[0])} />
            </div>

            <Button type="button" className="w-full rounded-none" size="lg" onClick={handleAdd}>
              Agregar al carrito - ${selectedBaseProduct?.price ?? 400}
            </Button>
            <p className="text-xs text-muted-foreground">
              El checkout enviara la base seleccionada, su SKU y la imagen usada como molde para que el pedido conserve
              el detalle correcto.
            </p>
          </aside>
        </div>
      </div>
      <SiteFooter />
    </div>
  );
}
