import { Link } from "@tanstack/react-router";
import { useEffect } from "react";
import { useAuth } from "@/hooks/useAuth";
import { useCart } from "@/hooks/useCart";
import { Button } from "@/components/ui/button";
import { ShoppingBag, User } from "lucide-react";
import { isStaff } from "@/hooks/useStaffRedirect";
import logo from "@/assets/world-of-tshirts-logo.svg";
import { getAnalyticsSessionId } from "@/lib/telemetry";

export function SiteHeader() {
  const { user, roles, signOut } = useAuth();
  const { count, items } = useCart();
  const staff = isStaff(roles);

  useEffect(() => {
    if (!user || staff) return;
    fetch("/api/customer/cart/snapshot", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        session_id: getAnalyticsSessionId(),
        items,
      }),
    }).catch(() => undefined);
  }, [items, staff, user]);

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/80 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-6">
        <Link to="/" className="flex items-center" aria-label="World of T-Shirts">
          <img src={logo} alt="World of T-Shirts" className="h-9 w-auto" />
        </Link>
        <nav className="hidden items-center gap-8 text-sm md:flex">
          {!staff && (
            <>
              <Link to="/catalog" activeProps={{ className: "text-foreground" }} className="text-muted-foreground transition hover:text-foreground">Catalogo</Link>
              <Link to="/recommend" activeProps={{ className: "text-foreground" }} className="text-muted-foreground transition hover:text-foreground">Recomendador</Link>
              <Link to="/customize" activeProps={{ className: "text-foreground" }} className="text-muted-foreground transition hover:text-foreground">Personaliza</Link>
              <Link to="/about" activeProps={{ className: "text-foreground" }} className="text-muted-foreground transition hover:text-foreground">Historia</Link>
            </>
          )}
          {staff && (
            <>
              {roles.includes("admin") && <Link to="/admin" activeProps={{ className: "text-foreground" }} className="text-muted-foreground transition hover:text-foreground">Administracion</Link>}
            </>
          )}
        </nav>
        <div className="flex items-center gap-2">
          {user ? (
            <>
              <Link to="/profile">
                <Button variant="ghost" size="icon" aria-label="Perfil"><User className="h-4 w-4" /></Button>
              </Link>
              <Button variant="ghost" size="sm" onClick={() => signOut()}>Salir</Button>
            </>
          ) : (
            <Link to="/auth"><Button variant="ghost" size="sm">Entrar</Button></Link>
          )}
          {!staff && (
            <Link to="/cart" aria-label="Carrito">
              <Button variant="ghost" size="icon" className="relative">
                <ShoppingBag className="h-4 w-4" />
                {count > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-md bg-foreground px-1 text-[10px] font-medium text-background">
                    {count}
                  </span>
                )}
              </Button>
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="mt-24 border-t border-border bg-secondary/40">
      <div className="mx-auto grid max-w-7xl gap-10 px-6 py-16 md:grid-cols-2 lg:grid-cols-5">
        <div>
          <img src={logo} alt="World of T-Shirts" className="h-12 w-auto" />
          <p className="mt-3 text-sm text-muted-foreground">El universo de la playera. Esenciales en stock y piezas bajo pedido, hechas con algodon premium.</p>
        </div>
        <div>
          <div className="eyebrow text-muted-foreground">Tienda</div>
          <ul className="mt-4 space-y-2 text-sm">
            <li><Link to="/catalog" className="hover:text-foreground text-muted-foreground">Catalogo</Link></li>
            <li><Link to="/recommend" className="hover:text-foreground text-muted-foreground">Recomendador</Link></li>
            <li><Link to="/customize" className="hover:text-foreground text-muted-foreground">Personaliza</Link></li>
          </ul>
        </div>
        <div>
          <div className="eyebrow text-muted-foreground">Cuenta</div>
          <ul className="mt-4 space-y-2 text-sm">
            <li><Link to="/auth" className="hover:text-foreground text-muted-foreground">Entrar</Link></li>
            <li><Link to="/profile" className="hover:text-foreground text-muted-foreground">Mi perfil</Link></li>
            <li><Link to="/orders" className="hover:text-foreground text-muted-foreground">Mis pedidos</Link></li>
          </ul>
        </div>
        <div>
          <div className="eyebrow text-muted-foreground">Legal</div>
          <ul className="mt-4 space-y-2 text-sm">
            <li>
              <Link to="/legal" className="text-muted-foreground hover:text-foreground">
                Centro legal
              </Link>
            </li>
            <li>
              <a href="/aviso-privacidad" className="text-muted-foreground hover:text-foreground">
                Aviso de privacidad
              </a>
            </li>
            <li>
              <a href="/terminos-condiciones" className="text-muted-foreground hover:text-foreground">
                Terminos y condiciones
              </a>
            </li>
          </ul>
        </div>
        <div>
          <div className="eyebrow text-muted-foreground">Contacto</div>
          <p className="mt-4 text-sm text-muted-foreground">hola@worldoftshirts.mx<br />Ciudad de Mexico</p>
        </div>
      </div>
      <div className="border-t border-border py-6 text-center text-xs text-muted-foreground">World of T-shirts - Todos los derechos reservados.</div>
    </footer>
  );
}
