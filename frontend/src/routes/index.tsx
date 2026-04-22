import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { Carousel, CarouselContent, CarouselItem, CarouselNext, CarouselPrevious } from "@/components/ui/carousel";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ArrowRight, Star, ThumbsDown, ThumbsUp } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { SiteHeader, SiteFooter } from "@/components/site-chrome";
import { useAuth } from "@/hooks/useAuth";
import { isStaff } from "@/hooks/useStaffRedirect";
import type { ApiProduct } from "@/data/products";
import { apiFetch } from "@/lib/api";
import { trackEvent } from "@/lib/telemetry";

export const Route = createFileRoute("/")({
  component: Home,
});

const FAQS = [
  {
    q: "Cuanto tarda mi pedido?",
    a: "Las playeras en stock se envian en 24 a 48 h. Las piezas bajo pedido se confeccionan y envian en varios dias segun el modelo.",
  },
  {
    q: "Hacen envios a todo Mexico?",
    a: "Si, enviamos a toda la Republica. El costo se calcula al confirmar tu domicilio en el checkout.",
  },
  {
    q: "Como funciona la personalizacion?",
    a: "Puedes elegir una base del catalogo y completar el flujo de personalizacion antes de comprar.",
  },
  {
    q: "Puedo devolver una playera?",
    a: "Consulta cancelaciones y devoluciones en el centro legal y el historial de pedidos.",
  },
];

type ReviewSort = "positive" | "critical" | "helpful";

type Review = {
  id: string;
  author: string;
  rating: number;
  content: string;
  verified: boolean;
  helpful_count: number;
  not_helpful_count: number;
  user_vote?: "helpful" | "not_helpful" | null;
  created_at?: string | null;
};

type ReviewsResponse = {
  ok: boolean;
  reviews: Review[];
};

type ReviewResponse = {
  ok: boolean;
  review: Review;
};

function Stars({ rating, onChange }: { rating: number; onChange?: (rating: number) => void }) {
  const interactive = Boolean(onChange);
  return (
    <div className="flex items-center gap-1" aria-label={`${rating} de 5 estrellas`}>
      {[1, 2, 3, 4, 5].map((value) => {
        const icon = (
          <Star
            className={`h-4 w-4 ${value <= rating ? "fill-amber-400 text-amber-500" : "text-muted-foreground/40"}`}
          />
        );
        if (!interactive) {
          return <span key={value}>{icon}</span>;
        }
        return (
          <button
            key={value}
            type="button"
            className="flex h-8 w-8 items-center justify-center rounded-md border border-transparent hover:border-border"
            onClick={() => onChange?.(value)}
            aria-label={`${value} estrellas`}
          >
            {icon}
          </button>
        );
      })}
    </div>
  );
}

function Home() {
  const [featured, setFeatured] = useState<ApiProduct[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [reviewSort, setReviewSort] = useState<ReviewSort>("positive");
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewContent, setReviewContent] = useState("");
  const [reviewBusy, setReviewBusy] = useState(false);
  const { user, roles, loading } = useAuth();
  const staff = isStaff(roles);
  const navigate = useNavigate();

  useEffect(() => {
    if (!loading && staff) {
      navigate({
        to: "/admin",
      });
    }
  }, [staff, roles, loading, navigate]);

  useEffect(() => {
    apiFetch<ApiProduct[]>("/api/products?strategy=push")
      .then((rows) => setFeatured(rows.slice(0, 4)))
      .catch(() => setFeatured([]));
    void trackEvent("home_view");
  }, []);

  useEffect(() => {
    let active = true;
    apiFetch<ReviewsResponse>(`/api/reviews?sort=${reviewSort}`)
      .then((data) => {
        if (active) {
          setReviews(data.reviews);
        }
      })
      .catch(() => {
        if (active) {
          setReviews([]);
        }
      });
    return () => {
      active = false;
    };
  }, [reviewSort]);

  async function handleReviewVote(reviewId: string, vote: "helpful" | "not_helpful") {
    if (!user) {
      toast.error("Inicia sesion para votar resenas.");
      return;
    }
    try {
      const data = await apiFetch<ReviewResponse>(`/api/reviews/${reviewId}/vote`, {
        method: "POST",
        body: JSON.stringify({ vote }),
      });
      setReviews((rows) => rows.map((review) => (review.id === reviewId ? data.review : review)));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo registrar tu voto");
    }
  }

  async function handleReviewSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) {
      toast.error("Inicia sesion para escribir una resena.");
      return;
    }
    setReviewBusy(true);
    try {
      const data = await apiFetch<ReviewResponse>("/api/reviews", {
        method: "POST",
        body: JSON.stringify({ rating: reviewRating, content: reviewContent }),
      });
      setReviewContent("");
      setReviewRating(5);
      setReviewSort("positive");
      setReviews((rows) => [data.review, ...rows.filter((review) => review.id !== data.review.id)]);
      toast.success("Gracias por compartir tu experiencia");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo publicar la resena");
    } finally {
      setReviewBusy(false);
    }
  }

  const heroImg = featured[0]?.image;
  const personalizedCategory = user?.preferred_category;
  const personalizedProducts = useMemo(() => {
    if (!personalizedCategory) return featured;
    const matching = featured.filter((product) => product.category === personalizedCategory);
    return matching.length ? matching : featured;
  }, [featured, personalizedCategory]);
  const heroTitle = user?.anime_affinity ? "Tu universo anime te espera." : "El universo de la playera.";
  const heroText = user?.anime_affinity
    ? "Detectamos afinidad por Anime en tu historial y afinamos recomendaciones, drops y bases personalizables para ti."
    : user?.preferred_category
      ? `Personalizamos tu portada con foco en ${user.preferred_category}. Tus recomendaciones y promos se ajustan a ese perfil.`
      : "Esenciales en stock para enviar hoy, piezas bajo pedido confeccionadas a tu medida, y un estudio de personalizacion con vista previa.";

  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />

      <section className="mx-auto grid max-w-7xl gap-12 px-6 py-16 md:grid-cols-2 md:py-24">
        <div className="flex flex-col justify-center">
          <span className="eyebrow text-muted-foreground">World of T-shirts 2026</span>
          <h1 className="mt-6 text-5xl leading-[1.05] md:text-7xl">{heroTitle}</h1>
          <p className="mt-6 max-w-md text-base text-muted-foreground">{heroText}</p>
          {user?.available_coupons?.length ? (
            <div className="mt-5 max-w-md border border-border bg-secondary/40 p-4 text-sm">
              <div className="font-medium">Cupon activo</div>
              <div className="mt-1 text-muted-foreground">
                {user.available_coupons[0].label}: {user.available_coupons[0].code}
              </div>
            </div>
          ) : null}
        <div className="mt-10 flex flex-wrap gap-3">
            <Link to="/catalog">
              <Button size="lg" className="rounded-none px-8">
                Ver catalogo
              </Button>
            </Link>
            <Link to="/recommend">
              <Button size="lg" variant="outline" className="rounded-none px-8">
                Recomendador por outfit
              </Button>
            </Link>
          </div>
        </div>
        <div className="relative aspect-[4/5] overflow-hidden bg-secondary">
          {heroImg ? (
            <img src={heroImg} alt="Playeras de algodon" width={1536} height={1024} className="h-full w-full object-cover animate-in fade-in duration-1000" />
          ) : (
            <div className="h-full w-full animate-pulse bg-secondary" />
          )}
        </div>
      </section>

      <section className="border-y border-border bg-secondary/30">
        <div className="mx-auto grid max-w-7xl gap-10 px-6 py-20 md:grid-cols-3">
          {[
            { t: "En stock y bajo pedido", d: "Esenciales listos para enviar y piezas confeccionadas para ti." },
            { t: "Calidad de tela", d: "Bases seleccionadas para buen acabado y durabilidad." },
            { t: "Personaliza", d: "Parte de nuestro catalogo permite composicion y revision antes de comprar." },
          ].map((b) => (
            <div key={b.t}>
              <h3 className="text-2xl">{b.t}</h3>
              <p className="mt-3 text-sm text-muted-foreground">{b.d}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-6 py-20">
        <div className="flex items-end justify-between">
          <div>
            <span className="eyebrow text-muted-foreground">Destacados</span>
            <h2 className="mt-3 text-4xl">Lo esencial</h2>
          </div>
          <Link to="/catalog" className="hidden items-center gap-2 text-sm text-muted-foreground hover:text-foreground md:inline-flex">
            Ver todo <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
        <div className="mt-10 grid gap-x-6 gap-y-12 sm:grid-cols-2 lg:grid-cols-4">
            {featured.map((p) => (
            <Link key={p.id} to="/catalog" className="group">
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
                    p.strategy === "push" ? "bg-foreground text-background" : "border border-border bg-background text-foreground"
                  }`}
                >
                  {p.strategy === "push" ? "En stock" : "Bajo pedido"}
                </span>
              </div>
              <div className="mt-4 flex items-baseline justify-between">
                <h3 className="text-sm font-medium">{p.name}</h3>
                <span className="text-sm text-muted-foreground">${p.price}</span>
              </div>
              <div className="mt-1 text-xs text-muted-foreground">{p.category}</div>
            </Link>
          ))}
        </div>
      </section>

      {user?.preferred_category && (
        <section className="mx-auto max-w-7xl px-6 py-10">
          <div className="flex flex-col gap-6 border border-border p-8 md:flex-row md:items-end md:justify-between">
            <div>
              <span className="eyebrow text-muted-foreground">Perfil detectado</span>
              <h2 className="mt-3 text-4xl">Seleccion para {user.preferred_category}</h2>
              <p className="mt-3 max-w-2xl text-sm text-muted-foreground">
                Home personalizada segun tu historial, recompra y afinidad de estilo.
              </p>
            </div>
            <div className="text-sm text-muted-foreground">
              {user.loyalty_status ?? "Explorador"}
              {user.anniversary_gift_available ? " · Regalo aniversario activo" : ""}
            </div>
          </div>
          <div className="mt-8 grid gap-x-6 gap-y-12 sm:grid-cols-2 lg:grid-cols-4">
            {personalizedProducts.map((p) => (
              <Link key={`personal-${p.id}`} to="/catalog" className="group">
                <div className="relative aspect-square overflow-hidden bg-secondary">
                  <img src={p.image} alt={p.name} className="h-full w-full object-cover transition duration-700 group-hover:scale-105" />
                </div>
                <div className="mt-4 flex items-baseline justify-between">
                  <h3 className="text-sm font-medium">{p.name}</h3>
                  <span className="text-sm text-muted-foreground">${p.price}</span>
                </div>
                <div className="mt-1 text-xs text-muted-foreground">{p.category}</div>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section className="mx-auto max-w-7xl px-6 py-10">
        <div className="flex flex-col items-center bg-primary px-6 py-20 text-center text-primary-foreground">
          <span className="eyebrow opacity-70">Disena tu propia playera</span>
          <h2 className="mt-4 max-w-2xl text-4xl md:text-5xl">Una playera, mil ideas.</h2>
          <p className="mt-4 max-w-md text-sm opacity-80">Abre el configurador y arma tu pieza antes de pasar al carrito.</p>
          <Link to="/customize" className="mt-8">
            <Button variant="secondary" size="lg" className="rounded-none px-8">
              Comenzar
            </Button>
          </Link>
        </div>
      </section>

      <section className="mx-auto max-w-3xl px-6 py-20">
        <span className="eyebrow text-muted-foreground">Preguntas frecuentes</span>
        <h2 className="mt-3 text-4xl">Lo que necesitas saber</h2>
        <Accordion type="single" collapsible className="mt-8">
          {FAQS.map((f, i) => (
            <AccordionItem key={i} value={`f${i}`}>
              <AccordionTrigger className="text-left">{f.q}</AccordionTrigger>
              <AccordionContent className="text-muted-foreground">{f.a}</AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </section>

      <section className="mx-auto max-w-7xl px-6 py-20">
        <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div>
            <span className="eyebrow text-muted-foreground">Resenas</span>
            <h2 className="mt-3 text-4xl">Experiencias</h2>
          </div>
          <div className="w-full md:w-64">
            <Label className="mb-2 block text-xs uppercase tracking-widest text-muted-foreground">Ordenar</Label>
            <Select value={reviewSort} onValueChange={(value) => setReviewSort(value as ReviewSort)}>
              <SelectTrigger className="rounded-none">
                <SelectValue placeholder="Ordenar resenas" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="positive">Mas positivas</SelectItem>
                <SelectItem value="critical">Menos positivas</SelectItem>
                <SelectItem value="helpful">Mas utiles</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <Carousel opts={{ align: "start", loop: reviews.length > 3 }} className="mt-10">
          <CarouselContent>
            {reviews.map((review) => (
              <CarouselItem key={review.id} className="md:basis-1/2 lg:basis-1/3">
                <article className="flex h-full min-h-72 flex-col justify-between border border-border p-6">
                  <div>
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <Stars rating={review.rating} />
                        <p className="mt-3 text-sm leading-6">{review.content}</p>
                      </div>
                      {review.verified ? (
                        <span className="shrink-0 border border-border px-2 py-1 text-[10px] uppercase tracking-widest text-muted-foreground">
                          Compra verificada
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <div className="mt-6">
                    <div className="text-xs text-muted-foreground">{review.author}</div>
                    <div className="mt-4 flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant={review.user_vote === "helpful" ? "default" : "outline"}
                        size="sm"
                        className="rounded-md"
                        onClick={() => handleReviewVote(review.id, "helpful")}
                      >
                        <ThumbsUp className="mr-2 h-4 w-4" />
                        Util {review.helpful_count}
                      </Button>
                      <Button
                        type="button"
                        variant={review.user_vote === "not_helpful" ? "default" : "outline"}
                        size="sm"
                        className="rounded-md"
                        onClick={() => handleReviewVote(review.id, "not_helpful")}
                      >
                        <ThumbsDown className="mr-2 h-4 w-4" />
                        No util {review.not_helpful_count}
                      </Button>
                    </div>
                  </div>
                </article>
              </CarouselItem>
            ))}
          </CarouselContent>
          <CarouselPrevious className="hidden rounded-md md:inline-flex" />
          <CarouselNext className="hidden rounded-md md:inline-flex" />
        </Carousel>

        <div className="mt-12 border-t border-border pt-8">
          {user ? (
            <form className="grid gap-5 md:grid-cols-[280px_1fr_auto]" onSubmit={handleReviewSubmit}>
              <div>
                <Label className="mb-3 block">Tu calificacion</Label>
                <Stars rating={reviewRating} onChange={setReviewRating} />
              </div>
              <div>
                <Label htmlFor="review-content" className="mb-3 block">
                  Tu comentario
                </Label>
                <Textarea
                  id="review-content"
                  value={reviewContent}
                  onChange={(event) => setReviewContent(event.target.value)}
                  minLength={12}
                  maxLength={600}
                  placeholder="Cuenta como fue tu compra, la calidad de la prenda o el seguimiento del pedido."
                  className="min-h-28 rounded-none"
                />
              </div>
              <div className="flex items-end">
                <Button type="submit" disabled={reviewBusy} className="w-full rounded-none px-8 md:w-auto">
                  {reviewBusy ? "Publicando..." : "Publicar"}
                </Button>
              </div>
            </form>
          ) : (
            <p className="text-sm text-muted-foreground">
              <Link to="/auth" className="underline">
                Inicia sesion
              </Link>{" "}
              para votar comentarios y escribir tu propia resena.
            </p>
          )}
        </div>
      </section>

      <SiteFooter />
    </div>
  );
}
