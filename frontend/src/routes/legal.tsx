import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";
import { SiteHeader, SiteFooter } from "@/components/site-chrome";
import logo from "@/assets/world-of-tshirts-logo.svg";

export const Route = createFileRoute("/legal")({
  component: LegalPage,
});

const privacyData = [
  "Nombre, correo electronico, telefono y contrasena cifrada.",
  "Direccion de envio por defecto, ciudad, estado y codigo postal cuando el usuario los guarda.",
  "Historial de pedidos, articulos, tallas, cantidades, costos unitarios, totales, estado del pedido y fecha estimada de entrega.",
  "Preferencias de personalizacion: color, talla, texto, imagen subida por el usuario y notas del diseno.",
  "Datos de pago demo: metodo, nombre en tarjeta, expiracion y ultimos cuatro digitos. No se almacena CVV ni numero completo de tarjeta.",
  "Resenas publicadas, calificacion por estrellas, votos de utilidad y datos necesarios para evitar votos duplicados.",
  "Datos tecnicos necesarios para seguridad: cookies de sesion, intentos fallidos de acceso y tokens locales de recuperacion de contrasena.",
];

const primaryPurposes = [
  "Crear y administrar cuentas de usuario.",
  "Autenticar sesiones, proteger cuentas y permitir recuperacion de contrasena en modo local.",
  "Procesar pedidos, calcular totales, reservar inventario y mostrar seguimiento al cliente.",
  "Guardar preferencias de perfil, direccion por defecto y tarjeta demo guardada.",
  "Gestionar prendas personalizadas, incluyendo texto, color, talla e imagen proporcionada por el usuario.",
  "Publicar y administrar resenas, calificaciones y votos de utilidad.",
  "Atender cancelaciones, devoluciones, soporte y solicitudes relacionadas con pedidos.",
];

const secondaryPurposes = [
  "Mejorar el catalogo, la experiencia de compra y el recomendador por outfit.",
  "Analizar internamente productos, inventario y desempeno de pedidos desde el panel de administracion.",
  "Mostrar resenas y testimonios dentro del sitio.",
];

const securityMeasures = [
  "Contrasenas almacenadas con hash seguro mediante Werkzeug/PBKDF2, no en texto plano.",
  "Version de sesion para invalidar sesiones antiguas despues de cambios sensibles como recuperacion de contrasena.",
  "Bloqueo temporal tras intentos fallidos de inicio de sesion.",
  "Cookies de sesion con HttpOnly y SameSite.",
  "Cabeceras de seguridad como Content-Security-Policy, X-Frame-Options y Referrer-Policy.",
  "Acceso administrativo reducido a rol administrador y usuarios comunes.",
  "Recuperacion de contrasena local mediante archivo de salida controlado para el entorno de desarrollo.",
];

const productRows = [
  ["Stock inmediato", "Productos push disponibles en inventario local.", "Preparacion aproximada de 24 a 48 h, sujeto a existencia."],
  ["Bajo pedido", "Productos pull o de baja rotacion que requieren preparacion adicional.", "Entrega aproximada de 4 a 6 dias segun modelo y disponibilidad."],
  ["Personalizados", "Playeras configuradas por el usuario con color, texto, imagen o notas de diseno.", "Produccion bajo pedido; puede requerir validacion del diseno antes de enviarse."],
];

const transferRows = [
  ["MongoDB", "Almacenamiento de usuarios, pedidos, productos, resenas y datos operativos del sistema."],
  ["Proveedores logisticos", "Entrega fisica de productos cuando el pedido deba enviarse al cliente."],
  ["Proveedores de impresion o produccion", "Fabricacion de prendas personalizadas o bajo pedido, solo cuando sea necesario."],
  ["Autoridades competentes", "Atencion de requerimientos legales debidamente fundados."],
];

const cookieRows = [
  ["Sesion", "Mantener la sesion iniciada y proteger el acceso a la cuenta.", "Sesion / hasta el vencimiento configurado."],
  ["Carrito local", "Conservar articulos del carrito y configuraciones de compra en el navegador.", "Persistente local hasta que el usuario limpie el carrito o el navegador."],
  ["Preferencias funcionales", "Recordar datos que el usuario decida guardar, como direccion o tarjeta demo.", "Persistente mientras exista la cuenta o hasta que el usuario lo edite."],
];

function LegalPage() {
  useEffect(() => {
    const hash = window.location.hash.replace("#", "");
    if (hash) {
      const el = document.getElementById(hash);
      el?.scrollIntoView({ behavior: "smooth" });
    }
  }, []);

  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />
      <main className="mx-auto max-w-6xl px-6 py-16">
        <div className="max-w-3xl">
          <img src={logo} alt="World of T-Shirts" className="mb-8 h-16 w-auto" />
          <p className="eyebrow text-muted-foreground">Centro legal</p>
          <h1 className="mt-2 font-display text-4xl md:text-5xl">Informacion legal</h1>
          <p className="mt-4 text-sm leading-6 text-muted-foreground">
            Este centro legal adapta el aviso proporcionado al estado actual del proyecto: tienda local con Flask,
            MongoDB, cuentas de cliente, pedidos, resenas, recuperacion de contrasena local, pagos demo y panel de
            administracion. Las referencias a pasarelas reales, CFDI, publicidad, analitica externa u Odoo productivo
            solo aplicaran cuando esas integraciones se habiliten formalmente.
          </p>
          <p className="mt-3 text-xs text-muted-foreground">Fecha de ultima actualizacion: 19 de abril de 2026.</p>
        </div>

        <div className="mt-12 grid gap-12 lg:grid-cols-[240px_1fr]">
          <aside className="space-y-2 text-sm">
            <Anchor href="#proveedor">Responsable</Anchor>
            <Anchor href="#privacidad">Aviso de privacidad</Anchor>
            <Anchor href="#transferencias">Transferencias</Anchor>
            <Anchor href="#cookies">Cookies</Anchor>
            <Anchor href="#terminos">Terminos y condiciones</Anchor>
            <Anchor href="#devoluciones">Cancelaciones y devoluciones</Anchor>
            <p className="pt-6 text-xs text-muted-foreground">
              Enlaces directos: <a href="/aviso-privacidad">aviso de privacidad</a>,{" "}
              <a href="/terminos-condiciones">terminos</a>.
            </p>
          </aside>

          <div className="space-y-16">
            <LegalSection id="proveedor" eyebrow="Identificacion" title="Responsable de los datos">
              <div className="space-y-3 text-sm leading-6 text-muted-foreground">
                <p>
                  <strong className="text-foreground">Nombre comercial:</strong> World of T-Shirts.
                </p>
                <p>
                  <strong className="text-foreground">Razon social base:</strong> World of T-Shirts, S. de R.L. de C.V.
                </p>
                <p>
                  <strong className="text-foreground">Domicilio fiscal:</strong> pendiente de confirmar antes de una
                  publicacion productiva. El documento proporcionado menciona Apizaco, Tlaxcala como referencia.
                </p>
                <p>
                  <strong className="text-foreground">Privacidad:</strong> privacidad@worldoftshirts.mx.
                </p>
                <p>
                  <strong className="text-foreground">Atencion general:</strong> hola@worldoftshirts.mx.
                </p>
                <p>
                  <strong className="text-foreground">Horario:</strong> lunes a viernes, 9:00 a 18:00.
                </p>
              </div>
            </LegalSection>

            <LegalSection id="privacidad" eyebrow="Datos personales" title="Aviso de privacidad">
              <p className="text-sm leading-6 text-muted-foreground">
                World of T-Shirts trata datos personales para operar la tienda, crear cuentas, procesar pedidos,
                mostrar seguimiento, habilitar resenas, recuperar contrasenas y administrar el servicio desde el panel
                local.
              </p>
              <Subheading>Datos que recabamos actualmente</Subheading>
              <BulletList items={privacyData} />
              <Subheading>Finalidades primarias</Subheading>
              <BulletList items={primaryPurposes} />
              <Subheading>Finalidades secundarias</Subheading>
              <BulletList items={secondaryPurposes} />
              <p className="mt-4 text-sm leading-6 text-muted-foreground">
                Actualmente no se usan Google Analytics, Meta Ads, remarketing, PayPal, Mercado Pago, Stripe ni CFDI
                dentro del flujo activo. Si se activan, este aviso debera actualizarse antes de recopilar o transferir
                datos adicionales.
              </p>
              <Subheading>Derechos ARCO y revocacion</Subheading>
              <p className="mt-3 text-sm leading-6 text-muted-foreground">
                El titular puede solicitar acceso, rectificacion, cancelacion u oposicion al tratamiento de sus datos,
                o revocar consentimientos secundarios, escribiendo a privacidad@worldoftshirts.mx con nombre completo,
                correo asociado a la cuenta, derecho que desea ejercer, descripcion clara de la solicitud e
                identificacion oficial vigente. El plazo maximo de respuesta sera de 20 dias habiles contados desde la
                recepcion de una solicitud completa.
              </p>
              <Subheading>Medidas de seguridad</Subheading>
              <BulletList items={securityMeasures} />
            </LegalSection>

            <LegalSection id="transferencias" eyebrow="Terceros" title="Transferencias y encargados">
              <p className="text-sm leading-6 text-muted-foreground">
                World of T-Shirts no vende ni renta datos personales. Las transferencias o encargos se limitan a lo
                necesario para operar la tienda y cumplir obligaciones legales.
              </p>
              <LegalTable headers={["Destinatario", "Finalidad"]} rows={transferRows} />
            </LegalSection>

            <LegalSection id="cookies" eyebrow="Navegacion" title="Aviso de cookies">
              <p className="text-sm leading-6 text-muted-foreground">
                El sitio utiliza cookies y almacenamiento local necesarios para sesion, carrito y funcionamiento de la
                tienda. No se declaran cookies publicitarias ni analitica de terceros en el estado actual del proyecto.
              </p>
              <LegalTable headers={["Tipo", "Finalidad", "Duracion"]} rows={cookieRows} />
              <p className="mt-4 text-sm leading-6 text-muted-foreground">
                El usuario puede borrar cookies y datos locales desde su navegador. Deshabilitar cookies esenciales
                puede afectar inicio de sesion, carrito y seguridad.
              </p>
            </LegalSection>

            <LegalSection id="terminos" eyebrow="Compra" title="Terminos y condiciones">
              <BulletList
                items={[
                  "El uso del sitio y la realizacion de pedidos implica aceptar estos terminos.",
                  "Para comprar o publicar resenas se requiere iniciar sesion con informacion veraz y actualizada.",
                  "Los precios se muestran en pesos mexicanos. El checkout actual funciona como flujo demo y registra pagos autorizados de prueba.",
                  "El cliente debe revisar talla, cantidad, color, texto, imagen y notas de personalizacion antes de confirmar.",
                  "La tienda puede rechazar personalizaciones que incluyan contenido ilegal, ofensivo o que infrinja derechos de terceros.",
                  "Las imagenes de productos y mockups son ilustrativas y pueden variar ligeramente respecto a la prenda final.",
                  "El panel de administracion permite seguimiento de pedidos, inventario, usuarios y seguridad en el entorno local.",
                ]}
              />
              <Subheading>Clasificacion de productos</Subheading>
              <LegalTable headers={["Tipo", "Descripcion", "Tiempo estimado"]} rows={productRows} />
            </LegalSection>

            <LegalSection id="devoluciones" eyebrow="Pedidos" title="Cancelaciones y devoluciones">
              <BulletList
                items={[
                  "El cliente puede cancelar un pedido desde su cuenta mientras el estado operativo lo permita.",
                  "Las devoluciones proceden cuando el pedido se encuentra entregado y existe causa razonable para revision.",
                  "Los productos personalizados no estan sujetos a devolucion por arrepentimiento o error de talla atribuible al cliente, salvo defecto de fabricacion.",
                  "Para incidencias se puede solicitar evidencia fotografica y numero de pedido.",
                  "Los tiempos de entrega son aproximados y pueden variar por disponibilidad, produccion o causas fuera del control de la tienda.",
                ]}
              />
            </LegalSection>
          </div>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}

function Anchor({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} className="block text-muted-foreground hover:text-foreground">
      {children}
    </a>
  );
}

function LegalSection({
  id,
  eyebrow,
  title,
  children,
}: {
  id: string;
  eyebrow: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <article id={id} className="scroll-mt-28 border-b border-border pb-12 last:border-b-0">
      <p className="eyebrow text-muted-foreground">{eyebrow}</p>
      <h2 className="mt-2 font-display text-3xl">{title}</h2>
      <div className="mt-6">{children}</div>
    </article>
  );
}

function Subheading({ children }: { children: React.ReactNode }) {
  return <h3 className="mt-8 text-lg font-medium">{children}</h3>;
}

function BulletList({ items }: { items: string[] }) {
  return (
    <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-6 text-muted-foreground">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  );
}

function LegalTable({ headers, rows }: { headers: string[]; rows: string[][] }) {
  return (
    <div className="mt-5 overflow-x-auto border border-border">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead className="bg-secondary/60 text-foreground">
          <tr>
            {headers.map((header) => (
              <th key={header} className="border-b border-border px-4 py-3 font-medium">
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="text-muted-foreground">
          {rows.map((row) => (
            <tr key={row.join("-")} className="border-b border-border last:border-b-0">
              {row.map((cell) => (
                <td key={cell} className="px-4 py-3 align-top">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
