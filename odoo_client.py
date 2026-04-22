import os
from datetime import UTC, datetime
from xmlrpc.client import ServerProxy

from env_loader import load_project_env


def env_bool(name, default=False):
    fallback = "true" if default else "false"
    return os.getenv(name, fallback).strip().lower() in {"1", "true", "yes", "on"}


class OdooIntegrationError(RuntimeError):
    """Error controlado para fallas de integracion con Odoo."""


class OdooClient:
    def __init__(
        self,
        url,
        db,
        username,
        password,
        *,
        push_orders=True,
        default_category="ERP",
        custom_product_sku="",
        sync_products_on_startup=False,
        confirm_sale_orders=True,
    ):
        self.url = str(url or "").strip().rstrip("/")
        self.db = str(db or "").strip()
        self.username = str(username or "").strip()
        self.password = str(password or "").strip()
        self.push_orders = bool(push_orders)
        self.default_category = str(default_category or "ERP").strip() or "ERP"
        self.custom_product_sku = str(custom_product_sku or "").strip()
        self.sync_products_on_startup = bool(sync_products_on_startup)
        self.confirm_sale_orders = bool(confirm_sale_orders)
        self.last_error = None

    @classmethod
    def from_env(cls):
        load_project_env()
        return cls(
            os.getenv("ODOO_URL", ""),
            os.getenv("ODOO_DB", ""),
            os.getenv("ODOO_USERNAME", ""),
            os.getenv("ODOO_PASSWORD", ""),
            push_orders=env_bool("ODOO_PUSH_ORDERS", True),
            default_category=os.getenv("ODOO_DEFAULT_CATEGORY", "ERP"),
            custom_product_sku=os.getenv("ODOO_CUSTOM_PRODUCT_SKU", ""),
            sync_products_on_startup=env_bool("ODOO_SYNC_PRODUCTS_ON_STARTUP", False),
            confirm_sale_orders=env_bool("ODOO_CONFIRM_SALE_ORDERS", True),
        )

    def enabled(self):
        return all([self.url, self.db, self.username, self.password])

    def _common_proxy(self):
        return ServerProxy(f"{self.url}/xmlrpc/2/common", allow_none=True)

    def _models_proxy(self):
        return ServerProxy(f"{self.url}/xmlrpc/2/object", allow_none=True)

    def authenticate(self):
        if not self.enabled():
            raise OdooIntegrationError("La integracion con Odoo no esta configurada.")

        uid = self._common_proxy().authenticate(self.db, self.username, self.password, {})
        if not uid:
            raise OdooIntegrationError("Odoo respondio, pero no acepto las credenciales.")
        self.last_error = None
        return uid

    def execute_kw(self, model, method, args=None, kwargs=None):
        uid = self.authenticate()
        try:
            return self._models_proxy().execute_kw(
                self.db,
                uid,
                self.password,
                model,
                method,
                args or [],
                kwargs or {},
            )
        except Exception as exc:
            self.last_error = str(exc)
            raise OdooIntegrationError(f"Error XML-RPC en {model}.{method}: {exc}") from exc

    def check_access_rights(self, model, operation):
        return bool(
            self.execute_kw(
                model,
                "check_access_rights",
                [operation],
                {"raise_exception": False},
            )
        )

    def status(self):
        if not self.enabled():
            return {
                "ok": False,
                "configured": False,
                "authenticated": False,
                "server_version": None,
                "last_error": "Faltan ODOO_URL, ODOO_DB, ODOO_USERNAME u ODOO_PASSWORD.",
                "message": "Odoo no esta configurado en .env.",
            }

        try:
            common = self._common_proxy()
            version = common.version() or {}
            uid = common.authenticate(self.db, self.username, self.password, {})
            server_version = version.get("server_version")
            if not uid:
                self.last_error = "Credenciales rechazadas por Odoo."
                return {
                    "ok": False,
                    "configured": True,
                    "authenticated": False,
                    "server_version": server_version,
                    "last_error": self.last_error,
                    "message": "Odoo respondio, pero no acepto las credenciales.",
                }

            self.last_error = None
            return {
                "ok": True,
                "configured": True,
                "authenticated": True,
                "server_version": server_version,
                "server_version_info": version.get("server_version_info"),
                "last_error": None,
                "message": f"Odoo conectado ({server_version or 'sin version'}).",
            }
        except Exception as exc:
            self.last_error = str(exc)
            return {
                "ok": False,
                "configured": True,
                "authenticated": False,
                "server_version": None,
                "last_error": self.last_error,
                "message": f"Sin conexion con Odoo: {exc}",
            }

    def fetch_products(self, limit=500):
        fields = [
            "id",
            "product_tmpl_id",
            "default_code",
            "name",
            "list_price",
            "qty_available",
            "categ_id",
            "description_sale",
            "description",
            "image_1920",
        ]
        return self.execute_kw(
            "product.product",
            "search_read",
            [[["sale_ok", "=", True], ["active", "=", True]]],
            {"fields": fields, "limit": limit, "order": "id desc"},
        )

    def map_product(self, row, existing=None):
        existing = existing or {}
        sku = str(row.get("default_code") or "").strip()
        if not sku:
            return None

        category_value = row.get("categ_id") or []
        category = (
            category_value[1]
            if isinstance(category_value, (list, tuple)) and len(category_value) > 1
            else self.default_category
        )
        template_value = row.get("product_tmpl_id") or []
        stock = max(0, int(float(row.get("qty_available") or 0)))
        description = row.get("description_sale") or row.get("description")

        return {
            "sku": sku,
            "name": str(row.get("name") or existing.get("name") or sku).strip(),
            "category": category,
            "strategy": existing.get("strategy") or ("push" if stock > 0 else "pull"),
            "abc_class": existing.get("abc_class", "B"),
            "price": round(float(row.get("list_price") or existing.get("price") or 0)),
            "stock": stock,
            "safety_stock": existing.get("safety_stock", 0),
            "lead_time_days": existing.get("lead_time_days", 2),
            "sizes": existing.get("sizes") or ["CH", "M", "G", "XG"],
            "description": str(description or existing.get("description") or "Producto sincronizado desde Odoo.").strip(),
            "tagline": existing.get("tagline") or "Sincronizado desde ERP",
            "image": normalize_product_image(row.get("image_1920"), existing.get("image") or ""),
            "sold_count": existing.get("sold_count", 0),
            "odoo_id": row.get("id"),
            "odoo_template_id": template_value[0] if template_value else None,
            "updated_at": datetime.now(UTC),
        }

    def sync_products(self, collection, *, prune_missing=False):
        if not self.enabled():
            raise OdooIntegrationError("Configura Odoo en .env antes de sincronizar productos.")

        rows = self.fetch_products()
        synced_skus = []
        skipped_rows = 0
        for row in rows:
            sku = str(row.get("default_code") or "").strip()
            existing = collection.find_one({"sku": sku}) or {}
            payload = self.map_product(row, existing=existing)
            if not payload:
                skipped_rows += 1
                continue
            synced_skus.append(payload["sku"])
            collection.update_one(
                {"sku": payload["sku"]},
                {"$set": payload, "$setOnInsert": {"created_at": datetime.now(UTC)}},
                upsert=True,
            )

        removed_count = 0
        removed_skus = []
        if prune_missing and synced_skus:
            stale_rows = list(
                collection.find(
                    {"odoo_id": {"$exists": True}, "sku": {"$nin": sorted(synced_skus)}},
                    {"_id": 0, "sku": 1},
                )
            )
            removed_skus = [row["sku"] for row in stale_rows if row.get("sku")]
            if removed_skus:
                result = collection.delete_many({"sku": {"$in": removed_skus}})
                removed_count = result.deleted_count

        return {
            "synced_count": len(synced_skus),
            "skipped_count": skipped_rows,
            "removed_count": removed_count,
            "removed_skus": removed_skus,
            "current_count": collection.count_documents({}),
        }

    def find_or_create_partner(self, customer):
        email = str(customer.get("email") or "").strip().lower()
        if email:
            partners = self.execute_kw(
                "res.partner",
                "search_read",
                [[["email", "=", email]]],
                {"fields": ["id", "name", "email"], "limit": 1},
            )
            if partners:
                return partners[0]["id"]

        name = str(customer.get("name") or "").strip()
        if not name:
            raise OdooIntegrationError("No se puede crear partner en Odoo sin nombre de cliente.")

        return self.execute_kw(
            "res.partner",
            "create",
            [
                {
                    "name": name,
                    "email": email or False,
                    "phone": customer.get("phone") or False,
                    "street": customer.get("address") or False,
                    "city": customer.get("city") or False,
                    "zip": customer.get("zip_code") or False,
                    "comment": f"Alta automatica desde storefront Flask el {datetime.now(UTC).strftime('%Y-%m-%d %H:%M:%S UTC')}",
                }
            ],
        )

    def find_product_id_by_sku(self, sku):
        sku = str(sku or "").strip()
        if not sku:
            return None
        rows = self.execute_kw(
            "product.product",
            "search_read",
            [[["default_code", "=", sku]]],
            {"fields": ["id", "name", "default_code", "product_tmpl_id", "list_price", "categ_id", "description_sale"], "limit": 1},
        )
        if rows:
            return rows[0]["id"]
        return None

    def build_sale_order_payload(self, order_doc, *, partner_id=0):
        note_parts = [
            f"Pedido storefront: {order_doc['order_number']}",
            f"Cliente: {order_doc['customer']['name']} | {order_doc['customer']['email']}",
            f"Direccion: {order_doc['customer']['address']}, {order_doc['customer']['city']}, {order_doc['customer']['state']}, CP {order_doc['customer']['zip_code']}",
        ]
        if order_doc.get("notes"):
            note_parts.append(f"Notas checkout: {order_doc['notes']}")

        line_commands = []
        unmatched_items = []
        for item in order_doc["items"]:
            product_id = self.find_product_id_by_sku(item.get("sku"))
            if not product_id and self.custom_product_sku and item.get("sku") == "CUSTOM-DTF":
                product_id = self.find_product_id_by_sku(self.custom_product_sku)

            if product_id:
                line_name = item["name"]
                detail_parts = [
                    f"Talla: {item.get('size', 'M')}",
                    f"Color: {item.get('color')}" if item.get("color") else "",
                    f"Tela: {item.get('fabric')}" if item.get("fabric") else "",
                    f"Zona: {item.get('placement')}" if item.get("placement") else "",
                    (
                        f"Impresion: escala {item.get('print_scale')}%, "
                        f"x {item.get('print_offset_x')}px, y {item.get('print_offset_y')}px"
                    )
                    if item.get("print_scale")
                    else "",
                    item.get("notes", ""),
                ]
                details = "\n".join(part for part in detail_parts if part)
                if details:
                    line_name = f"{line_name}\n{details}"
                line_commands.append(
                    (
                        0,
                        0,
                        {
                            "product_id": product_id,
                            "name": line_name,
                            "product_uom_qty": item["quantity"],
                            "price_unit": item["unit_price"],
                        },
                    )
                )
            else:
                unmatched_items.append(item)

        if unmatched_items:
            note_parts.append("Items sin match automatico en Odoo:")
            for item in unmatched_items:
                note_parts.append(
                    f"- {item['sku']}: {item['name']} x{item['quantity']} talla {item.get('size', 'M')} subtotal {item['subtotal']}"
                )

        payload = {
            "partner_id": partner_id,
            "origin": order_doc["order_number"],
            "client_order_ref": order_doc["order_number"],
            "note": "\n".join(note_parts),
        }
        if line_commands:
            payload["order_line"] = line_commands

        return payload, line_commands, unmatched_items

    def find_sale_order_by_origin(self, order_number):
        order_number = str(order_number or "").strip()
        if not order_number:
            return None
        rows = self.execute_kw(
            "sale.order",
            "search_read",
            [["|", ["client_order_ref", "=", order_number], ["origin", "=", order_number]]],
            {"fields": ["id", "name", "origin", "client_order_ref"], "limit": 1},
        )
        if rows:
            return rows[0]
        return None

    def find_sale_order_id_by_origin(self, order_number):
        row = self.find_sale_order_by_origin(order_number)
        return row["id"] if row else None

    def create_sale_order(self, order_doc, *, dry_run=False):
        if not self.enabled():
            return {"ok": False, "skipped": True, "message": "Push de pedidos a Odoo desactivado o sin configurar."}
        if not self.push_orders and not dry_run:
            return {"ok": False, "skipped": True, "message": "Push de pedidos a Odoo desactivado o sin configurar."}

        if not dry_run:
            existing_sale_order = self.find_sale_order_by_origin(order_doc.get("order_number"))
            if existing_sale_order:
                return {
                    "ok": True,
                    "skipped": True,
                    "sale_order_id": existing_sale_order["id"],
                    "sale_order_name": existing_sale_order.get("name"),
                    "message": "La orden ya existia en Odoo; se enlazo sin duplicarla.",
                }

        partner_id = 0 if dry_run else self.find_or_create_partner(order_doc["customer"])
        payload, line_commands, unmatched_items = self.build_sale_order_payload(order_doc, partner_id=partner_id)
        if dry_run:
            return {
                "ok": True,
                "skipped": False,
                "dry_run": True,
                "payload": payload,
                "matched_lines": len(line_commands),
                "unmatched_lines": len(unmatched_items),
            }

        sale_order_id = self.execute_kw("sale.order", "create", [payload])
        confirmed = False
        if self.confirm_sale_orders:
            self.execute_kw("sale.order", "action_confirm", [[sale_order_id]])
            confirmed = True

        sale_order_name = None
        sale_order_state = None
        rows = self.execute_kw("sale.order", "read", [[sale_order_id]], {"fields": ["name", "state"]})
        if rows:
            sale_order_name = rows[0].get("name")
            sale_order_state = rows[0].get("state")
        return {
            "ok": True,
            "skipped": False,
            "sale_order_id": sale_order_id,
            "sale_order_name": sale_order_name,
            "sale_order_state": sale_order_state,
            "confirmed": confirmed,
            "matched_lines": len(line_commands),
            "unmatched_lines": len(unmatched_items),
        }

    def ensure_product_category(self, name):
        name = str(name or self.default_category).strip() or self.default_category
        existing_id = self.find_product_category_id(name)
        if existing_id:
            return existing_id
        return self.execute_kw("product.category", "create", [{"name": name}])

    def find_product_category_id(self, name):
        name = str(name or self.default_category).strip() or self.default_category
        rows = self.execute_kw(
            "product.category",
            "search_read",
            [[["name", "=", name]]],
            {"fields": ["id", "name"], "limit": 1},
        )
        if rows:
            return rows[0]["id"]
        return None

    def product_template_values(self, seed, *, category_id=None):
        values = {
            "name": str(seed.get("name") or seed.get("sku") or "Producto sin nombre").strip(),
            "default_code": str(seed.get("sku") or "").strip(),
            "list_price": float(seed.get("price") or 0),
            "sale_ok": True,
            "type": "consu",
            "is_storable": True,
            "tracking": "none",
            "description_sale": str(seed.get("description") or "").strip() or False,
        }
        if category_id:
            values["categ_id"] = category_id
        return values

    def seed_products(self, product_seeds, *, apply=False):
        summary = {
            "mode": "apply" if apply else "preview",
            "created": [],
            "updated": [],
            "skipped": [],
            "notes": ["El stock de PRODUCT_SEEDS permanece como fuente principal en MongoDB."],
        }
        valid_seeds = []
        for seed in product_seeds:
            sku = str(seed.get("sku") or "").strip()
            if not sku:
                summary["skipped"].append({"sku": None, "reason": "Semilla sin SKU."})
                continue
            valid_seeds.append((sku, seed))

        existing_rows = []
        if valid_seeds:
            existing_rows = self.execute_kw(
                "product.product",
                "search_read",
                [[["default_code", "in", [sku for sku, _seed in valid_seeds]]]],
                {
                    "fields": [
                        "id",
                        "name",
                        "default_code",
                        "product_tmpl_id",
                        "list_price",
                        "categ_id",
                        "description_sale",
                        "type",
                        "is_storable",
                        "tracking",
                    ],
                    "limit": max(len(valid_seeds) * 2, 1),
                },
            )
        existing_by_sku = {str(row.get("default_code") or "").strip(): row for row in existing_rows}
        category_cache = {}
        skipped_categories = set()
        pending_creates = []
        pending_create_skus = []
        permissions = {}
        if apply:
            permissions = {
                "product_template_create": self.check_access_rights("product.template", "create"),
                "product_template_write": self.check_access_rights("product.template", "write"),
                "product_category_create": self.check_access_rights("product.category", "create"),
            }
            summary["permissions"] = permissions

        for sku, seed in valid_seeds:
            category_name = str(seed.get("category") or self.default_category).strip() or self.default_category
            category_id = None
            if apply:
                if category_name not in category_cache:
                    category_cache[category_name] = self.find_product_category_id(category_name)
                    if not category_cache[category_name] and permissions.get("product_category_create"):
                        try:
                            category_cache[category_name] = self.ensure_product_category(category_name)
                        except OdooIntegrationError as exc:
                            category_cache[category_name] = None
                            if category_name not in skipped_categories:
                                skipped_categories.add(category_name)
                                summary["notes"].append(
                                    f"No se pudo crear/asignar la categoria '{category_name}': {exc}"
                                )
                    elif not category_cache[category_name] and category_name not in skipped_categories:
                        skipped_categories.add(category_name)
                        summary["notes"].append(
                            f"No se asigno la categoria '{category_name}' porque no existe y el usuario no puede crear categorias."
                        )
                category_id = category_cache[category_name]
            values = self.product_template_values(seed, category_id=category_id)

            if sku not in existing_by_sku:
                if apply:
                    if not permissions.get("product_template_create"):
                        summary["skipped"].append(
                            {"sku": sku, "reason": "El usuario de Odoo no tiene permiso Products/Create."}
                        )
                        continue
                    pending_creates.append(values)
                    pending_create_skus.append(sku)
                else:
                    summary["created"].append({"sku": sku, "preview": True})
                continue

            row = existing_by_sku[sku]
            changes = {}
            if str(row.get("name") or "").strip() != values["name"]:
                changes["name"] = values["name"]
            if float(row.get("list_price") or 0) != values["list_price"]:
                changes["list_price"] = values["list_price"]
            current_description = str(row.get("description_sale") or "").strip()
            planned_description = str(values.get("description_sale") or "").strip()
            if current_description != planned_description:
                changes["description_sale"] = values["description_sale"]
            if row.get("type") != values["type"]:
                changes["type"] = values["type"]
            if bool(row.get("is_storable")) != values["is_storable"]:
                changes["is_storable"] = values["is_storable"]
            if row.get("tracking") != values["tracking"]:
                changes["tracking"] = values["tracking"]
            current_category = row.get("categ_id") or []
            if apply:
                if category_id and (not current_category or current_category[0] != category_id):
                    changes["categ_id"] = category_id
            else:
                current_category_name = current_category[1] if len(current_category) > 1 else ""
                if current_category_name != category_name:
                    changes["categ_id"] = category_name

            if not changes:
                summary["skipped"].append({"sku": sku, "reason": "Sin cambios."})
                continue

            template_value = row.get("product_tmpl_id") or []
            template_id = template_value[0] if template_value else None
            if not template_id:
                summary["skipped"].append({"sku": sku, "reason": "Producto sin product_tmpl_id."})
                continue

            if apply:
                if not permissions.get("product_template_write"):
                    summary["skipped"].append(
                        {"sku": sku, "reason": "El usuario de Odoo no tiene permiso para actualizar productos."}
                    )
                    continue
                try:
                    self.execute_kw("product.template", "write", [[template_id], changes])
                except OdooIntegrationError as exc:
                    summary["skipped"].append({"sku": sku, "reason": str(exc)})
                else:
                    summary["updated"].append({"sku": sku, "template_id": template_id, "fields": sorted(changes)})
            else:
                summary["updated"].append({"sku": sku, "preview": True, "fields": sorted(changes)})

        if pending_creates:
            try:
                template_ids = self.execute_kw("product.template", "create", [pending_creates])
            except OdooIntegrationError as exc:
                for sku in pending_create_skus:
                    summary["skipped"].append({"sku": sku, "reason": str(exc)})
            else:
                if not isinstance(template_ids, list):
                    template_ids = [template_ids]
                for sku, template_id in zip(pending_create_skus, template_ids):
                    summary["created"].append({"sku": sku, "template_id": template_id})

        return summary


def normalize_product_image(image_value, fallback=""):
    image_value = str(image_value or "").strip()
    if not image_value:
        return fallback
    if image_value.startswith(("http://", "https://", "data:image/")):
        return image_value
    return f"data:image/png;base64,{image_value}"
