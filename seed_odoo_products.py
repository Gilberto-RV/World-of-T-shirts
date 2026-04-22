import argparse
import json
import os
import sys

os.environ.setdefault("SKIP_APP_BOOTSTRAP", "true")

from app import PRODUCT_SEEDS, odoo_client, odoo_enabled


def print_summary(summary):
    print(f"Modo: {summary['mode']}")
    print(f"Creados: {len(summary['created'])}")
    print(f"Actualizados: {len(summary['updated'])}")
    print(f"Omitidos: {len(summary['skipped'])}")
    if summary["created"]:
        print("SKUs a crear/creados:", ", ".join(item["sku"] for item in summary["created"]))
    if summary["updated"]:
        print("SKUs a actualizar/actualizados:", ", ".join(item["sku"] for item in summary["updated"]))
    if summary["skipped"]:
        skipped = [f"{item.get('sku') or 'sin SKU'} ({item['reason']})" for item in summary["skipped"]]
        print("SKUs omitidos:", ", ".join(skipped))
    for note in summary.get("notes", []):
        print(f"Nota: {note}")


def main():
    parser = argparse.ArgumentParser(
        description="Crea o actualiza productos en Odoo desde PRODUCT_SEEDS usando SKU como default_code."
    )
    parser.add_argument(
        "--apply",
        action="store_true",
        help="Aplica los cambios en Odoo. Sin este flag solo muestra preview.",
    )
    parser.add_argument("--json", action="store_true", help="Imprime la salida en formato JSON.")
    args = parser.parse_args()

    if not odoo_enabled():
        print("Odoo no esta configurado en .env.", file=sys.stderr)
        return 1

    try:
        status = odoo_client.status()
        if not status.get("ok"):
            print(status.get("message", "No fue posible conectar con Odoo."), file=sys.stderr)
            return 1

        summary = odoo_client.seed_products(PRODUCT_SEEDS, apply=args.apply)
    except Exception as exc:
        print(f"No se pudo sembrar productos en Odoo: {exc}", file=sys.stderr)
        return 1

    if args.json:
        print(json.dumps(summary, ensure_ascii=True, indent=2, default=str))
    else:
        print_summary(summary)
        if not args.apply:
            print("Usa --apply para crear o actualizar productos en Odoo.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
