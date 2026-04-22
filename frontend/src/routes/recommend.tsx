import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { SiteHeader, SiteFooter } from "@/components/site-chrome";
import { Button } from "@/components/ui/button";
import type { ApiProduct } from "@/data/products";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import { trackEvent } from "@/lib/telemetry";

export const Route = createFileRoute("/recommend")({
  component: Recommend,
});

const PANTS = [
  { label: "Mezclilla / azul", colorHint: "azul" },
  { label: "Negro / oscuro", colorHint: "negro" },
  { label: "Beige / claro", colorHint: "beige" },
  { label: "Blanco", colorHint: "blanco" },
];

const OCCASIONS = [
  { v: "casual", label: "Casual / día a día" },
  { v: "formal", label: "Formal / oficina" },
  { v: "deportivo", label: "Deportivo" },
  { v: "fiesta", label: "Salida nocturna" },
];

const STYLES = [
  { v: "minimalista", label: "Minimalista" },
  { v: "grafico", label: "Gráfico / con diseño" },
  { v: "oversized", label: "Oversized / urbano" },
];

function Recommend() {
  const { user } = useAuth();
  const [step, setStep] = useState(0);
  const [pants, setPants] = useState<string | null>(null);
  const [occ, setOcc] = useState<string | null>(null);
  const [recs, setRecs] = useState<ApiProduct[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    void trackEvent("recommend_view", {
      meta: { preferredCategory: user?.preferred_category ?? "", animeAffinity: Boolean(user?.anime_affinity) },
    });
  }, [user?.anime_affinity, user?.preferred_category]);

  const finish = async (styleChoice: string) => {
    setStep(3);
    setLoading(true);
    try {
      const data = await apiFetch<{ ok: boolean; recommendations: ApiProduct[] }>("/api/recommendations/outfit", {
        method: "POST",
        body: JSON.stringify({
          style: styleChoice,
          color: pants,
          occasion: occ,
          vibe: styleChoice,
          description: `${pants ?? ""} ${occ ?? ""} ${styleChoice}`,
          preferred_category: user?.preferred_category ?? "",
          anime_affinity: user?.anime_affinity ?? false,
        }),
      });
      setRecs(data.recommendations ?? []);
    } catch {
      setRecs([]);
    } finally {
      setLoading(false);
    }
  };

  const reset = () => {
    setStep(0);
    setPants(null);
    setOcc(null);
    setRecs([]);
  };

  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />
      <div className="mx-auto max-w-3xl px-6 py-12">
        <span className="eyebrow text-muted-foreground">Recomendador por outfit</span>
        <h1 className="mt-2 text-5xl">Encuentra tu playera</h1>
        <p className="mt-3 text-sm text-muted-foreground">Responde 3 preguntas. Usamos el motor del backend para sugerir productos.</p>

        {step < 3 && (
          <div className="mt-12">
            <div className="mb-8 flex gap-2">
              {[0, 1, 2].map((i) => (
                <div key={i} className={`h-1 flex-1 ${i <= step ? "bg-foreground" : "bg-border"}`} />
              ))}
            </div>

            {step === 0 && (
              <Question title="¿De qué color es tu pantalón?">
                {PANTS.map((opt) => (
                  <Choice
                    key={opt.label}
                    label={opt.label}
                    onClick={() => {
                      setPants(opt.colorHint);
                      setStep(1);
                    }}
                  />
                ))}
              </Question>
            )}
            {step === 1 && (
              <Question title="¿Para qué ocasión?">
                {OCCASIONS.map((opt) => (
                  <Choice
                    key={opt.v}
                    label={opt.label}
                    onClick={() => {
                      setOcc(opt.v);
                      setStep(2);
                    }}
                  />
                ))}
              </Question>
            )}
            {step === 2 && (
              <Question title="¿Qué estilo prefieres?">
                {STYLES.map((opt) => (
                  <Choice key={opt.v} label={opt.label} onClick={() => void finish(opt.v)} />
                ))}
              </Question>
            )}
          </div>
        )}

        {step === 3 && (
          <div className="mt-12">
            <h2 className="font-display text-3xl">Tus recomendaciones</h2>
            <p className="mt-2 text-sm text-muted-foreground">Sugerencias desde el catálogo en MongoDB.</p>
            {loading ? (
              <p className="mt-8 text-sm text-muted-foreground">Calculando…</p>
            ) : recs.length === 0 ? (
              <p className="mt-8 text-sm text-muted-foreground">No encontramos coincidencias. Prueba otra combinación.</p>
            ) : (
              <div className="mt-8 grid gap-x-6 gap-y-12 sm:grid-cols-3">
                {recs.map((p) => (
                  <Link key={p.id} to="/catalog" className="group">
                    <div className="aspect-square overflow-hidden bg-secondary">
                      <img
                        src={p.image}
                        alt={p.name}
                        loading="lazy"
                        width={512}
                        height={512}
                        className="h-full w-full object-cover transition duration-700 group-hover:scale-105"
                      />
                    </div>
                    <div className="mt-3 flex items-baseline justify-between">
                      <h3 className="text-sm font-medium">{p.name}</h3>
                      <span className="text-sm text-muted-foreground">${p.price}</span>
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground">{p.category}</div>
                  </Link>
                ))}
              </div>
            )}
            <Button variant="outline" className="mt-10 rounded-none" onClick={reset}>
              Volver a empezar
            </Button>
          </div>
        )}
      </div>
      <SiteFooter />
    </div>
  );
}

function Question({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h2 className="font-display text-3xl">{title}</h2>
      <div className="mt-6 grid gap-3 sm:grid-cols-2">{children}</div>
    </div>
  );
}

function Choice({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="border border-border p-6 text-left text-sm transition hover:border-foreground hover:bg-secondary/40"
    >
      {label}
    </button>
  );
}
