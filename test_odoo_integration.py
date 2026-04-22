import argparse
import json
import sys

from odoo_client import OdooClient


DEMO_CUSTOMER = {
    "name": "Cliente Integracion Demo",
    "email": "integracion.demo@example.com",
    "phone": "5555555555",
    "address": "Calle Demo 123",
    "city": "Ciudad de Mexico",
    "state": "CDMX",
    "zip_code": "01000",
}


def build_demo_order(product_row=None):
    sku = str((product_row or {}).get("default_code") or "WTS-L1").strip()
    name = str((product_row or {}).get("name") or "Producto demo").strip()
    price = float((product_row or {}).get("list_price") or 199)
    return {
        "order_number": "DRY-RUN-ODOO-001",
        "customer": DEMO_CUSTOMER,
        "items": [
            {
                "sku": sku,
                "name": name,
                "size": "M",
                "quantity": 1,
                "unit_price": price,
                "subtotal": price,
            }
        ],
        "notes": "Prueba dry-run de integracion Odoo.",
    }


def main():
    parser = argparse.ArgumentParser(description="Pruebas simples de integracion Odoo XML-RPC.")
    parser.add_argument(
        "--apply-partner",
        action="store_true",
        help="Crea o reutiliza un res.partner demo. Sin este flag no hace escrituras.",
    )
    parser.add_argument("--json", action="store_true", help="Imprime resultado en JSON.")
    args = parser.parse_args()

    client = OdooClient.from_env()
    report = {
        "configured": client.enabled(),
        "status": None,
        "authenticated": False,
        "products_read": 0,
        "permissions": {},
        "partner": {"mode": "preview", "ok": False},
        "sale_order_dry_run": {"ok": False},
    }

    if not client.enabled():
        report["status"] = {"ok": False, "message": "Odoo no esta configurado en .env."}
        print(json.dumps(report, ensure_ascii=True, indent=2) if args.json else report["status"]["message"])
        return 1

    try:
        status = client.status()
        report["status"] = status
        if not status.get("ok"):
            raise RuntimeError(status.get("message", "No fue posible conectar con Odoo."))

        uid = client.authenticate()
        report["authenticated"] = bool(uid)
        report["permissions"] = {
            "product_template_create": client.check_access_rights("product.template", "create"),
            "product_template_write": client.check_access_rights("product.template", "write"),
            "product_category_create": client.check_access_rights("product.category", "create"),
            "res_partner_create": client.check_access_rights("res.partner", "create"),
            "sale_order_create": client.check_access_rights("sale.order", "create"),
        }

        products = client.fetch_products(limit=5)
        report["products_read"] = len(products)

        if args.apply_partner:
            partner_id = client.find_or_create_partner(DEMO_CUSTOMER)
            report["partner"] = {"mode": "apply", "ok": True, "partner_id": partner_id}
        else:
            report["partner"] = {"mode": "preview", "ok": True, "customer": DEMO_CUSTOMER}

        demo_order = build_demo_order(products[0] if products else None)
        report["sale_order_dry_run"] = client.create_sale_order(demo_order, dry_run=True)
    except Exception as exc:
        report["error"] = str(exc)
        if args.json:
            print(json.dumps(report, ensure_ascii=True, indent=2, default=str))
        else:
            print(f"Prueba Odoo fallida: {exc}", file=sys.stderr)
        return 1

    if args.json:
        print(json.dumps(report, ensure_ascii=True, indent=2, default=str))
    else:
        print(f"Configurado: {'si' if report['configured'] else 'no'}")
        print(f"Autenticacion: {'ok' if report['authenticated'] else 'fallo'}")
        print(f"Version Odoo: {report['status'].get('server_version') or 'sin version'}")
        print(f"Productos leidos: {report['products_read']}")
        print(f"Permiso crear productos: {'si' if report['permissions']['product_template_create'] else 'no'}")
        print(f"Permiso crear ordenes: {'si' if report['permissions']['sale_order_create'] else 'no'}")
        print(f"Partner: {report['partner']['mode']} ok")
        print(
            "sale.order dry-run: "
            f"{report['sale_order_dry_run']['matched_lines']} lineas con match, "
            f"{report['sale_order_dry_run']['unmatched_lines']} sin match"
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
