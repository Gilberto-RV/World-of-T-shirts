import { createFileRoute } from "@tanstack/react-router";
import { SiteHeader, SiteFooter } from "@/components/site-chrome";

export const Route = createFileRoute("/about")({
  component: About,
});

function About() {
  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />
      <article className="mx-auto max-w-2xl px-6 py-24">
        <span className="eyebrow text-muted-foreground">Nuestra historia</span>
        <h1 className="mt-4 text-5xl">Hecho para durar.</h1>
        <p className="mt-8 text-base leading-relaxed text-muted-foreground">
          World of T-shirts nació de una obsesión simple: encontrar la playera perfecta. Tras años buscando, decidimos hacerla nosotros mismos. Algodón orgánico de fibra larga, costura reforzada, tintes naturales y un corte honesto.
        </p>
        <p className="mt-6 text-base leading-relaxed text-muted-foreground">
          Producimos en pequeños lotes, junto a talleres familiares que conocemos por nombre. Cada prenda lleva nuestro estándar y el suyo. Esa es nuestra promesa.
        </p>
      </article>
      <SiteFooter />
    </div>
  );
}
