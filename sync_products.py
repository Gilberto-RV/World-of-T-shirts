import argparse
import json
import sys

from app import PRODUCT_SEEDS, odoo_enabled, products_collection, sync_odoo_products, sync_seed_products


def main():
    parser = argparse.ArgumentParser(
        description="Sincroniza MongoDB Atlas con los productos declarados en PRODUCT_SEEDS."
    )
    parser.add_argument(
        "--apply",
        action="store_true",
        help="Aplica la limpieza real y elimina SKUs que no existan en PRODUCT_SEEDS.",
    )
    parser.add_argument(
        "--json",
        action="store_true",
        help="Imprime la salida en formato JSON.",
    )
    parser.add_argument(
        "--source",
        choices=["seed", "odoo"],
        default="seed",
        help="Fuente de sincronizacion: seed local u Odoo.",
    )
    args = parser.parse_args()

    if args.source == "odoo":
        if not odoo_enabled():
            print("Odoo no esta configurado en .env.", file=sys.stderr)
            return 1
        result = sync_odoo_products(prune_missing=args.apply)
        if args.json:
            print(json.dumps({"source": "odoo", **result}, ensure_ascii=True, indent=2))
        else:
            print("Sincronizacion desde Odoo completada")
            print(f"Productos sincronizados: {result['synced_count']}")
            print(f"Filas omitidas: {result.get('skipped_count', 0)}")
            print(f"Productos eliminados: {result['removed_skus'] or 'ninguno'}")
            print(f"Total actual en DB: {result['current_count']}")
        return 0

    collection = products_collection()
    seed_skus = sorted(item["sku"] for item in PRODUCT_SEEDS)
    db_skus = sorted(collection.distinct("sku"))
    stale_skus = sorted(sku for sku in db_skus if sku not in seed_skus)
    missing_skus = sorted(sku for sku in seed_skus if sku not in db_skus)

    preview = {
        "seed_count": len(seed_skus),
        "db_count": collection.count_documents({}),
        "missing_skus": missing_skus,
        "stale_skus": stale_skus,
        "mode": "apply" if args.apply else "preview",
    }

    if not args.apply:
        if args.json:
            print(json.dumps(preview, ensure_ascii=True, indent=2))
        else:
            print("Modo preview")
            print(f"SKUs en seed: {preview['seed_count']}")
            print(f"Productos en DB: {preview['db_count']}")
            print(f"Faltantes en DB: {missing_skus or 'ninguno'}")
            print(f"Sobran en DB: {stale_skus or 'ninguno'}")
            print("Usa --apply para sincronizar y borrar SKUs sobrantes.")
        return 0

    result = sync_seed_products(prune_missing=True)
    output = {
        **preview,
        "removed_count": result["removed_count"],
        "removed_skus": result["removed_skus"],
        "current_count": result["current_count"],
    }

    if args.json:
        print(json.dumps(output, ensure_ascii=True, indent=2))
    else:
        print("Sincronizacion aplicada")
        print(f"SKUs sembrados: {result['seed_count']}")
        print(f"SKUs eliminados: {result['removed_skus'] or 'ninguno'}")
        print(f"Total actual en DB: {result['current_count']}")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
