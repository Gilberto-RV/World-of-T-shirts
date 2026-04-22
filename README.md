# World of T-Shirts

Tienda web full stack para venta, personalizacion y administracion de playeras con:

- frontend en React + Vite + TanStack Router
- backend en Flask
- MongoDB como base principal
- integracion opcional con Odoo 19 por XML-RPC
- panel administrativo unificado
- CRM demo con fidelizacion, carritos abandonados y personalizacion por perfil

## Que hace el proyecto

World of T-Shirts simula una operacion ecommerce completa para una marca de playeras:

- muestra un catalogo de productos `push` (en stock) y `pull` (bajo pedido)
- permite personalizar playeras usando una base principal por color y bases del catalogo como molde
- maneja carrito, checkout y pedidos con detalle visual por producto
- guarda clientes, productos, pedidos, seguridad y eventos comerciales en MongoDB
- sincroniza clientes, productos y ordenes con Odoo cuando la integracion esta habilitada
- incluye autenticacion robusta, recuperacion de contrasena y accesos sociales demo
- ofrece panel admin con metricas comerciales, logistica, inventario, seguridad, CRM y Odoo

## Funcionalidades principales

### 1. Catalogo y experiencia de compra

- catalogo filtrable por categoria, stock y precio
- playeras de stock inmediato y bajo pedido
- guia de tallas visible dentro de cada tarjeta de producto
- carrito persistente en el navegador
- checkout demo con envio, notas y resumen de compra
- pasarelas demo para:
  - Visa
  - Mastercard
  - PayPal

### 2. Personalizacion de playeras

- configurador con vista previa en tiempo real
- base principal `WTS-P1` que cambia de imagen segun color:
  - blanco
  - negro
  - arena
  - verde
- seleccion de otras bases del catalogo como molde para personalizacion
- carga de imagen, texto, posicion y tamano del arte
- la base elegida, su SKU y la imagen de preview viajan hasta el pedido

### 3. Pedidos

- creacion de pedidos desde carrito normal y productos personalizados
- detalle de pedido con:
  - datos generales
  - historial de estados
  - pago demo
  - direccion
  - imagen por producto
  - informacion de base usada en personalizados
- cancelacion y solicitud de devolucion demo
- auditoria de cambios de estado para administracion

### 4. Autenticacion y seguridad

- login por correo o telefono
- registro con validaciones de negocio y fortaleza de password
- hashing de contrasena con Werkzeug
- compatibilidad y migracion automatica desde hash SHA-256 legado
- bloqueo temporal por intentos fallidos
- recuperacion de contrasena con token local y expiracion
- Google demo y Apple demo
- cookies de sesion endurecidas y cabeceras de seguridad

### 5. CRM demo y personalizacion comercial

- centralizacion de datos de cliente en Odoo cuando esta activo
- snapshot de carrito por usuario autenticado
- deteccion y seguimiento de carrito abandonado
- generacion de cupon demo para recuperar carrito
- programa de fidelizacion con cupon por aniversario de compra
- deteccion de preferencia por categoria
- deteccion especial de afinidad `Anime`
- portada y recomendaciones personalizadas segun perfil del cliente

### 6. Recomendador

- recomendador por outfit
- combina estilo, ocasion, color y descripcion
- toma en cuenta afinidad Anime y categoria preferida si el usuario ya tiene historial
- prioriza stock, categoria, estilo y ventas historicas

### 7. Panel administrativo

Panel unico en `/admin` con tabs para:

- Resumen
- Pedidos
- Logistica
- Inventario
- CRM
- Usuarios
- Seguridad
- Odoo

Metricas y capacidades incluidas:

- ingresos totales
- pedidos totales
- salud de inventario
- tasa de conversion
- trafico Push vs Pull
- CPA estimado demo
- AOV
- tasa de abandono de carrito
- retencion de clientes
- rotacion de inventario
- pedidos recientes
- alertas de logistica e inventario
- gestion de estados de pedido
- bloqueo y desbloqueo de usuarios
- revision de ligas locales de recuperacion
- revision de outbox de carrito abandonado
- estado y sincronizacion con Odoo

### 8. Inventario y clasificacion ABC

El sistema trabaja con:

- categoria A: alta rotacion, stock fijo, entrega 2 a 5 dias
- categoria B: rotacion media, stock fijo, entrega 2 a 5 dias
- categoria C: personalizados o bajo pedido, entrega 7 a 12 dias

El panel muestra estas politicas como apoyo operativo y comercial.

### 9. Integracion con Odoo

Cuando Odoo esta configurado:

- sincroniza productos desde Odoo hacia MongoDB
- puede sembrar productos locales en Odoo
- crea o reutiliza `res.partner`
- crea `sale.order`
- evita duplicar ordenes ya enlazadas
- permite reintento manual desde admin

Si Odoo no esta disponible:

- la tienda sigue funcionando con MongoDB
- los pedidos se guardan localmente
- se conserva el estado de sincronizacion y el error

## Arquitectura del proyecto

### Backend

- `app.py`: aplicacion Flask, API, autenticacion, pedidos, dashboard, CRM y Odoo
- `odoo_client.py`: cliente XML-RPC para Odoo
- `env_loader.py`: carga de variables de entorno
- `seed_odoo_products.py`: siembra de productos hacia Odoo
- `sync_products.py`: sincronizacion desde Odoo hacia MongoDB
- `test_odoo_integration.py`: prueba de integracion con Odoo

### Frontend

- `frontend/src/routes`: rutas SPA
- `frontend/src/hooks`: auth, carrito y utilidades de cliente
- `frontend/src/data/products.ts`: reglas de catalogo y bases personalizables
- `frontend/src/lib/api.ts`: cliente API
- `frontend/src/lib/telemetry.ts`: eventos demo de analytics

### Otros directorios

- `templates/`: vistas legacy de Flask
- `static/`: recursos legacy y bases SVG
- `.tmp/`: outbox local de recuperacion y carrito abandonado

## Stack tecnologico

### Backend

- Python
- Flask
- PyMongo
- python-dotenv

### Frontend

- React 19
- Vite
- TypeScript
- TanStack Router
- Radix UI
- Tailwind CSS
- Sonner

### Datos e integracion

- MongoDB
- Odoo 19 por XML-RPC

## Requisitos para instalar y ejecutar

Necesitas tener instalado:

- Python 3 con `venv`
- Node.js con `npm`
- una base MongoDB accesible por URI
- Odoo 19 solo si quieres usar la integracion ERP

## Instalacion

### 1. Clonar o abrir el proyecto

Ubicate en la carpeta raiz del proyecto:

```powershell
cd "C:\Users\soul0\Documents\New project"
```

### 2. Crear y activar entorno virtual de Python

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
```

### 3. Instalar dependencias del backend

```powershell
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
```

### 4. Instalar dependencias del frontend

```powershell
cd frontend
npm install
cd ..
```

### 5. Configurar variables de entorno

Copia `.env.example` a `.env` y ajusta valores reales:

```powershell
Copy-Item .env.example .env
```

Variables minimas para ejecutar el proyecto:

```env
MONGO_URI=mongodb+srv://usuario:password@cluster.mongodb.net/
MONGO_DB_NAME=world_of_tshirts
SECRET_KEY=world-of-tshirts-secret-key
PORT=5000
APP_DEBUG=false
APP_BASE_URL=http://127.0.0.1:5000
SESSION_COOKIE_SECURE=false
SESSION_COOKIE_SAMESITE=Lax
SESSION_LIFETIME_HOURS=8
PASSWORD_HASH_METHOD=pbkdf2:sha256:260000
AUTH_RATE_LIMIT_WINDOW_SECONDS=300
LOGIN_RATE_LIMIT_MAX=12
RESET_RATE_LIMIT_MAX=5
PASSWORD_RESET_TOKEN_MINUTES=30
LOCAL_PASSWORD_RESET_SHOW_LINK=true
ABANDONED_CART_MINUTES=45
ABANDONED_CART_COUPON_PERCENT=10
ANNIVERSARY_GIFT_PERCENT=15
```

### 6. Configuracion opcional de Odoo

Si quieres usar Odoo, agrega tambien:

```env
ODOO_URL=http://localhost:8069
ODOO_DB=odoo19
ODOO_USERNAME=integracion@tu-dominio.com
ODOO_PASSWORD=tu_api_key_o_password
ODOO_SYNC_PRODUCTS_ON_STARTUP=false
ODOO_PUSH_ORDERS=true
ODOO_CONFIRM_SALE_ORDERS=true
ODOO_DEFAULT_CATEGORY=ERP
ODOO_CUSTOM_PRODUCT_SKU=WTS-P1
```

Si no vas a usar Odoo, puedes dejar esas variables vacias o sin configurar.

## Como ejecutar el proyecto

Tienes dos formas recomendadas.

### Opcion A. Arranque rapido con Flask sirviendo el build

Primero genera el build del frontend:

```powershell
cd frontend
npm run build
cd ..
```

Luego inicia la app:

```powershell
.\start-world-of-tshirts.ps1
```

Si no quieres que abra navegador automaticamente:

```powershell
.\start-world-of-tshirts.ps1 -NoBrowser
```

La app abre en:

```text
http://localhost:5000
```

### Opcion B. Desarrollo separado frontend + backend

Terminal 1, backend:

```powershell
.\.venv\Scripts\Activate.ps1
python app.py
```

Terminal 2, frontend:

```powershell
cd frontend
npm run dev
```

En modo desarrollo, Vite hace proxy de `/api` y `/healthz` hacia Flask en `http://127.0.0.1:5000`.

## Cuenta admin por defecto

Al iniciar con base limpia, el proyecto siembra un administrador por defecto:

```text
correo: admin@gmail.com
password: admin123
```

## Rutas importantes

### Cliente

- `/`
- `/catalog`
- `/customize`
- `/cart`
- `/checkout`
- `/orders`
- `/profile`
- `/recommend`
- `/auth`
- `/reset-password`

### Admin

- `/admin`

### API principal

- `/api/auth/*`
- `/api/products`
- `/api/orders`
- `/api/customer/orders`
- `/api/dashboard`
- `/api/logistics/dashboard`
- `/api/inventory/dashboard`
- `/api/admin/users`
- `/api/admin/security/password-reset-outbox`
- `/api/admin/crm/abandoned-cart-outbox`
- `/api/admin/odoo/status`
- `/api/admin/odoo/sync-products`

## Flujos demo soportados

### Recuperacion de contrasena

- genera liga local
- la escribe en `.tmp/password-reset-links.log`
- puede redirigir directo al reset local

### Carrito abandonado

- guarda snapshot por usuario autenticado
- si pasa el umbral de inactividad, genera cupon demo
- escribe seguimiento local en `.tmp/abandoned-cart-emails.log`
- lo muestra en el tab CRM del panel admin

### Pagos

- Visa demo
- Mastercard demo
- PayPal demo

No se hacen cargos reales.

## Scripts utiles

### Probar integracion con Odoo

```powershell
python test_odoo_integration.py
```

### Sembrar productos en Odoo

Preview:

```powershell
python seed_odoo_products.py
```

Aplicar:

```powershell
python seed_odoo_products.py --apply
```

### Sincronizar productos desde Odoo

Preview:

```powershell
python sync_products.py --source odoo
```

Aplicar:

```powershell
python sync_products.py --source odoo --apply
```

## Estado funcional del proyecto

Actualmente el proyecto ya cubre de forma integrada:

- ecommerce demo completo
- personalizacion de playeras
- autenticacion reforzada
- pedidos y seguimiento
- panel admin comercial y operativo
- CRM demo
- integracion opcional con Odoo

## Notas

- MongoDB es la base principal del proyecto.
- Odoo es una integracion complementaria, no reemplaza MongoDB.
- El proyecto esta preparado para presentacion academica y demo funcional local.
- Varias funciones son demo-realistas: se comportan como un sistema real, pero sin proveedores de pago o correo productivos.
