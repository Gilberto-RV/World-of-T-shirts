# Diseno de Base de Datos y Flujos de Registro/Autenticacion

## Contexto del sistema

Este diseno esta adaptado al caso del equipo para `World of T-Shirts`, una tienda electronica de playeras con:

- catalogo de productos en stock y bajo pedido
- personalizacion de playeras
- carrito y checkout
- pedidos, pagos y envios
- integracion con Odoo
- autenticacion local y social

Aunque la implementacion actual usa MongoDB, este documento propone un **modelo logico relacional normalizado en 3FN** para documentar claramente entidades, relaciones, integridad referencial y procesos de seguridad.

## Objetivos del diseno

- mantener consistencia de datos entre clientes, pedidos, pagos e inventario
- evitar redundancia y anomalias de insercion, actualizacion o borrado
- soportar operaciones del negocio electronico y trazabilidad
- permitir autenticacion segura con hash de contrasenas, 2FA, JWT y OAuth
- facilitar futuras integraciones con ERP, CRM o servicios externos

## Diseno de Base de Datos

### Criterios de normalizacion

El modelo se plantea en **Tercera Forma Normal (3FN)**:

- cada tabla representa una sola entidad o relacion de negocio
- los atributos dependen unicamente de la clave primaria
- no existen dependencias transitivas entre atributos no clave
- los catalogos y estados se separan para reducir duplicidad

### Entidades principales

#### Seguridad y usuarios

- `roles`
- `users`
- `user_credentials`
- `oauth_accounts`
- `two_factor_methods`
- `user_sessions`
- `refresh_tokens`
- `password_reset_tokens`
- `audit_log`

#### Comercio electronico

- `categories`
- `products`
- `product_variants`
- `inventory`
- `carts`
- `cart_items`
- `orders`
- `order_items`
- `customizations`
- `payments`
- `shipments`
- `order_status_history`
- `coupons`
- `user_coupons`

#### Integracion externa

- `external_integrations`
- `external_sync_events`

### Modelo E-R propuesto

```mermaid
erDiagram
    ROLES ||--o{ USERS : asigna
    USERS ||--|| USER_CREDENTIALS : posee
    USERS ||--o{ OAUTH_ACCOUNTS : vincula
    USERS ||--o{ TWO_FACTOR_METHODS : configura
    USERS ||--o{ USER_SESSIONS : inicia
    USERS ||--o{ REFRESH_TOKENS : recibe
    USERS ||--o{ PASSWORD_RESET_TOKENS : solicita
    USERS ||--o{ CARTS : crea
    USERS ||--o{ ORDERS : realiza
    USERS ||--o{ USER_COUPONS : obtiene
    USERS ||--o{ AUDIT_LOG : genera

    CATEGORIES ||--o{ PRODUCTS : agrupa
    PRODUCTS ||--o{ PRODUCT_VARIANTS : contiene
    PRODUCT_VARIANTS ||--|| INVENTORY : controla
    CARTS ||--o{ CART_ITEMS : incluye
    PRODUCT_VARIANTS ||--o{ CART_ITEMS : referencia

    ORDERS ||--o{ ORDER_ITEMS : contiene
    PRODUCT_VARIANTS ||--o{ ORDER_ITEMS : vende
    ORDER_ITEMS ||--o| CUSTOMIZATIONS : personaliza
    ORDERS ||--o{ PAYMENTS : registra
    ORDERS ||--o{ SHIPMENTS : despacha
    ORDERS ||--o{ ORDER_STATUS_HISTORY : rastrea

    COUPONS ||--o{ USER_COUPONS : asigna
    USER_COUPONS ||--o{ ORDERS : aplica

    USERS ||--o{ EXTERNAL_INTEGRATIONS : sincroniza
    ORDERS ||--o{ EXTERNAL_SYNC_EVENTS : exporta
    PRODUCTS ||--o{ EXTERNAL_SYNC_EVENTS : sincroniza
```

### Tablas y campos clave

#### 1. `roles`

| Campo | Tipo | Restriccion |
|---|---|---|
| `role_id` | PK | no nulo |
| `name` | varchar | unico, no nulo |
| `description` | varchar | nulo permitido |

#### 2. `users`

| Campo | Tipo | Restriccion |
|---|---|---|
| `user_id` | PK | no nulo |
| `role_id` | FK -> `roles.role_id` | no nulo |
| `email` | varchar | unico, no nulo |
| `phone` | varchar | unico parcial |
| `first_name` | varchar | no nulo |
| `last_name` | varchar | no nulo |
| `status` | varchar | activo, bloqueado, pendiente |
| `failed_login_attempts` | int | default 0 |
| `locked_until` | datetime | nulo permitido |
| `created_at` | datetime | no nulo |
| `updated_at` | datetime | no nulo |

#### 3. `user_credentials`

| Campo | Tipo | Restriccion |
|---|---|---|
| `credential_id` | PK | no nulo |
| `user_id` | FK -> `users.user_id` | unico, no nulo |
| `password_hash` | varchar | no nulo |
| `hash_algorithm` | varchar | no nulo |
| `password_changed_at` | datetime | no nulo |
| `must_rotate_password` | boolean | default false |

Nota: separar credenciales de `users` reduce exposicion de datos sensibles y mantiene 3FN.

#### 4. `oauth_accounts`

| Campo | Tipo | Restriccion |
|---|---|---|
| `oauth_account_id` | PK | no nulo |
| `user_id` | FK -> `users.user_id` | no nulo |
| `provider` | varchar | no nulo |
| `provider_user_id` | varchar | no nulo |
| `email_at_provider` | varchar | nulo permitido |
| `created_at` | datetime | no nulo |

Restriccion recomendada: `UNIQUE(provider, provider_user_id)`.

#### 5. `two_factor_methods`

| Campo | Tipo | Restriccion |
|---|---|---|
| `two_factor_id` | PK | no nulo |
| `user_id` | FK -> `users.user_id` | no nulo |
| `method_type` | varchar | TOTP, SMS, email |
| `secret_encrypted` | varchar | no nulo |
| `is_verified` | boolean | default false |
| `enabled` | boolean | default false |
| `created_at` | datetime | no nulo |

#### 6. `categories`

| Campo | Tipo | Restriccion |
|---|---|---|
| `category_id` | PK | no nulo |
| `name` | varchar | unico, no nulo |
| `description` | varchar | nulo permitido |

#### 7. `products`

| Campo | Tipo | Restriccion |
|---|---|---|
| `product_id` | PK | no nulo |
| `category_id` | FK -> `categories.category_id` | no nulo |
| `sku_base` | varchar | unico, no nulo |
| `name` | varchar | no nulo |
| `strategy_type` | varchar | push, pull, hibrida |
| `abc_class` | char | A, B, C |
| `description` | text | nulo permitido |
| `active` | boolean | default true |

#### 8. `product_variants`

| Campo | Tipo | Restriccion |
|---|---|---|
| `variant_id` | PK | no nulo |
| `product_id` | FK -> `products.product_id` | no nulo |
| `sku` | varchar | unico, no nulo |
| `size` | varchar | no nulo |
| `color` | varchar | no nulo |
| `unit_price` | decimal | no nulo |
| `lead_time_days` | int | no nulo |
| `is_customizable` | boolean | default false |

#### 9. `inventory`

| Campo | Tipo | Restriccion |
|---|---|---|
| `inventory_id` | PK | no nulo |
| `variant_id` | FK -> `product_variants.variant_id` | unico, no nulo |
| `stock_available` | int | no nulo |
| `safety_stock` | int | no nulo |
| `reorder_point` | int | no nulo |
| `updated_at` | datetime | no nulo |

#### 10. `carts`

| Campo | Tipo | Restriccion |
|---|---|---|
| `cart_id` | PK | no nulo |
| `user_id` | FK -> `users.user_id` | no nulo |
| `status` | varchar | activo, abandonado, convertido |
| `created_at` | datetime | no nulo |
| `updated_at` | datetime | no nulo |

#### 11. `cart_items`

| Campo | Tipo | Restriccion |
|---|---|---|
| `cart_item_id` | PK | no nulo |
| `cart_id` | FK -> `carts.cart_id` | no nulo |
| `variant_id` | FK -> `product_variants.variant_id` | no nulo |
| `quantity` | int | no nulo |
| `unit_price` | decimal | no nulo |

Restriccion recomendada: `UNIQUE(cart_id, variant_id)`.

#### 12. `orders`

| Campo | Tipo | Restriccion |
|---|---|---|
| `order_id` | PK | no nulo |
| `user_id` | FK -> `users.user_id` | no nulo |
| `coupon_assignment_id` | FK -> `user_coupons.user_coupon_id` | nulo permitido |
| `order_number` | varchar | unico, no nulo |
| `status` | varchar | no nulo |
| `subtotal` | decimal | no nulo |
| `discount_total` | decimal | no nulo |
| `shipping_total` | decimal | no nulo |
| `grand_total` | decimal | no nulo |
| `created_at` | datetime | no nulo |

#### 13. `order_items`

| Campo | Tipo | Restriccion |
|---|---|---|
| `order_item_id` | PK | no nulo |
| `order_id` | FK -> `orders.order_id` | no nulo |
| `variant_id` | FK -> `product_variants.variant_id` | no nulo |
| `quantity` | int | no nulo |
| `unit_price` | decimal | no nulo |
| `line_total` | decimal | no nulo |

#### 14. `customizations`

| Campo | Tipo | Restriccion |
|---|---|---|
| `customization_id` | PK | no nulo |
| `order_item_id` | FK -> `order_items.order_item_id` | unico, no nulo |
| `base_variant_id` | FK -> `product_variants.variant_id` | no nulo |
| `design_url` | varchar | nulo permitido |
| `custom_text` | varchar | nulo permitido |
| `print_position` | varchar | nulo permitido |
| `scale_percent` | decimal | nulo permitido |

#### 15. `payments`

| Campo | Tipo | Restriccion |
|---|---|---|
| `payment_id` | PK | no nulo |
| `order_id` | FK -> `orders.order_id` | no nulo |
| `payment_method` | varchar | tarjeta, paypal, otro |
| `provider_reference` | varchar | nulo permitido |
| `payment_status` | varchar | pendiente, autorizado, rechazado, reembolsado |
| `amount` | decimal | no nulo |
| `paid_at` | datetime | nulo permitido |

#### 16. `shipments`

| Campo | Tipo | Restriccion |
|---|---|---|
| `shipment_id` | PK | no nulo |
| `order_id` | FK -> `orders.order_id` | no nulo |
| `carrier` | varchar | nulo permitido |
| `tracking_number` | varchar | unico parcial |
| `shipment_status` | varchar | preparado, enviado, entregado |
| `shipped_at` | datetime | nulo permitido |
| `delivered_at` | datetime | nulo permitido |

#### 17. `order_status_history`

| Campo | Tipo | Restriccion |
|---|---|---|
| `history_id` | PK | no nulo |
| `order_id` | FK -> `orders.order_id` | no nulo |
| `status` | varchar | no nulo |
| `detail` | varchar | nulo permitido |
| `changed_at` | datetime | no nulo |
| `changed_by_user_id` | FK -> `users.user_id` | nulo permitido |

#### 18. `coupons`

| Campo | Tipo | Restriccion |
|---|---|---|
| `coupon_id` | PK | no nulo |
| `code` | varchar | unico, no nulo |
| `discount_type` | varchar | porcentaje, monto fijo |
| `discount_value` | decimal | no nulo |
| `valid_from` | datetime | no nulo |
| `valid_to` | datetime | no nulo |
| `active` | boolean | default true |

#### 19. `user_coupons`

| Campo | Tipo | Restriccion |
|---|---|---|
| `user_coupon_id` | PK | no nulo |
| `user_id` | FK -> `users.user_id` | no nulo |
| `coupon_id` | FK -> `coupons.coupon_id` | no nulo |
| `assigned_at` | datetime | no nulo |
| `used_at` | datetime | nulo permitido |
| `status` | varchar | disponible, usado, vencido |

#### 20. `user_sessions`

| Campo | Tipo | Restriccion |
|---|---|---|
| `session_id` | PK | no nulo |
| `user_id` | FK -> `users.user_id` | no nulo |
| `ip_address` | varchar | nulo permitido |
| `user_agent` | varchar | nulo permitido |
| `started_at` | datetime | no nulo |
| `expires_at` | datetime | no nulo |
| `revoked_at` | datetime | nulo permitido |

#### 21. `refresh_tokens`

| Campo | Tipo | Restriccion |
|---|---|---|
| `refresh_token_id` | PK | no nulo |
| `user_id` | FK -> `users.user_id` | no nulo |
| `session_id` | FK -> `user_sessions.session_id` | no nulo |
| `token_hash` | varchar | no nulo |
| `issued_at` | datetime | no nulo |
| `expires_at` | datetime | no nulo |
| `revoked_at` | datetime | nulo permitido |

#### 22. `password_reset_tokens`

| Campo | Tipo | Restriccion |
|---|---|---|
| `reset_token_id` | PK | no nulo |
| `user_id` | FK -> `users.user_id` | no nulo |
| `token_hash` | varchar | no nulo |
| `expires_at` | datetime | no nulo |
| `used_at` | datetime | nulo permitido |
| `created_at` | datetime | no nulo |

#### 23. `audit_log`

| Campo | Tipo | Restriccion |
|---|---|---|
| `audit_id` | PK | no nulo |
| `user_id` | FK -> `users.user_id` | nulo permitido |
| `event_type` | varchar | no nulo |
| `entity_name` | varchar | no nulo |
| `entity_id` | varchar | no nulo |
| `event_detail` | text | nulo permitido |
| `created_at` | datetime | no nulo |

#### 24. `external_integrations`

| Campo | Tipo | Restriccion |
|---|---|---|
| `integration_id` | PK | no nulo |
| `user_id` | FK -> `users.user_id` | nulo permitido |
| `provider_name` | varchar | no nulo |
| `external_reference` | varchar | no nulo |
| `sync_status` | varchar | pendiente, sincronizado, error |
| `last_synced_at` | datetime | nulo permitido |

#### 25. `external_sync_events`

| Campo | Tipo | Restriccion |
|---|---|---|
| `sync_event_id` | PK | no nulo |
| `order_id` | FK -> `orders.order_id` | nulo permitido |
| `product_id` | FK -> `products.product_id` | nulo permitido |
| `provider_name` | varchar | no nulo |
| `operation_type` | varchar | create, update, retry |
| `sync_status` | varchar | no nulo |
| `message` | text | nulo permitido |
| `created_at` | datetime | no nulo |

### Integridad referencial

Reglas recomendadas:

- no permitir `order_items` sin un `orders` valido
- no permitir `payments` ni `shipments` sin `orders`
- no permitir `product_variants` sin `products`
- no permitir `inventory` sin `product_variants`
- no permitir `user_credentials`, `two_factor_methods` o `refresh_tokens` sin `users`
- restringir el borrado fisico de usuarios con historial comercial; usar borrado logico
- usar `ON DELETE CASCADE` solo en relaciones tecnicas controladas, por ejemplo:
  - `carts -> cart_items`
  - `user_sessions -> refresh_tokens`
- usar `ON DELETE RESTRICT` en relaciones de negocio criticas:
  - `orders -> order_items`
  - `products -> product_variants`
  - `users -> orders`

### Justificacion de 3FN por areas

- Los datos de rol viven en `roles` y no se repiten en `users`.
- Las credenciales se separan de `users`, evitando mezclar datos personales con secretos.
- `products` almacena informacion del producto base y `product_variants` la variacion comercial.
- `orders` almacena la cabecera y `order_items` el detalle transaccional.
- `coupons` define la promocion y `user_coupons` su asignacion particular al cliente.
- `order_status_history` evita guardar multiples estados concatenados en una sola fila.

## Flujos de registro/autenticacion

### Principios de seguridad

- contrasenas almacenadas con `Argon2id` o `bcrypt`, nunca en texto plano
- hash con `salt` unico por contrasena
- 2FA mediante `TOTP` como metodo principal
- `JWT` de acceso con expiracion corta
- `refresh token` persistido como hash para renovacion segura
- OAuth 2.0 para acceso con Google o Apple
- limitacion de intentos de login y bloqueo temporal
- bitacora de eventos de seguridad en `audit_log`

### Flujo de registro local

1. El usuario envia nombre, correo, telefono y contrasena.
2. El sistema valida formato, unicidad de correo/telefono y politica de contrasena.
3. La contrasena se transforma con `Argon2id` o `bcrypt`.
4. Se crea `users` y despues `user_credentials`.
5. Si el equipo exige 2FA desde alta, se registra un secreto TOTP en `two_factor_methods`.
6. Se genera sesion inicial y se emiten `access token` JWT y `refresh token`.
7. Se registra el evento en `audit_log`.

### Flujo de autenticacion local con 2FA

1. El usuario captura correo y contrasena.
2. El backend localiza `users` y `user_credentials`.
3. Se verifica el hash de contrasena.
4. Si la cuenta tiene 2FA activa, se solicita codigo TOTP.
5. El backend valida el codigo contra `two_factor_methods`.
6. Se crea `user_sessions`.
7. Se emite `JWT` de acceso y `refresh token`.
8. Se registra el evento de inicio de sesion.

### Flujo OAuth

1. El usuario selecciona Google o Apple.
2. El frontend redirige al proveedor OAuth.
3. El proveedor autentica al usuario y devuelve un `authorization code`.
4. El backend intercambia el codigo por tokens del proveedor.
5. Se consulta el perfil del usuario.
6. Si ya existe relacion en `oauth_accounts`, se reutiliza la cuenta.
7. Si no existe, se crea `users` y luego `oauth_accounts`.
8. El sistema crea sesion local y emite `JWT` propio.

### Diagrama de secuencia: registro e inicio de sesion seguro

```mermaid
sequenceDiagram
    autonumber
    actor Cliente
    participant Frontend as Frontend Web
    participant API as Backend/API
    participant DB as Base de Datos
    participant OTP as Servicio TOTP/OAuth

    Cliente->>Frontend: Registro con correo, telefono y contrasena
    Frontend->>API: POST /auth/register
    API->>DB: Validar email/telefono unicos
    DB-->>API: Disponible
    API->>API: Hash de contrasena (Argon2id/bcrypt)
    API->>DB: INSERT users
    API->>DB: INSERT user_credentials
    API->>DB: INSERT audit_log (registro exitoso)
    API-->>Frontend: Usuario creado + configurar 2FA

    Cliente->>Frontend: Activar 2FA
    Frontend->>API: POST /auth/2fa/setup
    API->>OTP: Generar secreto TOTP
    OTP-->>API: Secreto cifrado + QR
    API->>DB: INSERT two_factor_methods
    API-->>Frontend: QR / secreto temporal

    Cliente->>Frontend: Login con correo y contrasena
    Frontend->>API: POST /auth/login
    API->>DB: SELECT users + user_credentials
    DB-->>API: Datos de usuario
    API->>API: Verificar hash
    API->>DB: SELECT two_factor_methods
    DB-->>API: 2FA habilitado
    API-->>Frontend: Solicitar codigo TOTP

    Cliente->>Frontend: Ingresa codigo 2FA
    Frontend->>API: POST /auth/2fa/verify
    API->>OTP: Validar codigo TOTP
    OTP-->>API: Codigo valido
    API->>DB: INSERT user_sessions
    API->>DB: INSERT refresh_tokens (hash)
    API->>DB: INSERT audit_log (login exitoso)
    API-->>Frontend: JWT access token + refresh token
```

### Diagrama de secuencia: autenticacion OAuth

```mermaid
sequenceDiagram
    autonumber
    actor Cliente
    participant Frontend as Frontend Web
    participant OAuth as Google/Apple
    participant API as Backend/API
    participant DB as Base de Datos

    Cliente->>Frontend: Continuar con Google/Apple
    Frontend->>OAuth: Redireccion de autorizacion
    OAuth-->>Frontend: Authorization code
    Frontend->>API: POST /auth/oauth/callback
    API->>OAuth: Intercambiar code por token
    OAuth-->>API: Access token del proveedor
    API->>OAuth: Solicitar perfil del usuario
    OAuth-->>API: id externo + email verificado
    API->>DB: Buscar oauth_accounts(provider, provider_user_id)
    alt Cuenta ya vinculada
        DB-->>API: Usuario existente
    else Primera autenticacion
        API->>DB: INSERT users
        API->>DB: INSERT oauth_accounts
    end
    API->>DB: INSERT user_sessions
    API->>DB: INSERT refresh_tokens (hash)
    API-->>Frontend: JWT access token + refresh token
```

## Recomendaciones tecnicas para el equipo

- usar `Argon2id` como algoritmo principal para contrasenas
- cifrar secretos TOTP y credenciales sensibles con una clave del servidor
- firmar JWT con rotacion de claves y expiracion corta
- usar `refresh token rotation`
- guardar unicamente el hash de refresh tokens y reset tokens
- aplicar `rate limiting` por IP y por identificador de usuario
- auditar registro, login, bloqueo, recuperacion de contrasena y cambio de rol
- separar permisos por rol: cliente, administrador y operador
- mantener sincronizacion con Odoo mediante eventos de integracion, no mediante sobrecarga directa en tablas de negocio

## Conclusion

El modelo propuesto permite documentar la operacion de `World of T-Shirts` con un diseno consistente, escalable y seguro. La base en 3FN reduce redundancia, protege integridad referencial y soporta tanto la operacion ecommerce como la autenticacion moderna con hash, 2FA, JWT y OAuth.
