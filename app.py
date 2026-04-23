import os
import random
import hashlib
import hmac
import re
import secrets
import threading
from collections import Counter
from functools import wraps
from datetime import UTC, datetime, timedelta

from bson import ObjectId
from flask import (
    Flask,
    abort,
    jsonify,
    redirect,
    render_template,
    request,
    send_from_directory,
    session,
    url_for,
)
from pymongo import MongoClient
from pymongo.errors import PyMongoError
from werkzeug.security import check_password_hash, generate_password_hash

from env_loader import load_project_env
from odoo_client import OdooClient


load_project_env()

app = Flask(__name__)
app.secret_key = os.getenv("SECRET_KEY", "world-of-tshirts-secret-key")
app.config.update(
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE=os.getenv("SESSION_COOKIE_SAMESITE", "Lax"),
    SESSION_COOKIE_SECURE=os.getenv("SESSION_COOKIE_SECURE", "false").strip().lower() in {"1", "true", "yes", "on"},
    PERMANENT_SESSION_LIFETIME=timedelta(hours=int(os.getenv("SESSION_LIFETIME_HOURS", "8"))),
)

MONGO_URI = os.getenv("MONGO_URI", "").strip()
MONGO_DB_NAME = os.getenv("MONGO_DB_NAME", "world_of_tshirts")
PORT = int(os.getenv("PORT", "5000"))
APP_DEBUG = os.getenv("APP_DEBUG", "false").strip().lower() in {"1", "true", "yes", "on"}
PASSWORD_HASH_METHOD = os.getenv("PASSWORD_HASH_METHOD", "pbkdf2:sha256:260000")
AUTH_RATE_LIMIT_WINDOW_SECONDS = int(os.getenv("AUTH_RATE_LIMIT_WINDOW_SECONDS", "300"))
LOGIN_RATE_LIMIT_MAX = int(os.getenv("LOGIN_RATE_LIMIT_MAX", "12"))
RESET_RATE_LIMIT_MAX = int(os.getenv("RESET_RATE_LIMIT_MAX", "5"))
PASSWORD_RESET_TOKEN_MINUTES = int(os.getenv("PASSWORD_RESET_TOKEN_MINUTES", "30"))
LOCAL_PASSWORD_RESET_SHOW_LINK = os.getenv("LOCAL_PASSWORD_RESET_SHOW_LINK", "true").strip().lower() in {
    "1",
    "true",
    "yes",
    "on",
}
odoo_client = OdooClient.from_env()
rate_limit_buckets = {}
LOCAL_RESET_OUTBOX_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".tmp", "password-reset-links.log")
LOCAL_ABANDONED_CART_OUTBOX_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".tmp", "abandoned-cart-emails.log")
ABANDONED_CART_MINUTES = int(os.getenv("ABANDONED_CART_MINUTES", "45"))
ABANDONED_CART_COUPON_PERCENT = int(os.getenv("ABANDONED_CART_COUPON_PERCENT", "10"))
ANNIVERSARY_GIFT_PERCENT = int(os.getenv("ANNIVERSARY_GIFT_PERCENT", "15"))


def init_mongo_client():
    if not MONGO_URI:
        return None
    try:
        return MongoClient(MONGO_URI, serverSelectionTimeoutMS=6000, connect=False)
    except Exception as exc:
        print(f"No se pudo inicializar MongoDB: {exc}")
        return None


mongo_client = init_mongo_client()

PRODUCT_SEEDS = [
    {"sku": "WTS-L1", "name": "Lisa Blanca Core", "category": "Playeras lisas", "strategy": "push", "abc_class": "A", "price": 219, "stock": 45, "safety_stock": 12, "lead_time_days": 1, "sizes": ["CH", "M", "G", "XG"], "description": "Playera lisa blanca, para toda ocasión.", "tagline": "Basico esencial", "image": "https://kmoda.mx/cdn/shop/products/w_35464_2_578c9240-35b4-4aed-8efd-a22b195fe3b4.jpg?v=1663891316&width=2048", "sold_count": 64},
    {"sku": "WTS-L2", "name": "Lisa Negra Studio", "category": "Playeras lisas", "strategy": "push", "abc_class": "A", "price": 229, "stock": 42, "safety_stock": 12, "lead_time_days": 1, "sizes": ["CH", "M", "G", "XG"], "description": "Base negra de alta calidad.", "tagline": "Top ventas", "image": "https://kmoda.mx/cdn/shop/products/D_859141-MLM54936755667_042023-B.jpg?v=1681518468&width=2048", "sold_count": 59},
    {"sku": "WTS-L3", "name": "Lisa Arena Soft", "category": "Playeras lisas", "strategy": "push", "abc_class": "B", "price": 239, "stock": 24, "safety_stock": 7, "lead_time_days": 2, "sizes": ["CH", "M", "G"], "description": "Ideal para combinar con todo.", "tagline": "Linea casual", "image": "https://bordadoslasercom.s3.amazonaws.com/store/a91c3f370a035130b51611fedc89fb8b.jpg", "sold_count": 28},
    {"sku": "WTS-L4", "name": "Lisa Verde Matcha", "category": "Playeras lisas", "strategy": "push", "abc_class": "B", "price": 249, "stock": 16, "safety_stock": 5, "lead_time_days": 2, "sizes": ["M", "G", "XG"], "description": "Color de temporada para tu mejor conjunto.", "tagline": "Color tendencia", "image": "https://m.media-amazon.com/images/I/41Z6J2q3PrL._AC_SY1000_.jpg", "sold_count": 17},
    {"sku": "WTS-A1", "name": "Monitas chinas", "category": "Anime", "strategy": "push", "abc_class": "A", "price": 379, "stock": 20, "safety_stock": 6, "lead_time_days": 1, "sizes": ["CH", "M", "G", "XG"], "description": "Para espantar a las chicas que se te acerquen.", "tagline": "Favorita otaku", "image": "https://synthgraphy.com/cdn/shop/files/1583811-2281805_aa8a611c-bc4a-44e1-831d-0af622986d30.png?v=1723833186", "sold_count": 51},
    {"sku": "WTS-A2", "name": "Shonen", "category": "Anime", "strategy": "push", "abc_class": "A", "price": 389, "stock": 18, "safety_stock": 6, "lead_time_days": 1, "sizes": ["CH", "M", "G", "XG"], "description": "Simple y con referencia, que no se note lo otaku.", "tagline": "Drop anime", "image": "https://www.quiubolee.com/cdn/shop/products/5a_480x480_crop_center.jpg?v=1653403830", "sold_count": 44},
    {"sku": "WTS-A3", "name": "Pikachu Halloween", "category": "Anime", "strategy": "push", "abc_class": "B", "price": 399, "stock": 13, "safety_stock": 4, "lead_time_days": 2, "sizes": ["M", "G", "XG"], "description": "Ya se la saben, manos arriba.", "tagline": "Rotacion media", "image": "https://kurielolbe.com.mx/cdn/shop/files/Pikaloween.png?v=1708547786&width=990", "sold_count": 21},
    {"sku": "WTS-A4", "name": "Base Anime Blanca", "category": "Anime", "strategy": "pull", "abc_class": "C", "price": 400, "stock": 0, "safety_stock": 0, "lead_time_days": 5, "sizes": ["CH", "M", "G", "XG"], "description": "Playera extendida para personalizacion con grafica anime centrada.", "tagline": "Base para imprimir", "image": "https://acdn-us.mitiendanube.com/stores/004/184/138/products/photoroom_002_20250310_121611-c84a6ae9810996664317416317678184-1024-1024.webp", "sold_count": 9},
    {"sku": "WTS-G1", "name": "Cat Mood Black", "category": "Gatos", "strategy": "push", "abc_class": "A", "price": 349, "stock": 21, "safety_stock": 6, "lead_time_days": 1, "sizes": ["CH", "M", "G", "XG"], "description": "Playera lisa blanca, para toda ocasión.", "tagline": "Best seller gatos", "image": "https://images.puma.com/image/upload/f_auto,q_auto,b_rgb:fafafa,w_750,h_750/global/632206/01/fnd/PNA/fmt/png/Moody-Cat-Little-Kids'-Tee", "sold_count": 47},
    {"sku": "WTS-G2", "name": "Cat Planet Tee", "category": "Gatos", "strategy": "push", "abc_class": "B", "price": 359, "stock": 14, "safety_stock": 4, "lead_time_days": 2, "sizes": ["M", "G", "XG"], "description": "Playera lisa negra, para toda ocasión.", "tagline": "Comunidad cat lover", "image": "https://images.podos.io/49642c916410e7b240b57ab29e259f90e80ca4f9f7c2336c.png.webp?w=1080&v=2", "sold_count": 26},
    {"sku": "WTS-G3", "name": "Cat Nap Club", "category": "Gatos", "strategy": "push", "abc_class": "B", "price": 339, "stock": 12, "safety_stock": 4, "lead_time_days": 2, "sizes": ["CH", "M", "G"], "description": "Playera lisa blanca, para toda ocasión.", "tagline": "Casual print", "image": "https://m.media-amazon.com/images/I/A1dbsmzbGeL._CLa%7C2140%2C2000%7C81wCyB2qGZL.png%7C0%2C0%2C2140%2C2000%2B0.0%2C0.0%2C2140.0%2C2000.0_AC_SX466_.png", "sold_count": 23},
    {"sku": "WTS-G4", "name": "Base Mascota Blanca", "category": "Gatos", "strategy": "pull", "abc_class": "C", "price": 400, "stock": 0, "safety_stock": 0, "lead_time_days": 5, "sizes": ["CH", "M", "G", "XG"], "description": "Playera extendida para retratos de mascota, ilustraciones y nombres.", "tagline": "Base para imprimir", "image": "https://perroness.com.mx/cdn/shop/files/pet_design_a9a885a6-0bf3-45fd-b10c-81a7f6ae7199.png?v=1767982389&width=800", "sold_count": 7},
    {"sku": "WTS-U1", "name": "Street Pulse Oversize", "category": "Urbana", "strategy": "push", "abc_class": "A", "price": 399, "stock": 19, "safety_stock": 6, "lead_time_days": 1, "sizes": ["M", "G", "XG"], "description": "Oversize urbano con salida fuerte en venta directa.", "tagline": "Street hit", "image": "https://pinasoulk.com/cdn/shop/files/Black-Tshirt-front-min_71f8dd84-9892-47a4-adad-7e9f8c136977.jpg?v=1736487565&width=990", "sold_count": 46},
    {"sku": "WTS-U2", "name": "Concrete Wave", "category": "Urbana", "strategy": "push", "abc_class": "B", "price": 379, "stock": 15, "safety_stock": 5, "lead_time_days": 2, "sizes": ["M", "G", "XG"], "description": "Grafica urbana para demanda intermedia.", "tagline": "Rotacion constante", "image": "https://concrete.com.mx/cdn/shop/files/CONCURSO-09_1024x1024@2x.png?v=1744412332", "sold_count": 24},
    {"sku": "WTS-U3", "name": "Base Urbana Blanca", "category": "Urbana", "strategy": "pull", "abc_class": "C", "price": 400, "stock": 0, "safety_stock": 0, "lead_time_days": 5, "sizes": ["CH", "M", "G", "XG"], "description": "Playera extendida para arte street, logos grandes y composiciones urbanas.", "tagline": "Base para imprimir", "image": "https://resources.sears.com.mx/medios-plazavip/t1/1725560660PLAFREBLApk2bljpg?scale=500&qlty=75", "sold_count": 8},
    {"sku": "WTS-M1", "name": "Minimal Sand Tee", "category": "Minimal", "strategy": "push", "abc_class": "B", "price": 329, "stock": 18, "safety_stock": 5, "lead_time_days": 2, "sizes": ["CH", "M", "G"], "description": "Minimalismo limpio para demanda estable.", "tagline": "Clean fit", "image": "https://cdn-images.farfetch-contents.com/20/18/73/13/20187313_50067618_1000.jpg", "sold_count": 24},
    {"sku": "WTS-M2", "name": "MONCLER", "category": "Minimal", "strategy": "push", "abc_class": "B", "price": 319, "stock": 17, "safety_stock": 5, "lead_time_days": 2, "sizes": ["CH", "M", "G", "XG"], "description": "Linea grafica sobria para publico minimal.", "tagline": "Visual limpio", "image": "https://cdn-images.farfetch-contents.com/23/59/13/14/23591314_54004131_1000.jpg", "sold_count": 18},
    {"sku": "WTS-M3", "name": "Base Minimal Blanca", "category": "Minimal", "strategy": "pull", "abc_class": "C", "price": 400, "stock": 0, "safety_stock": 0, "lead_time_days": 4, "sizes": ["M", "G", "XG"], "description": "Playera extendida para diseños limpios, line art y detalles discretos.", "tagline": "Base para imprimir", "image": "https://kmoda.mx/cdn/shop/products/w_35464_2_578c9240-35b4-4aed-8efd-a22b195fe3b4.jpg?v=1663891316&width=2048", "sold_count": 6},
    {"sku": "WTS-F1", "name": "Cafe y Codigo", "category": "Frases", "strategy": "push", "abc_class": "B", "price": 309, "stock": 20, "safety_stock": 5, "lead_time_days": 2, "sizes": ["CH", "M", "G", "XG"], "description": "Frase popular para venta rapida.", "tagline": "Humor diario", "image": "https://srv.latostadora.com/image/cafe-y-codigo--id:63b782a2-2ed6-459c-8ba4-79072aefb01c;s:H_A27;b:f2f2f2;w:520;f:f;i:1356231356232017092627.jpg", "sold_count": 22},
    {"sku": "WTS-F2", "name": "No hay valentia sin logistica", "category": "Frases", "strategy": "push", "abc_class": "B", "price": 319, "stock": 15, "safety_stock": 4, "lead_time_days": 2, "sizes": ["M", "G", "XG"], "description": "Frase divertida alineada al concepto del proyecto.", "tagline": "Tema viral", "image": "https://srv.latostadora.com/image/no-hay-valentia-sin-logistica--id:dcde09c6-e5a0-4b14-9991-bb5cc2e5b73e;s:H_A1;b:f2f2f2;tpl:H_A1F;f:f.jpg", "sold_count": 16},
    {"sku": "WTS-F3", "name": "Base Frase Blanca", "category": "Frases", "strategy": "pull", "abc_class": "C", "price": 400, "stock": 0, "safety_stock": 0, "lead_time_days": 4, "sizes": ["CH", "M", "G"], "description": "Playera extendida para frases, nombres, slogans y tipografias grandes.", "tagline": "Base para imprimir", "image": "https://media.canva.com/v2/mockup-template-rasterize-by-design-template/color0:f3f5f8/cropsize:B/designtemplateid:EAGM8RMb_q0/mockuptemplateid:FqXFzEXX7/size:L/usetransparentbgpreview:true?csig=AAAAAAAAAAAAAAAAAAAAACf1TSWRlUYOcO9-yDmSbcF5VCgcMh59IV4POmg4Z6pN&exp=1776418466&osig=AAAAAAAAAAAAAAAAAAAAAIgvgl0j9Cd7Jv2qtonpJe1qSCx5HYn0EWBm-IE40PHd&seoslug=playera-cafetería-taza-café-ilustrado-dibujo-pintado-a-mano-divertido-moderno&signer=marketplace-rpc", "sold_count": 5},
    {"sku": "WTS-V1", "name": "Vintage Club 89", "category": "Vintage", "strategy": "push", "abc_class": "B", "price": 359, "stock": 13, "safety_stock": 4, "lead_time_days": 2, "sizes": ["CH", "M", "G", "XG"], "description": "Look retro para catalogo general.", "tagline": "Retro drop", "image": "https://srv.latostadora.com/image/vintage-1989--id:05f77517-eca2-4660-ba50-8bfbf64b47a6;s:H_A1;b:f2f2f2;tpl:H_A1F;f:f.jpg", "sold_count": 19},
    {"sku": "WTS-V2", "name": "Base Vintage Blanca", "category": "Vintage", "strategy": "pull", "abc_class": "C", "price": 400, "stock": 0, "safety_stock": 0, "lead_time_days": 5, "sizes": ["M", "G", "XG"], "description": "Playera extendida para emblemas retro, numeros y graficas old school.", "tagline": "Base para imprimir", "image": "https://http2.mlstatic.com/D_NQ_NP_2X_878232-MLM73120136188_122023-F-playera-diseno-personalizada-anos-80s-vintage-retro.webp", "sold_count": 8},

    {"sku": "WTS-P2", "name": "Base Equipo Blanca", "category": "Personalizadas", "strategy": "pull", "abc_class": "C", "price": 400, "stock": 0, "safety_stock": 0, "lead_time_days": 6, "sizes": ["CH", "M", "G", "XG"], "description": "Playera extendida para escudos, equipos, logos y pedidos por lote.", "tagline": "Base para imprimir", "image": "https://resources.sears.com.mx/medios-plazavip/fotos/productos_sears1/original/4428955.jpg?scale=500&qlty=75", "sold_count": 7},

    {"sku": "WTS-E2", "name": "Box", "category": "Edicion especial", "strategy": "push", "abc_class": "B", "price": 439, "stock": 11, "safety_stock": 3, "lead_time_days": 2, "sizes": ["M", "G", "XG"], "description": "Lanzamiento especial con stock corto controlado.", "tagline": "Capsula limitada", "image": "https://limurips.com/cdn/shop/products/GrisBox.png?v=1679263508&width=990", "sold_count": 14},
    {"sku": "WTS-L5", "name": "Lisa Gris Urbano", "category": "Playeras lisas", "strategy": "push", "abc_class": "B", "price": 229, "stock": 30, "safety_stock": 8, "lead_time_days": 1, "sizes": ["CH", "M", "G", "XG"], "description": "Gris neutro para el dia a dia.", "tagline": "Basico urbano", "image": "https://m.media-amazon.com/images/I/617IjkbRgKL._AC_SX679_.jpg", "sold_count": 35},
    {"sku": "WTS-L6", "name": "Lisa Azul Marino", "category": "Playeras lisas", "strategy": "push", "abc_class": "B", "price": 239, "stock": 22, "safety_stock": 6, "lead_time_days": 1, "sizes": ["CH", "M", "G", "XG"], "description": "Clasico azul marino que nunca falla.", "tagline": "Elegancia diaria", "image": "https://m.media-amazon.com/images/I/61jSKQp-URL._AC_SX679_.jpg", "sold_count": 30},
    {"sku": "WTS-L7", "name": "Lisa Borgona", "category": "Playeras lisas", "strategy": "push", "abc_class": "B", "price": 249, "stock": 18, "safety_stock": 5, "lead_time_days": 2, "sizes": ["CH", "M", "G", "XG"], "description": "Tono vino sofisticado para cualquier outfit.", "tagline": "Color premium", "image": "https://m.media-amazon.com/images/I/71HhRiH6jjL._AC_SX679_.jpg", "sold_count": 22},
    {"sku": "WTS-L8", "name": "Lisa Rosa Pastel", "category": "Playeras lisas", "strategy": "push", "abc_class": "B", "price": 239, "stock": 20, "safety_stock": 5, "lead_time_days": 2, "sizes": ["CH", "M", "G", "XG"], "description": "Suave y fresco, ideal para primavera.", "tagline": "Tono suave", "image": "https://m.media-amazon.com/images/I/51ZSnJUfiqL._AC_SX679_.jpg", "sold_count": 19},
    {"sku": "WTS-L9", "name": "Lisa Mostaza", "category": "Playeras lisas", "strategy": "push", "abc_class": "B", "price": 249, "stock": 15, "safety_stock": 4, "lead_time_days": 2, "sizes": ["M", "G", "XG"], "description": "Color mostaza tendencia para looks casuales.", "tagline": "Tendencia actual", "image": "https://m.media-amazon.com/images/I/61-jBuGM3ZL._AC_SX679_.jpg", "sold_count": 16},
    {"sku": "WTS-A5", "name": "Naruto Sage Mode", "category": "Anime", "strategy": "push", "abc_class": "A", "price": 399, "stock": 16, "safety_stock": 5, "lead_time_days": 2, "sizes": ["CH", "M", "G", "XG"], "description": "Modo sabio activado. Diseno exclusivo Naruto.", "tagline": "Ninja style", "image": "https://m.media-amazon.com/images/I/61aw4I5NKIL._AC_SX679_.jpg", "sold_count": 38},
    {"sku": "WTS-A6", "name": "Dragon Ball Z Vintage", "category": "Anime", "strategy": "push", "abc_class": "A", "price": 389, "stock": 14, "safety_stock": 4, "lead_time_days": 2, "sizes": ["CH", "M", "G", "XG"], "description": "Goku clasico con estetica retro japonesa.", "tagline": "Clasico Z", "image": "https://m.media-amazon.com/images/I/71lNBIDdqEL._AC_SX679_.jpg", "sold_count": 42},
    {"sku": "WTS-A7", "name": "Demon Slayer Tanjiro", "category": "Anime", "strategy": "push", "abc_class": "A", "price": 409, "stock": 12, "safety_stock": 4, "lead_time_days": 2, "sizes": ["CH", "M", "G", "XG"], "description": "El cazador de demonios en tu playera.", "tagline": "Kimetsu fan", "image": "https://m.media-amazon.com/images/I/71G2PfJkCFL._AC_SX679_.jpg", "sold_count": 36},
    {"sku": "WTS-A8", "name": "One Piece Luffy Gear", "category": "Anime", "strategy": "push", "abc_class": "A", "price": 399, "stock": 15, "safety_stock": 5, "lead_time_days": 2, "sizes": ["CH", "M", "G", "XG"], "description": "El rey de los piratas en accion.", "tagline": "Mugiwara crew", "image": "https://m.media-amazon.com/images/I/61bK7S3CXNL._AC_SX679_.jpg", "sold_count": 33},
    {"sku": "WTS-A9", "name": "Attack on Titan Wings", "category": "Anime", "strategy": "push", "abc_class": "B", "price": 389, "stock": 10, "safety_stock": 3, "lead_time_days": 2, "sizes": ["M", "G", "XG"], "description": "Las alas de la libertad en tu espalda.", "tagline": "Survey Corps", "image": "https://m.media-amazon.com/images/I/71Xm7491E5L._AC_SX679_.jpg", "sold_count": 28},
    {"sku": "WTS-G5", "name": "Gato Astronauta", "category": "Gatos", "strategy": "push", "abc_class": "B", "price": 359, "stock": 14, "safety_stock": 4, "lead_time_days": 2, "sizes": ["CH", "M", "G", "XG"], "description": "Un gato explorando el espacio exterior.", "tagline": "Space cat", "image": "https://m.media-amazon.com/images/I/71xH3GXF-0L._AC_SX679_.jpg", "sold_count": 20},
    {"sku": "WTS-G6", "name": "Cat Pizza Party", "category": "Gatos", "strategy": "push", "abc_class": "B", "price": 339, "stock": 16, "safety_stock": 4, "lead_time_days": 2, "sizes": ["CH", "M", "G", "XG"], "description": "Gato amante de la pizza, mood del viernes.", "tagline": "Friday vibes", "image": "https://m.media-amazon.com/images/I/71cAIjx8p0L._AC_SX679_.jpg", "sold_count": 18},
    {"sku": "WTS-G7", "name": "Gatito Kawaii", "category": "Gatos", "strategy": "push", "abc_class": "B", "price": 329, "stock": 20, "safety_stock": 5, "lead_time_days": 2, "sizes": ["CH", "M", "G"], "description": "Diseno kawaii para amantes de los mininos.", "tagline": "Cute overload", "image": "https://m.media-amazon.com/images/I/61NVsR8vJgL._AC_SX679_.jpg", "sold_count": 24},
    {"sku": "WTS-G8", "name": "Gato Samurai", "category": "Gatos", "strategy": "push", "abc_class": "B", "price": 369, "stock": 11, "safety_stock": 3, "lead_time_days": 2, "sizes": ["CH", "M", "G", "XG"], "description": "Felino guerrero con katana y honor.", "tagline": "Neko warrior", "image": "https://m.media-amazon.com/images/I/61G4RU+ygYL._AC_SX679_.jpg", "sold_count": 15},
    {"sku": "WTS-U4", "name": "Graffiti Kings", "category": "Urbana", "strategy": "push", "abc_class": "B", "price": 389, "stock": 14, "safety_stock": 4, "lead_time_days": 2, "sizes": ["CH", "M", "G", "XG"], "description": "Arte callejero en su maxima expresion.", "tagline": "Street art", "image": "https://m.media-amazon.com/images/I/81Z-HGdvKTL._AC_SX679_.jpg", "sold_count": 21},
    {"sku": "WTS-U5", "name": "Neon City Nights", "category": "Urbana", "strategy": "push", "abc_class": "B", "price": 399, "stock": 12, "safety_stock": 3, "lead_time_days": 2, "sizes": ["M", "G", "XG"], "description": "Estetica neon cyberpunk para las noches.", "tagline": "Neon vibes", "image": "https://m.media-amazon.com/images/I/71+GkCxfXqL._AC_SX679_.jpg", "sold_count": 19},
    {"sku": "WTS-U6", "name": "Skateboard Culture", "category": "Urbana", "strategy": "push", "abc_class": "B", "price": 379, "stock": 16, "safety_stock": 4, "lead_time_days": 2, "sizes": ["CH", "M", "G", "XG"], "description": "Para los que viven sobre ruedas.", "tagline": "Skate life", "image": "https://m.media-amazon.com/images/I/71YeAaDPEjL._AC_SX679_.jpg", "sold_count": 22},
    {"sku": "WTS-U7", "name": "Hip Hop Legends", "category": "Urbana", "strategy": "push", "abc_class": "B", "price": 409, "stock": 10, "safety_stock": 3, "lead_time_days": 2, "sizes": ["CH", "M", "G", "XG"], "description": "Tributo a los grandes del hip hop.", "tagline": "Old school rap", "image": "https://m.media-amazon.com/images/I/71Z4qWsH0ZL._AC_SX679_.jpg", "sold_count": 17},
    {"sku": "WTS-U8", "name": "Tokyo Drift", "category": "Urbana", "strategy": "push", "abc_class": "B", "price": 399, "stock": 13, "safety_stock": 4, "lead_time_days": 2, "sizes": ["M", "G", "XG"], "description": "Estetica JDM japonesa urbana.", "tagline": "Import tuner", "image": "https://m.media-amazon.com/images/I/61WYfD2LOTL._AC_SX679_.jpg", "sold_count": 20},
    {"sku": "WTS-M4", "name": "Clean Line White", "category": "Minimal", "strategy": "push", "abc_class": "B", "price": 319, "stock": 22, "safety_stock": 6, "lead_time_days": 2, "sizes": ["CH", "M", "G", "XG"], "description": "Lineas finas y espacio negativo.", "tagline": "Less is more", "image": "https://m.media-amazon.com/images/I/41jJhx5KVjL._AC_SX679_.jpg", "sold_count": 20},
    {"sku": "WTS-M5", "name": "Geo Abstract", "category": "Minimal", "strategy": "push", "abc_class": "B", "price": 329, "stock": 18, "safety_stock": 5, "lead_time_days": 2, "sizes": ["CH", "M", "G", "XG"], "description": "Formas geometricas abstractas y limpias.", "tagline": "Arte geometrico", "image": "https://m.media-amazon.com/images/I/61d-O00M4OL._AC_SX679_.jpg", "sold_count": 16},
    {"sku": "WTS-M6", "name": "Mono Logo", "category": "Minimal", "strategy": "push", "abc_class": "B", "price": 309, "stock": 20, "safety_stock": 5, "lead_time_days": 2, "sizes": ["CH", "M", "G"], "description": "Logo discreto para un look sofisticado.", "tagline": "Subtle flex", "image": "https://m.media-amazon.com/images/I/51+JO7WTagL._AC_SX679_.jpg", "sold_count": 18},
    {"sku": "WTS-M7", "name": "Nordic Minimal", "category": "Minimal", "strategy": "push", "abc_class": "B", "price": 339, "stock": 14, "safety_stock": 4, "lead_time_days": 2, "sizes": ["CH", "M", "G", "XG"], "description": "Inspiracion escandinava, diseno frio y limpio.", "tagline": "Scandi style", "image": "https://m.media-amazon.com/images/I/51mDk1rZ2bL._AC_SX679_.jpg", "sold_count": 14},
    {"sku": "WTS-F4", "name": "Modo Avion Activado", "category": "Frases", "strategy": "push", "abc_class": "B", "price": 309, "stock": 18, "safety_stock": 5, "lead_time_days": 2, "sizes": ["CH", "M", "G", "XG"], "description": "Desconectate del mundo con estilo.", "tagline": "Digital detox", "image": "https://srv.latostadora.com/image/modo-avion-activado--id:d5e3ac00-6c00-11e9-a8e6-2cfda1367e93;s:H_A1;b:f2f2f2;tpl:H_A1F;f:f.jpg", "sold_count": 20},
    {"sku": "WTS-F5", "name": "Error 404 Motivacion", "category": "Frases", "strategy": "push", "abc_class": "B", "price": 319, "stock": 15, "safety_stock": 4, "lead_time_days": 2, "sizes": ["CH", "M", "G", "XG"], "description": "Humor de programador para el lunes.", "tagline": "Geek humor", "image": "https://srv.latostadora.com/image/error-404-motivation-not-found--id:dd54e5e2-e04e-478c-ae75-b22b33effe42;s:H_A27;b:f2f2f2;w:520;f:f.jpg", "sold_count": 17},
    {"sku": "WTS-F6", "name": "Hoy No Puedo Manana Menos", "category": "Frases", "strategy": "push", "abc_class": "B", "price": 299, "stock": 22, "safety_stock": 6, "lead_time_days": 2, "sizes": ["CH", "M", "G", "XG"], "description": "Frase viral para los honestos.", "tagline": "Mood eterno", "image": "https://srv.latostadora.com/image/hoy-no-puedo-manana-menos--id:f6a3e680-84f0-11e8-98f5-2cfda1367e93;s:H_A1;b:f2f2f2;tpl:H_A1F;f:f.jpg", "sold_count": 25},
    {"sku": "WTS-F7", "name": "WiFi y Cafe", "category": "Frases", "strategy": "push", "abc_class": "B", "price": 309, "stock": 17, "safety_stock": 4, "lead_time_days": 2, "sizes": ["M", "G", "XG"], "description": "Los dos requisitos para funcionar.", "tagline": "Necesidades basicas", "image": "https://srv.latostadora.com/image/necesito-wifi-y-cafe--id:3af10a20-7ac4-11e6-9afc-2cfda1367e93;s:H_A1;b:f2f2f2;tpl:H_A1F;f:f.jpg", "sold_count": 15},
    {"sku": "WTS-F8", "name": "Sarcasmo Loading", "category": "Frases", "strategy": "push", "abc_class": "B", "price": 319, "stock": 14, "safety_stock": 4, "lead_time_days": 2, "sizes": ["CH", "M", "G", "XG"], "description": "Cargando respuesta sarcastica, espere.", "tagline": "Sarcasm mode", "image": "https://srv.latostadora.com/image/sarcasmo-cargando--id:92ec1e20-4f56-11e7-a042-2cfda1367e93;s:H_A1;b:f2f2f2;tpl:H_A1F;f:f.jpg", "sold_count": 18},
    {"sku": "WTS-V3", "name": "Retro Cassette", "category": "Vintage", "strategy": "push", "abc_class": "B", "price": 349, "stock": 15, "safety_stock": 4, "lead_time_days": 2, "sizes": ["CH", "M", "G", "XG"], "description": "Nostalgia en formato cassette.", "tagline": "Rewind time", "image": "https://m.media-amazon.com/images/I/71Y8smCz+GL._AC_SX679_.jpg", "sold_count": 19},
    {"sku": "WTS-V4", "name": "Arcade Fever 90s", "category": "Vintage", "strategy": "push", "abc_class": "B", "price": 369, "stock": 12, "safety_stock": 3, "lead_time_days": 2, "sizes": ["CH", "M", "G", "XG"], "description": "La epoca dorada de las maquinitas.", "tagline": "Game over", "image": "https://m.media-amazon.com/images/I/71N8rL3BNSL._AC_SX679_.jpg", "sold_count": 16},
    {"sku": "WTS-V5", "name": "Classic Rock 80s", "category": "Vintage", "strategy": "push", "abc_class": "B", "price": 379, "stock": 10, "safety_stock": 3, "lead_time_days": 2, "sizes": ["M", "G", "XG"], "description": "Tributo al rock de los 80.", "tagline": "Rock n roll", "image": "https://m.media-amazon.com/images/I/81WX3sPJerL._AC_SX679_.jpg", "sold_count": 14},
    {"sku": "WTS-V6", "name": "Retro Sunset Palms", "category": "Vintage", "strategy": "push", "abc_class": "B", "price": 359, "stock": 14, "safety_stock": 4, "lead_time_days": 2, "sizes": ["CH", "M", "G", "XG"], "description": "Atardecer retro con palmeras, estetica vaporwave.", "tagline": "Sunset vibes", "image": "https://m.media-amazon.com/images/I/71sQF5bkgzL._AC_SX679_.jpg", "sold_count": 21},
    {"sku": "WTS-E3", "name": "Noche Mexicana", "category": "Edicion especial", "strategy": "push", "abc_class": "B", "price": 449, "stock": 8, "safety_stock": 2, "lead_time_days": 3, "sizes": ["CH", "M", "G", "XG"], "description": "Edicion limitada con motivos mexicanos.", "tagline": "Orgullo MX", "image": "https://m.media-amazon.com/images/I/81oCYgzm4YL._AC_SX679_.jpg", "sold_count": 12},
    {"sku": "WTS-E4", "name": "Dia de Muertos Skull", "category": "Edicion especial", "strategy": "push", "abc_class": "B", "price": 459, "stock": 7, "safety_stock": 2, "lead_time_days": 3, "sizes": ["CH", "M", "G", "XG"], "description": "Calavera colorida para la tradicion.", "tagline": "Tradicion viva", "image": "https://m.media-amazon.com/images/I/71XvvKge7hL._AC_SX679_.jpg", "sold_count": 10},
    {"sku": "WTS-E5", "name": "Lucha Libre Mask", "category": "Edicion especial", "strategy": "push", "abc_class": "B", "price": 439, "stock": 9, "safety_stock": 2, "lead_time_days": 3, "sizes": ["M", "G", "XG"], "description": "Mascara de luchador en diseno pop art.", "tagline": "Viva la lucha", "image": "https://m.media-amazon.com/images/I/81R2j1QNxjL._AC_SX679_.jpg", "sold_count": 11},
    {"sku": "WTS-E6", "name": "Aurora Borealis", "category": "Edicion especial", "strategy": "push", "abc_class": "B", "price": 469, "stock": 6, "safety_stock": 2, "lead_time_days": 3, "sizes": ["CH", "M", "G", "XG"], "description": "Impresion premium con aurora boreal.", "tagline": "Naturaleza epica", "image": "https://m.media-amazon.com/images/I/71rnpRXt-rL._AC_SX679_.jpg", "sold_count": 8},
    {"sku": "WTS-E7", "name": "Galaxy Explorer", "category": "Edicion especial", "strategy": "push", "abc_class": "B", "price": 449, "stock": 8, "safety_stock": 2, "lead_time_days": 3, "sizes": ["CH", "M", "G", "XG"], "description": "Viaje intergalactico en edicion limitada.", "tagline": "Space edition", "image": "https://m.media-amazon.com/images/I/71dpXvRcIVL._AC_SX679_.jpg", "sold_count": 9},
    {"sku": "WTS-D1", "name": "Gym Beast Mode", "category": "Deportiva", "strategy": "push", "abc_class": "B", "price": 329, "stock": 20, "safety_stock": 6, "lead_time_days": 2, "sizes": ["CH", "M", "G", "XG"], "description": "Playera deportiva para entrenar con actitud.", "tagline": "No excuses", "image": "https://m.media-amazon.com/images/I/61qWU8OldpL._AC_SX679_.jpg", "sold_count": 27},
    {"sku": "WTS-D2", "name": "Runner's High", "category": "Deportiva", "strategy": "push", "abc_class": "B", "price": 339, "stock": 18, "safety_stock": 5, "lead_time_days": 2, "sizes": ["CH", "M", "G", "XG"], "description": "Diseno para corredores y runners.", "tagline": "Keep running", "image": "https://m.media-amazon.com/images/I/71hPPDlXi9L._AC_SX679_.jpg", "sold_count": 22},
    {"sku": "WTS-D3", "name": "CrossFit Warriors", "category": "Deportiva", "strategy": "push", "abc_class": "B", "price": 349, "stock": 14, "safety_stock": 4, "lead_time_days": 2, "sizes": ["M", "G", "XG"], "description": "Para los guerreros del box.", "tagline": "WOD ready", "image": "https://m.media-amazon.com/images/I/71GQoi3onIL._AC_SX679_.jpg", "sold_count": 18},
    {"sku": "WTS-D4", "name": "Yoga Flow", "category": "Deportiva", "strategy": "push", "abc_class": "B", "price": 319, "stock": 16, "safety_stock": 4, "lead_time_days": 2, "sizes": ["CH", "M", "G"], "description": "Equilibrio y estilo en cada postura.", "tagline": "Namaste", "image": "https://m.media-amazon.com/images/I/61vUhJb7K1L._AC_SX679_.jpg", "sold_count": 15},
    {"sku": "WTS-MU1", "name": "Vinyl Forever", "category": "Musica", "strategy": "push", "abc_class": "B", "price": 349, "stock": 15, "safety_stock": 4, "lead_time_days": 2, "sizes": ["CH", "M", "G", "XG"], "description": "Para los que prefieren el sonido analogico.", "tagline": "Analog love", "image": "https://m.media-amazon.com/images/I/71Zf-rEcHOL._AC_SX679_.jpg", "sold_count": 20},
    {"sku": "WTS-MU2", "name": "Bass Drop", "category": "Musica", "strategy": "push", "abc_class": "B", "price": 359, "stock": 12, "safety_stock": 3, "lead_time_days": 2, "sizes": ["CH", "M", "G", "XG"], "description": "Ondas de sonido y bajos profundos.", "tagline": "Feel the bass", "image": "https://m.media-amazon.com/images/I/71nMxdDjj+L._AC_SX679_.jpg", "sold_count": 16},
    {"sku": "WTS-MU3", "name": "Guitar Hero", "category": "Musica", "strategy": "push", "abc_class": "B", "price": 369, "stock": 11, "safety_stock": 3, "lead_time_days": 2, "sizes": ["M", "G", "XG"], "description": "Guitarra electrica en diseno grafico.", "tagline": "Shred it", "image": "https://m.media-amazon.com/images/I/71UqGE7gMjL._AC_SX679_.jpg", "sold_count": 14},
    {"sku": "WTS-MU4", "name": "DJ Turntable", "category": "Musica", "strategy": "push", "abc_class": "B", "price": 359, "stock": 13, "safety_stock": 3, "lead_time_days": 2, "sizes": ["CH", "M", "G", "XG"], "description": "Tornamesa y ritmo en tu pecho.", "tagline": "Spin it", "image": "https://m.media-amazon.com/images/I/61uDu7a1fnL._AC_SX679_.jpg", "sold_count": 17},
]
# python sync_products.py previw
# python sync_products.py --apply limpieza 

# SKUs eliminados del proyecto que no deben re-insertarse (e.g. desde Odoo sync)
BLOCKED_SKUS = {"WTS-C1", "WTS-C2"}

REVIEW_SEEDS = [
    {
        "_id": "review-seed-1",
        "author": "Maria G.",
        "email": "seed.maria@example.test",
        "rating": 5,
        "content": "Calidad excelente, la tela se siente premium y el envio llego antes de lo esperado.",
        "verified": True,
    },
    {
        "_id": "review-seed-2",
        "author": "Luis R.",
        "email": "seed.luis@example.test",
        "rating": 5,
        "content": "La personalizacion quedo tal como la pedi. El seguimiento del pedido fue muy claro.",
        "verified": True,
    },
    {
        "_id": "review-seed-3",
        "author": "Ana P.",
        "email": "seed.ana@example.test",
        "rating": 4,
        "content": "Buen corte y colores fieles a la foto. Me gustaria ver mas opciones oversize.",
        "verified": True,
    },
    {
        "_id": "review-seed-4",
        "author": "Carlos M.",
        "email": "seed.carlos@example.test",
        "rating": 5,
        "content": "Compre una playera de gato y una basica. Ambas llegaron bien empacadas.",
        "verified": True,
    },
    {
        "_id": "review-seed-5",
        "author": "Diana S.",
        "email": "seed.diana@example.test",
        "rating": 4,
        "content": "El proceso de compra fue facil y la guia me ayudo a saber cuando llegaba.",
        "verified": True,
    },
    {
        "_id": "review-seed-6",
        "author": "Jorge T.",
        "email": "seed.jorge@example.test",
        "rating": 3,
        "content": "La playera esta bien, aunque mi pedido personalizado tardo un poco mas de lo esperado.",
        "verified": False,
    },
]

def get_client():
    if not mongo_client:
        raise RuntimeError("MONGO_URI no esta configurado.")
    return mongo_client


def get_db():
    return get_client()[MONGO_DB_NAME]


def products_collection():
    return get_db()["products"]


def orders_collection():
    return get_db()["orders"]


def users_collection():
    return get_db()["users"]


def reviews_collection():
    return get_db()["reviews"]


def analytics_collection():
    return get_db()["analytics_events"]


def cart_snapshots_collection():
    return get_db()["cart_snapshots"]


def utc_now():
    return datetime.now(UTC)


def as_utc(value):
    if isinstance(value, datetime) and value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value


def odoo_enabled():
    return odoo_client.enabled()


def odoo_execute(model, method, args=None, kwargs=None):
    return odoo_client.execute_kw(model, method, args=args, kwargs=kwargs)


def odoo_status():
    return odoo_client.status()


def hash_password(password):
    return generate_password_hash(password, method=PASSWORD_HASH_METHOD)


def legacy_sha256_password(password):
    return hashlib.sha256(password.encode("utf-8")).hexdigest()


def looks_like_legacy_password_hash(value):
    return bool(re.fullmatch(r"[a-f0-9]{64}", str(value or "")))


def verify_password(user, password):
    stored_hash = str(user.get("password_hash", ""))
    valid = False
    legacy = looks_like_legacy_password_hash(stored_hash)
    if legacy:
        valid = hmac.compare_digest(stored_hash, legacy_sha256_password(password))
    else:
        try:
            valid = check_password_hash(stored_hash, password)
        except ValueError:
            valid = False

    if valid and legacy:
        users_collection().update_one(
            {"_id": user["_id"]},
            {"$set": {"password_hash": hash_password(password), "password_hash_algo": PASSWORD_HASH_METHOD}},
        )
    return valid


def hash_reset_token(token):
    key = app.secret_key.encode("utf-8")
    return hmac.new(key, token.encode("utf-8"), hashlib.sha256).hexdigest()


def normalize_role(role):
    return "admin" if role in {"admin", "logistica", "inventario"} else "customer"


def normalize_email(value):
    return str(value or "").strip().lower()


def normalize_phone(value):
    return re.sub(r"\D", "", str(value or ""))


def detect_card_brand(card_number):
    normalized = normalize_phone(card_number)
    if normalized.startswith("4"):
        return "visa"
    if re.match(r"^(5[1-5]|2[2-7])", normalized):
        return "mastercard"
    return "card"


def validate_password_strength(password, confirm_password=None):
    errors = []
    if len(password) < 8:
        errors.append("La contrasena debe tener al menos 8 caracteres.")
    if not re.search(r"[A-Z]", password):
        errors.append("La contrasena debe incluir al menos una mayuscula.")
    if not re.search(r"[a-z]", password):
        errors.append("La contrasena debe incluir al menos una minuscula.")
    if not re.search(r"\d", password):
        errors.append("La contrasena debe incluir al menos un numero.")
    if not re.search(r"[^A-Za-z0-9]", password):
        errors.append("La contrasena debe incluir al menos un caracter especial.")
    if confirm_password is not None and password != confirm_password:
        errors.append("La confirmacion de contrasena no coincide.")
    return errors


def validate_registration_payload(name, email, phone, password, confirm_password, accepted_terms):
    errors = []

    if len(name.strip()) < 3:
        errors.append("El nombre debe tener al menos 3 caracteres.")

    email_pattern = r"^[^@\s]+@[^@\s]+\.[^@\s]+$"
    if not re.match(email_pattern, email):
        errors.append("Ingresa un correo electronico valido.")

    if len(phone) < 10 or len(phone) > 15:
        errors.append("Ingresa un numero de telefono valido de 10 a 15 digitos.")

    errors.extend(validate_password_strength(password, confirm_password))
    if not accepted_terms:
        errors.append("Debes aceptar el aviso de privacidad y los terminos.")

    return errors


def set_user_session(user):
    session.clear()
    session.permanent = True
    session["user_email"] = user["email"]
    session["user_name"] = user["name"]
    session["user_role"] = normalize_role(user.get("role"))
    session["session_version"] = int(user.get("session_version", 1))
    session["user_phone"] = user.get("phone", "")
    session["user_address"] = user.get("address", "")
    session["user_city"] = user.get("city", "")
    session["user_state"] = user.get("state", "")
    session["user_zip_code"] = user.get("zip_code", "")
    session["payment_method"] = user.get("payment_method", "")
    session["payment_last4"] = user.get("payment_last4", "")
    session["payment_card_name"] = user.get("payment_card_name", "")
    session["payment_exp"] = user.get("payment_exp", "")


def is_user_locked(user):
    locked_until = as_utc(user.get("locked_until"))
    return bool(locked_until and locked_until > utc_now())


def remaining_lock_minutes(user):
    locked_until = as_utc(user.get("locked_until"))
    if not locked_until:
        return 0
    delta = locked_until - utc_now()
    return max(1, int(delta.total_seconds() // 60) + (1 if delta.total_seconds() % 60 else 0))


def register_failed_login(user):
    attempts = int(user.get("failed_login_attempts", 0)) + 1
    update = {
        "$set": {
            "failed_login_attempts": attempts,
            "updated_at": utc_now(),
        }
    }
    if attempts >= 5:
        update["$set"]["locked_until"] = utc_now() + timedelta(minutes=10)
    users_collection().update_one({"_id": user["_id"]}, update)
    return attempts


def clear_login_failures(user):
    users_collection().update_one(
        {"_id": user["_id"]},
        {
            "$set": {
                "failed_login_attempts": 0,
                "locked_until": None,
                "last_login_at": utc_now(),
                "updated_at": utc_now(),
            }
        },
    )


def build_demo_reset_token(email):
    digest = hashlib.sha256(f"{email}-{utc_now().isoformat()}".encode("utf-8")).hexdigest()
    return f"RST-{digest[:10].upper()}"


def rate_limit_key(scope, identifier=""):
    remote = request.headers.get("X-Forwarded-For", request.remote_addr or "local").split(",")[0].strip()
    return f"{scope}:{remote}:{normalize_email(identifier) or normalize_phone(identifier)}"


def is_rate_limited(key, max_attempts, window_seconds=AUTH_RATE_LIMIT_WINDOW_SECONDS):
    now = utc_now()
    cutoff = now - timedelta(seconds=window_seconds)
    bucket = [stamp for stamp in rate_limit_buckets.get(key, []) if stamp > cutoff]
    limited = len(bucket) >= max_attempts
    bucket.append(now)
    rate_limit_buckets[key] = bucket
    return limited


def build_app_url(path):
    configured_base = os.getenv("APP_BASE_URL", "").strip().rstrip("/")
    if configured_base:
        return f"{configured_base}{path}"

    origin = request.headers.get("Origin", "").strip().rstrip("/")
    if re.match(r"^https?://(localhost|127\.0\.0\.1)(:\d+)?$", origin):
        return f"{origin}{path}"
    return f"{request.host_url.rstrip('/')}{path}"


def record_local_password_reset_link(email, reset_url):
    os.makedirs(os.path.dirname(LOCAL_RESET_OUTBOX_PATH), exist_ok=True)
    line = f"{utc_now().isoformat()} {email} {reset_url}\n"
    with open(LOCAL_RESET_OUTBOX_PATH, "a", encoding="utf-8") as outbox:
        outbox.write(line)
    print(f"Liga local de recuperacion para {email}: {reset_url}")


def record_local_abandoned_cart_email(email, coupon_code, total, item_count):
    os.makedirs(os.path.dirname(LOCAL_ABANDONED_CART_OUTBOX_PATH), exist_ok=True)
    line = f"{utc_now().isoformat()} {email} {coupon_code} total={round(float(total or 0), 2)} items={int(item_count or 0)}\n"
    with open(LOCAL_ABANDONED_CART_OUTBOX_PATH, "a", encoding="utf-8") as outbox:
        outbox.write(line)
    print(f"Seguimiento de carrito abandonado para {email}: {coupon_code}")


def read_local_abandoned_cart_outbox(limit=25):
    if not os.path.isfile(LOCAL_ABANDONED_CART_OUTBOX_PATH):
        return []
    rows = []
    with open(LOCAL_ABANDONED_CART_OUTBOX_PATH, "r", encoding="utf-8") as outbox:
        for raw_line in outbox.readlines()[-limit:]:
            parts = raw_line.strip().split()
            if len(parts) >= 3:
                rows.append(
                    {
                        "created_at": parts[0],
                        "email": parts[1],
                        "coupon_code": parts[2],
                        "summary": " ".join(parts[3:]),
                    }
                )
    return rows[::-1]


def build_coupon_code(prefix):
    return f"{prefix}-{random.randint(1000, 9999)}"


def build_default_users():
    return [
        {
            "email": "admin@gmail.com",
            "name": "Administrador",
            "phone": "",
            "role": "admin",
            "password_hash": hash_password("admin123"),
            "password_hash_algo": PASSWORD_HASH_METHOD,
        },
    ]


def current_user():
    if "user_email" not in session:
        return None
    email = normalize_email(session.get("user_email"))
    try:
        user_doc = users_collection().find_one({"email": email})
    except Exception:
        session.clear()
        return None
    if not user_doc:
        session.clear()
        return None
    db_session_version = int(user_doc.get("session_version", 1))
    session_version = int(session.get("session_version", 0))
    if session_version != db_session_version:
        session.clear()
        return None
    role = normalize_role(user_doc.get("role"))
    return {
        "email": user_doc.get("email", email),
        "name": user_doc.get("name", session.get("user_name")),
        "phone": user_doc.get("phone", ""),
        "role": role,
        "address": user_doc.get("address", ""),
        "city": user_doc.get("city", ""),
        "state": user_doc.get("state", ""),
        "zip_code": user_doc.get("zip_code", ""),
        "payment_method": user_doc.get("payment_method", ""),
        "payment_last4": user_doc.get("payment_last4", ""),
        "payment_card_name": user_doc.get("payment_card_name", ""),
        "payment_exp": user_doc.get("payment_exp", ""),
    }


def login_required(view):
    @wraps(view)
    def wrapped(*args, **kwargs):
        if not current_user():
            if request.path.startswith("/api/"):
                return jsonify({"ok": False, "error": "Inicia sesion para continuar."}), 401
            return redirect(url_for("login", next=request.path))
        return view(*args, **kwargs)

    return wrapped


def role_required(*allowed_roles):
    def decorator(view):
        @wraps(view)
        def wrapped(*args, **kwargs):
            user = current_user()
            is_api = request.path.startswith("/api/")
            if not user:
                if is_api:
                    return jsonify({"ok": False, "error": "Inicia sesion para continuar."}), 401
                return redirect(url_for("login", next=request.path))
            normalized_allowed_roles = {normalize_role(role) for role in allowed_roles}
            if user["role"] not in normalized_allowed_roles:
                if is_api:
                    return jsonify({"ok": False, "error": "No autorizado."}), 403
                return redirect("/")
            return view(*args, **kwargs)

        return wrapped

    return decorator


def map_roles_for_api(role):
    if normalize_role(role) == "admin":
        return ["admin"]
    return ["customer"]


def api_user_payload(user):
    if not user:
        return None
    payload = {
        "email": user["email"],
        "name": user["name"],
        "phone": user.get("phone", ""),
        "role": normalize_role(user["role"]),
        "roles": map_roles_for_api(user["role"]),
        "address": user.get("address", ""),
        "city": user.get("city", ""),
        "state": user.get("state", ""),
        "zip_code": user.get("zip_code", ""),
        "payment_method": user.get("payment_method", ""),
        "payment_last4": user.get("payment_last4", ""),
        "payment_card_name": user.get("payment_card_name", ""),
        "payment_exp": user.get("payment_exp", ""),
        "payment_brand": user.get("payment_brand", ""),
        "paypal_email": user.get("paypal_email", ""),
    }
    payload.update(customer_profile_payload(user))
    return payload


def serialize_review(doc, viewer_email=None):
    helpful_by = doc.get("helpful_by", [])
    not_helpful_by = doc.get("not_helpful_by", [])
    viewer_email = normalize_email(viewer_email)
    user_vote = None
    if viewer_email in helpful_by:
        user_vote = "helpful"
    elif viewer_email in not_helpful_by:
        user_vote = "not_helpful"
    created_at = doc.get("created_at")
    return {
        "id": str(doc.get("_id")),
        "author": doc.get("author", "Cliente"),
        "rating": int(doc.get("rating", 5)),
        "content": doc.get("content", ""),
        "verified": bool(doc.get("verified", False)),
        "helpful_count": len(helpful_by),
        "not_helpful_count": len(not_helpful_by),
        "user_vote": user_vote,
        "created_at": created_at.isoformat() if isinstance(created_at, datetime) else None,
    }


def serialize_admin_user(doc):
    locked_until = as_utc(doc.get("locked_until"))
    return {
        "email": doc.get("email", ""),
        "name": doc.get("name", ""),
        "phone": doc.get("phone", ""),
        "role": normalize_role(doc.get("role")),
        "roles": map_roles_for_api(doc.get("role")),
        "failed_login_attempts": int(doc.get("failed_login_attempts", 0)),
        "locked_until": locked_until.isoformat() if locked_until else None,
        "is_locked": bool(locked_until and locked_until > utc_now()),
        "manual_locked": bool(doc.get("manual_locked", False)),
        "last_login_at": doc.get("last_login_at").isoformat() if doc.get("last_login_at") else None,
        "created_at": doc.get("created_at").isoformat() if doc.get("created_at") else None,
        "updated_at": doc.get("updated_at").isoformat() if doc.get("updated_at") else None,
        "odoo_partner_id": doc.get("odoo_partner_id"),
        "odoo_partner_sync_status": doc.get("odoo_partner_sync_status", "pending"),
    }


def read_local_reset_outbox(limit=25):
    if not os.path.isfile(LOCAL_RESET_OUTBOX_PATH):
        return []
    rows = []
    with open(LOCAL_RESET_OUTBOX_PATH, "r", encoding="utf-8") as outbox:
        for raw_line in outbox.readlines()[-limit:]:
            parts = raw_line.strip().split(maxsplit=2)
            if len(parts) == 3:
                rows.append({"created_at": parts[0], "email": parts[1], "reset_url": parts[2]})
    return rows[::-1]


def serialize_coupon(coupon):
    return {
        "code": coupon.get("code", ""),
        "kind": coupon.get("kind", "discount"),
        "value": int(coupon.get("value", 0)),
        "label": coupon.get("label", ""),
        "description": coupon.get("description", ""),
        "expires_at": coupon.get("expires_at").isoformat() if coupon.get("expires_at") else None,
        "origin": coupon.get("origin", ""),
        "used": bool(coupon.get("used_at")),
    }


def active_user_coupons(user):
    now = utc_now()
    coupons = []
    for coupon in user.get("coupons", []):
        expires_at = as_utc(coupon.get("expires_at"))
        if coupon.get("used_at"):
            continue
        if expires_at and expires_at < now:
            continue
        coupons.append({**coupon, "expires_at": expires_at})
    return coupons


def add_coupon_to_user(email, coupon):
    users_collection().update_one(
        {"email": normalize_email(email)},
        {"$push": {"coupons": coupon}, "$set": {"updated_at": utc_now()}},
    )


def user_order_rows(email):
    return list(orders_collection().find({"customer.email": normalize_email(email)}).sort("created_at", 1))


def category_for_order_item(item):
    product = find_product_by_sku(item.get("base_sku")) or find_product_by_sku(item.get("sku"))
    if product:
        return product.get("category", "")
    name = normalize_tag(item.get("name", ""))
    if "anime" in name:
        return "Anime"
    if "personalizacion" in name:
        return "Personalizadas"
    return ""


def derive_customer_preference(order_rows):
    counts = Counter()
    for order in order_rows:
        for item in order.get("items", []):
            category = category_for_order_item(item)
            if category:
                counts[category] += int(item.get("quantity", 1))
    if not counts:
        return {"preferred_category": "Playeras lisas", "category_counts": {}, "anime_affinity": False}
    preferred_category, _score = counts.most_common(1)[0]
    return {
        "preferred_category": preferred_category,
        "category_counts": dict(counts),
        "anime_affinity": counts.get("Anime", 0) > 0,
    }


def ensure_anniversary_coupon(user, order_rows):
    if not order_rows:
        return None
    first_order = order_rows[0]
    first_date = as_utc(first_order.get("created_at"))
    if not first_date:
        return None
    now = utc_now()
    if (first_date.month, first_date.day) != (now.month, now.day):
        return None
    anniversary_year = now.year
    for coupon in user.get("coupons", []):
        if coupon.get("origin") == f"anniversary_{anniversary_year}":
            return coupon
    coupon = {
        "code": build_coupon_code(f"ANIV{str(anniversary_year)[-2:]}"),
        "kind": "discount",
        "value": ANNIVERSARY_GIFT_PERCENT,
        "label": "Regalo aniversario",
        "description": f"Descuento demo del {ANNIVERSARY_GIFT_PERCENT}% por aniversario de compra.",
        "origin": f"anniversary_{anniversary_year}",
        "created_at": now,
        "expires_at": now + timedelta(days=30),
        "used_at": None,
    }
    add_coupon_to_user(user["email"], coupon)
    return coupon


def sync_user_to_odoo(user_doc):
    if not user_doc or not odoo_enabled():
        return None
    try:
        partner_id = find_odoo_partner(user_doc)
    except Exception as exc:
        users_collection().update_one(
            {"_id": user_doc["_id"]},
            {
                "$set": {
                    "odoo_partner_sync_status": "failed",
                    "odoo_partner_error": str(exc),
                    "odoo_partner_synced_at": utc_now(),
                    "updated_at": utc_now(),
                }
            },
        )
        return None
    users_collection().update_one(
        {"_id": user_doc["_id"]},
        {
            "$set": {
                "odoo_partner_id": partner_id,
                "odoo_partner_sync_status": "synced",
                "odoo_partner_error": "",
                "odoo_partner_synced_at": utc_now(),
                "updated_at": utc_now(),
            }
        },
    )
    return partner_id


def customer_segment(order_count, revenue):
    if order_count >= 5 or revenue >= 3000:
        return "Coleccionista"
    if order_count >= 2 or revenue >= 1200:
        return "Recurrente"
    if order_count >= 1:
        return "Nuevo cliente"
    return "Explorador"


def customer_profile_payload(user):
    if not user:
        return {}
    orders = user_order_rows(user["email"])
    preference = derive_customer_preference(orders)
    ensure_anniversary_coupon(user, orders)
    refreshed_user = users_collection().find_one({"email": normalize_email(user["email"])}) or user
    coupons = [serialize_coupon(coupon) for coupon in active_user_coupons(refreshed_user)]
    total_spend = round(sum(float(order.get("totals", {}).get("grand_total", 0)) for order in orders), 2)
    return {
        "preferred_category": preference["preferred_category"],
        "anime_affinity": preference["anime_affinity"],
        "category_counts": preference["category_counts"],
        "loyalty_status": customer_segment(len(orders), total_spend),
        "order_count": len(orders),
        "total_spend": total_spend,
        "available_coupons": coupons,
        "anniversary_gift_available": any(coupon.get("origin", "").startswith("anniversary_") for coupon in coupons),
        "odoo_partner_sync_status": refreshed_user.get("odoo_partner_sync_status", "pending"),
        "odoo_partner_id": refreshed_user.get("odoo_partner_id"),
    }


def track_analytics_event(event_type, *, session_id="", user_email="", product_sku="", strategy="", meta=None):
    try:
        analytics_collection().insert_one(
            {
                "event_type": str(event_type or "").strip(),
                "session_id": str(session_id or "").strip(),
                "user_email": normalize_email(user_email),
                "product_sku": str(product_sku or "").strip().upper(),
                "strategy": str(strategy or "").strip().lower(),
                "meta": meta or {},
                "created_at": utc_now(),
            }
        )
    except Exception:
        return


def process_abandoned_cart_followups():
    threshold = utc_now() - timedelta(minutes=ABANDONED_CART_MINUTES)
    try:
        candidates = list(
            cart_snapshots_collection().find(
                {
                    "item_count": {"$gt": 0},
                    "checked_out_at": None,
                    "abandoned_email_sent_at": None,
                    "last_active_at": {"$lte": threshold},
                }
            )
        )
    except Exception:
        return []

    processed = []
    for snapshot in candidates:
        email = normalize_email(snapshot.get("email"))
        if not email:
            continue
        user_doc = users_collection().find_one({"email": email})
        if user_doc:
            existing_regresa = any(
                c.get("origin") == "abandoned_cart" and not c.get("used_at") and (c.get("expires_at") and datetime.fromisoformat(str(c["expires_at"]).replace("Z", "+00:00")) > utc_now() or not c.get("expires_at"))
                for c in user_doc.get("available_coupons", [])
            )
            if existing_regresa:
                continue

        coupon = {
            "code": build_coupon_code("REGRESA"),
            "kind": "discount",
            "value": ABANDONED_CART_COUPON_PERCENT,
            "label": "Rescate de carrito",
            "description": f"Descuento del {ABANDONED_CART_COUPON_PERCENT}% para recuperar tu carrito.",
            "origin": "abandoned_cart",
            "created_at": utc_now(),
            "expires_at": utc_now() + timedelta(days=10),
            "used_at": None,
        }
        add_coupon_to_user(email, coupon)
        record_local_abandoned_cart_email(email, coupon["code"], snapshot.get("total", 0), snapshot.get("item_count", 0))
        cart_snapshots_collection().update_one(
            {"_id": snapshot["_id"]},
            {"$set": {"abandoned_email_sent_at": utc_now(), "coupon_code": coupon["code"]}},
        )
        processed.append({"email": email, "coupon_code": coupon["code"]})
    return processed


FRONTEND_DIST = os.path.join(os.path.dirname(os.path.abspath(__file__)), "frontend", "dist")


@app.after_request
def add_security_headers(response):
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
    csp = (
        "default-src 'self'; "
        "script-src 'self'; "
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
        "font-src 'self' https://fonts.gstatic.com data:; "
        "img-src 'self' data: https:; "
        "connect-src 'self' http://localhost:* http://127.0.0.1:*; "
        "base-uri 'self'; "
        "frame-ancestors 'none'; "
        "form-action 'self'"
    )
    response.headers.setdefault("Content-Security-Policy", csp)
    if request.path.startswith("/api/auth/") or request.path in {"/auth", "/reset-password"}:
        response.headers.setdefault("Cache-Control", "no-store")
    return response


@app.context_processor
def inject_user():
    return {"current_user": current_user()}


@app.template_filter("mxn")
def mxn_filter(amount):
    return fmt_money(amount)


def fmt_money(amount):
    return f"${amount:,.0f} MXN"


def fmt_date(value):
    if not value:
        return None
    if isinstance(value, datetime):
        return value.strftime("%d/%m/%Y")
    return str(value)


def serialize_product(doc):
    return {
        "id": str(doc.get("_id", doc["sku"])),
        "sku": doc["sku"],
        "name": doc["name"],
        "category": doc["category"],
        "strategy": doc["strategy"],
        "abc_class": doc["abc_class"],
        "price": doc["price"],
        "price_label": fmt_money(doc["price"]),
        "stock": doc["stock"],
        "safety_stock": doc["safety_stock"],
        "lead_time_days": doc["lead_time_days"],
        "sizes": doc["sizes"],
        "description": doc["description"],
        "tagline": doc["tagline"],
        "image": doc["image"],
        "sold_count": doc.get("sold_count", 0),
        "odoo_id": doc.get("odoo_id"),
        "odoo_template_id": doc.get("odoo_template_id"),
    }


def seed_product_docs():
    return [{**item, "_id": item["sku"]} for item in PRODUCT_SEEDS]


def find_product_by_sku(sku):
    normalized_sku = str(sku or "").strip().upper()
    if not normalized_sku:
        return None
    try:
        product = products_collection().find_one({"sku": normalized_sku})
    except Exception:
        product = None
    if product:
        return product
    for seed in PRODUCT_SEEDS:
        if seed["sku"] == normalized_sku:
            return {**seed, "_id": seed["sku"]}
    return None


def resolve_order_item_image(item):
    explicit_image = str(item.get("image") or item.get("preview_image") or "").strip()
    if explicit_image:
        return explicit_image
    for sku_key in ["base_sku", "sku"]:
        product = find_product_by_sku(item.get(sku_key))
        if product and product.get("image"):
            return product["image"]
    return None


def serialize_order_item(item):
    image = resolve_order_item_image(item)
    base_product = find_product_by_sku(item.get("base_sku"))
    return {
        **item,
        "image": image,
        "base_name": item.get("base_name") or (base_product.get("name") if base_product else ""),
        "base_image": item.get("base_image") or (base_product.get("image") if base_product else image),
    }


def serialize_order(doc):
    status_key = str(doc["status"]).strip().lower()
    can_cancel = status_key in {"pedido recibido", "produccion bajo demanda", "preparacion de pedido", "empaquetado"}
    can_return = status_key == "entregado"
    ship_eta = doc.get("ship_eta")
    items = [serialize_order_item(item) for item in doc.get("items", [])]
    return {
        "id": str(doc["_id"]),
        "order_number": doc["order_number"],
        "status": doc["status"],
        "strategy": doc["strategy"],
        "customer": doc["customer"],
        "items": items,
        "item_count": sum(int(item.get("quantity", 1)) for item in items),
        "totals": doc["totals"],
        "payment": doc.get("payment", {}),
        "tracking_code": doc.get("tracking_code"),
        "timeline": doc["timeline"],
        "status_audit": doc.get("status_audit", []),
        "notes": doc.get("notes", ""),
        "odoo_sale_order_id": doc.get("odoo_sale_order_id"),
        "odoo_sale_order_name": doc.get("odoo_sale_order_name"),
        "odoo_sync_status": doc.get("odoo_sync_status"),
        "odoo_sync_error": doc.get("odoo_sync_error"),
        "odoo_sync_checked_at": doc.get("odoo_sync_checked_at").isoformat() if doc.get("odoo_sync_checked_at") else None,
        "created_at": doc["created_at"].isoformat(),
        "ship_eta": fmt_date(ship_eta),
        "ship_eta_iso": ship_eta.isoformat() if isinstance(ship_eta, datetime) else None,
        "actions": {
            "can_cancel": can_cancel,
            "can_return": can_return,
            "can_get_help": status_key not in {"cancelado"},
            "can_view_receipt": True,
        },
    }


def fetch_customer_orders(email, status_filter="active"):
    completed_statuses = {"entregado", "cancelado"}
    rows = list(orders_collection().find({"customer.email": normalize_email(email)}).sort("created_at", -1))
    orders = [serialize_order(row) for row in rows]

    if status_filter == "completed":
        return [order for order in orders if order["status"].strip().lower() in completed_statuses]
    if status_filter == "all":
        return orders
    return [order for order in orders if order["status"].strip().lower() not in completed_statuses]


def fetch_products(strategy=None, category=None):
    query = {}
    if strategy:
        query["strategy"] = strategy
    if category:
        query["category"] = category
    if BLOCKED_SKUS:
        query["sku"] = {"$nin": sorted(BLOCKED_SKUS)}
    try:
        rows = products_collection().find(query).sort([("abc_class", 1), ("sold_count", -1)])
    except Exception:
        rows = seed_product_docs()
    else:
        try:
            return [serialize_product(row) for row in rows]
        except Exception:
            rows = seed_product_docs()
    if strategy:
        rows = [row for row in rows if row["strategy"] == strategy]
    if category:
        rows = [row for row in rows if row["category"] == category]
    rows = [row for row in rows if row.get("sku") not in BLOCKED_SKUS]
    rows = sorted(rows, key=lambda row: (row["abc_class"], -int(row.get("sold_count", 0))))
    return [serialize_product(row) for row in rows]


def normalize_tag(value):
    value = str(value or "").strip().lower()
    replacements = {
        "á": "a",
        "é": "e",
        "í": "i",
        "ó": "o",
        "ú": "u",
        "ñ": "n",
    }
    for source, target in replacements.items():
        value = value.replace(source, target)
    return value


def product_recommendation_profile(product):
    text = normalize_tag(" ".join([
        product.get("name", ""),
        product.get("category", ""),
        product.get("description", ""),
        product.get("tagline", ""),
    ]))
    category = normalize_tag(product.get("category"))
    style_tags = set()
    color_tags = set()
    occasion_tags = {"diario"}
    vibe_tags = set()

    category_styles = {
        "playeras lisas": {"basico", "minimal", "casual"},
        "anime": {"anime", "grafico", "casual"},
        "gatos": {"casual", "mascota", "cute"},
        "urbana": {"urbano", "street", "oversize"},
        "minimal": {"minimal", "basico", "casual"},
        "frases": {"frases", "texto", "casual"},
        "vintage": {"vintage", "retro", "casual"},
        "personalizadas": {"personalizado", "grafico", "basico"},
        "edicion especial": {"coleccion", "grafico", "evento"},
        "deportiva": {"deportivo", "fitness", "casual"},
        "musica": {"musica", "grafico", "casual"},
    }
    style_tags.update(category_styles.get(category, {"casual"}))

    if any(word in text for word in ["negra", "negro", "black"]):
        color_tags.add("negro")
    if any(word in text for word in ["blanca", "blanco", "white", "dtf", "base"]):
        color_tags.add("blanco")
    if any(word in text for word in ["arena", "sand", "beige"]):
        color_tags.add("beige")
    if any(word in text for word in ["verde", "matcha"]):
        color_tags.add("verde")
    if any(word in text for word in ["roja", "rojo"]):
        color_tags.add("rojo")
    if not color_tags:
        color_tags.add("blanco")

    if product.get("strategy") == "pull":
        occasion_tags.update({"regalo", "evento"})
        vibe_tags.add("personalizada")
    if category in {"anime", "frases", "edicion especial", "urbana"}:
        vibe_tags.add("llamativa")
    if category in {"playeras lisas", "minimal"}:
        vibe_tags.add("discreta")
    if category in {"urbana", "vintage"}:
        occasion_tags.add("salida")
    if category == "playeras lisas":
        occasion_tags.add("gym")

    if "oversize" in text:
        style_tags.add("oversize")
    if "deportiva" in text:
        style_tags.add("deportivo")

    return {
        "style": style_tags,
        "color": color_tags,
        "occasion": occasion_tags,
        "vibe": vibe_tags,
        "text": text,
    }


def color_complements(color):
    matrix = {
        "negro": {"blanco", "negro", "gris", "rojo", "verde"},
        "blanco": {"negro", "blanco", "azul", "verde", "rosa", "beige"},
        "azul": {"blanco", "gris", "beige", "negro"},
        "gris": {"blanco", "negro", "azul", "verde"},
        "verde": {"blanco", "negro", "beige"},
        "rojo": {"blanco", "negro", "gris"},
        "rosa": {"blanco", "negro", "gris"},
        "beige": {"blanco", "negro", "verde", "azul"},
    }
    return matrix.get(color, {"blanco", "negro"})


def explain_recommendation(product, profile, requested):
    reasons = []
    style = requested.get("style")
    color = requested.get("color")
    occasion = requested.get("occasion")
    vibe = requested.get("vibe")

    if style and style in profile["style"]:
        reasons.append(f"encaja con estilo {style}")
    if color and profile["color"] & color_complements(color):
        reasons.append(f"combina con base {color}")
    if occasion and occasion in profile["occasion"]:
        reasons.append(f"funciona para {occasion}")
    if vibe and vibe in profile["vibe"]:
        reasons.append(f"mantiene una vibra {vibe}")
    if product.get("strategy") == "pull":
        reasons.append("puedes personalizarla")
    elif product.get("stock", 0) > 0:
        reasons.append("esta lista para envio")

    return ", ".join(reasons[:3]) or "balancea color, estilo y disponibilidad"


def recommend_outfit_products(criteria, limit=3):
    requested = {
        "style": normalize_tag(criteria.get("style")),
        "color": normalize_tag(criteria.get("color")),
        "occasion": normalize_tag(criteria.get("occasion")),
        "vibe": normalize_tag(criteria.get("vibe")),
        "description": normalize_tag(criteria.get("description")),
        "preferred_category": normalize_tag(criteria.get("preferred_category")),
        "anime_affinity": bool(criteria.get("anime_affinity")),
    }
    description_tokens = {token for token in requested["description"].split() if len(token) > 3}
    products = fetch_products()
    scored = []

    for product in products:
        profile = product_recommendation_profile(product)
        score = 0
        if requested["style"] and requested["style"] in profile["style"]:
            score += 35
        if requested["color"] and profile["color"] & color_complements(requested["color"]):
            score += 25
        if requested["occasion"] and requested["occasion"] in profile["occasion"]:
            score += 18
        if requested["vibe"] and requested["vibe"] in profile["vibe"]:
            score += 18
        if requested["preferred_category"] and normalize_tag(product.get("category")) == requested["preferred_category"]:
            score += 20
        if requested["anime_affinity"] and normalize_tag(product.get("category")) == "anime":
            score += 24
        if description_tokens and any(token in profile["text"] for token in description_tokens):
            score += 12
        if product["strategy"] == "push" and product.get("stock", 0) > 0:
            score += 8
        if product["strategy"] == "pull" and requested["vibe"] == "personalizada":
            score += 18
        score += min(int(product.get("sold_count", 0)), 60) / 10

        item = {**product}
        item["match_score"] = round(score, 1)
        item["match_reason"] = explain_recommendation(product, profile, requested)
        scored.append(item)

    scored.sort(key=lambda item: (item["match_score"], item.get("sold_count", 0)), reverse=True)
    return scored[:limit]


def fetch_categories():
    preferred_order = [
        "Playeras lisas",
        "Anime",
        "Gatos",
        "Urbana",
        "Minimal",
        "Frases",
        "Vintage",
        "Personalizadas",
        "Edicion especial",
    ]
    try:
        existing = set(products_collection().distinct("category"))
    except Exception:
        existing = {item["category"] for item in PRODUCT_SEEDS}
    ordered = [category for category in preferred_order if category in existing]
    ordered.extend(sorted(existing - set(ordered)))
    return ordered


def total_product_count():
    try:
        return products_collection().count_documents({})
    except Exception:
        return len(PRODUCT_SEEDS)


def database_status():
    try:
        get_client().admin.command("ping")
        return {"ok": True, "message": "MongoDB Atlas conectado"}
    except Exception as exc:
        return {"ok": False, "message": f"Sin conexion a MongoDB Atlas: {exc}"}


def fetch_odoo_products():
    return odoo_client.fetch_products()


def map_odoo_product(row, existing=None):
    return odoo_client.map_product(row, existing=existing)


def sync_odoo_products(prune_missing=False):
    return odoo_client.sync_products(products_collection(), prune_missing=prune_missing)


def find_odoo_partner(customer):
    return odoo_client.find_or_create_partner(customer)


def find_odoo_product_id_by_sku(sku):
    return odoo_client.find_product_id_by_sku(sku)


def push_order_to_odoo(order_doc):
    return odoo_client.create_sale_order(order_doc)


def push_saved_order_to_odoo(order_id):
    order = orders_collection().find_one({"_id": order_id})
    if not order:
        return
    if order.get("odoo_sale_order_id"):
        return
    try:
        odoo_result = push_order_to_odoo(order)
    except Exception as exc:
        odoo_result = {"ok": False, "skipped": False, "message": f"No se pudo enviar a Odoo: {exc}"}
    orders_collection().update_one({"_id": order_id}, build_odoo_order_update(odoo_result))


def enqueue_odoo_order_push(order_id):
    worker = threading.Thread(target=push_saved_order_to_odoo, args=(order_id,), daemon=True)
    worker.start()


def build_odoo_order_update(odoo_result):
    update_doc = {"odoo_sync_checked_at": utc_now()}
    unset_doc = {}
    if odoo_result.get("ok"):
        update_doc["odoo_sale_order_id"] = odoo_result["sale_order_id"]
        if odoo_result.get("sale_order_name"):
            update_doc["odoo_sale_order_name"] = odoo_result["sale_order_name"]
        update_doc["odoo_sync_status"] = "synced"
        unset_doc["odoo_sync_error"] = ""
    else:
        update_doc["odoo_sync_status"] = "skipped" if odoo_result.get("skipped") else "failed"
        update_doc["odoo_sync_error"] = odoo_result.get("message") or "Odoo no acepto el pedido."
    mongo_update = {"$set": update_doc}
    if unset_doc:
        mongo_update["$unset"] = unset_doc
    return mongo_update


def sync_seed_products(prune_missing=False):
    collection = products_collection()
    seed_skus = {item["sku"] for item in PRODUCT_SEEDS}

    for item in PRODUCT_SEEDS:
        payload = {**item, "updated_at": utc_now()}
        collection.update_one(
            {"sku": item["sku"]},
            {"$set": payload, "$setOnInsert": {"created_at": utc_now()}},
            upsert=True,
        )

    collection.update_many({"category": "Personalizada"}, {"$set": {"category": "Personalizadas"}})
    collection.update_many({"category": "Basica"}, {"$set": {"category": "Playeras lisas"}})

    # Eliminar productos bloqueados que hayan sido re-insertados por Odoo u otro mecanismo
    if BLOCKED_SKUS:
        collection.delete_many({"sku": {"$in": sorted(BLOCKED_SKUS)}})

    removed_count = 0
    removed_skus = []
    if prune_missing:
        stale_rows = list(collection.find({"sku": {"$nin": sorted(seed_skus)}}, {"_id": 0, "sku": 1}))
        removed_skus = [row["sku"] for row in stale_rows if row.get("sku")]
        if removed_skus:
            result = collection.delete_many({"sku": {"$in": removed_skus}})
            removed_count = result.deleted_count

    return {
        "seed_count": len(PRODUCT_SEEDS),
        "removed_count": removed_count,
        "removed_skus": removed_skus,
        "current_count": collection.count_documents({}),
    }


def ensure_seed_data():
    try:
        users = users_collection()
        sync_seed_products(prune_missing=False)
        if odoo_client.sync_products_on_startup and odoo_enabled():
            sync_odoo_products(prune_missing=False)
        # Limpiar productos bloqueados que Odoo haya re-insertado
        if BLOCKED_SKUS:
            products_collection().delete_many({"sku": {"$in": sorted(BLOCKED_SKUS)}})
        users.update_many(
            {"role": {"$in": ["logistica", "inventario"]}},
            {"$set": {"role": "admin", "updated_at": utc_now()}, "$inc": {"session_version": 1}},
        )
        users.update_many(
            {"session_version": {"$exists": False}},
            {"$set": {"session_version": 1}},
        )
        for user in build_default_users():
            profile_fields = {k: v for k, v in user.items() if k not in {"password_hash", "password_hash_algo"}}
            profile_fields["updated_at"] = utc_now()
            users.update_one(
                {"email": user["email"]},
                {
                    "$set": profile_fields,
                    "$setOnInsert": {
                        "password_hash": user["password_hash"],
                        "password_hash_algo": user["password_hash_algo"],
                        "failed_login_attempts": 0,
                        "locked_until": None,
                        "session_version": 1,
                        "created_at": utc_now(),
                    },
                },
                upsert=True,
            )
        reviews = reviews_collection()
        reviews.create_index([("created_at", -1)])
        reviews.create_index([("rating", -1)])
        for review in REVIEW_SEEDS:
            reviews.update_one(
                {"_id": review["_id"]},
                {
                    "$setOnInsert": {
                        **review,
                        "helpful_by": [],
                        "not_helpful_by": [],
                        "created_at": utc_now(),
                        "updated_at": utc_now(),
                    }
                },
                upsert=True,
            )
    except Exception as exc:
        print(f"No se pudo sembrar la base de datos: {exc}")


def build_timeline(strategy):
    step_two = "Produccion bajo demanda" if strategy in {"pull", "hibrida"} else "Preparacion de pedido"
    return [
        {"label": "Pedido recibido", "detail": "Orden registrada en el SCM.", "completed_at": utc_now().isoformat()},
        {"label": step_two, "detail": "Se valida talla, diseno y abastecimiento.", "completed_at": None},
        {"label": "Empaquetado", "detail": "Se prepara para salida del almacen.", "completed_at": None},
        {"label": "Enviado", "detail": "Se genera guia y rastreo para el cliente.", "completed_at": None},
        {"label": "Entregado", "detail": "Pedido concluido con confirmacion final.", "completed_at": None},
    ]


def next_order_number():
    return f"WTS-{datetime.now().strftime('%Y%m%d')}-{random.randint(1000, 9999)}"


def compute_dashboard():
    process_abandoned_cart_followups()
    products = [serialize_product(doc) for doc in products_collection().find({})]
    orders = list(orders_collection().find({}).sort("created_at", -1))
    users = list(users_collection().find({}))
    analytics_events = list(analytics_collection().find({}))
    cart_snapshots = list(cart_snapshots_collection().find({}))

    total_orders = len(orders)
    total_revenue = sum(order["totals"]["grand_total"] for order in orders)
    avg_ticket = round(total_revenue / total_orders, 2) if total_orders else 0
    custom_orders = sum(1 for order in orders if order["strategy"] in {"pull", "hibrida"})
    inventory_ok = sum(1 for product in products if product["stock"] >= product["safety_stock"])
    inventory_health = round((inventory_ok / len(products)) * 100, 1) if products else 0

    abc_summary = []
    for abc in ["A", "B", "C"]:
        abc_products = [product for product in products if product["abc_class"] == abc]
        abc_summary.append(
            {
                "class_name": abc,
                "count": len(abc_products),
                "strategy_mix": ", ".join(sorted({item["strategy"] for item in abc_products})) or "sin datos",
            }
        )

    top_sellers = sorted(products, key=lambda item: item["sold_count"], reverse=True)[:5]
    max_sales = max((item["sold_count"] for item in top_sellers), default=1)
    for item in top_sellers:
        item["bar_width"] = max(12, round((item["sold_count"] / max_sales) * 100))

    low_stock = [
        product for product in products if product["strategy"] == "push" and product["stock"] <= product["safety_stock"]
    ]

    recent_orders = [serialize_order(order) for order in orders[:6]]
    visitor_sessions = {
        event.get("session_id")
        for event in analytics_events
        if event.get("session_id") and event.get("event_type") in {"page_view", "catalog_view", "home_view", "recommend_view"}
    }
    cart_sessions = {
        event.get("session_id")
        for event in analytics_events
        if event.get("session_id") and event.get("event_type") in {"add_to_cart", "cart_sync", "begin_checkout"}
    }
    cart_sessions.update(
        {
            snapshot.get("session_id")
            for snapshot in cart_snapshots
            if snapshot.get("session_id") and int(snapshot.get("item_count", 0)) > 0
        }
    )
    abandoned_carts = [
        snapshot
        for snapshot in cart_snapshots
        if int(snapshot.get("item_count", 0)) > 0 and not snapshot.get("checked_out_at") and snapshot.get("abandoned_email_sent_at")
    ]
    visitor_count = max(len(visitor_sessions), total_orders * 4 if total_orders else 0)
    cart_count = max(len(cart_sessions), total_orders + len(abandoned_carts))
    conversion_rate = round((total_orders / visitor_count) * 100, 1) if visitor_count else 0
    abandonment_rate = round((len(abandoned_carts) / cart_count) * 100, 1) if cart_count else 0

    push_traffic = 0
    pull_traffic = 0
    for event in analytics_events:
        strategy = str(event.get("strategy", "")).strip().lower()
        if strategy == "push":
            push_traffic += 1
        elif strategy == "pull":
            pull_traffic += 1
    if not push_traffic and not pull_traffic:
        for order in orders:
            for item in order.get("items", []):
                if item.get("strategy") == "pull":
                    pull_traffic += int(item.get("quantity", 1))
                else:
                    push_traffic += int(item.get("quantity", 1))
    traffic_total = max(push_traffic + pull_traffic, 1)
    traffic_mix = {
        "push": round((push_traffic / traffic_total) * 100, 1),
        "pull": round((pull_traffic / traffic_total) * 100, 1),
    }

    customer_order_counts = Counter(normalize_email(order.get("customer", {}).get("email")) for order in orders)
    acquired_customers = len([email for email in customer_order_counts if email])
    repeat_customers = sum(1 for count in customer_order_counts.values() if count > 1)
    retention_rate = round((repeat_customers / acquired_customers) * 100, 1) if acquired_customers else 0
    estimated_marketing_spend = round((visitor_count * 4.5) + (cart_count * 3), 2)
    cpa = round(estimated_marketing_spend / acquired_customers, 2) if acquired_customers else 0
    units_sold = sum(int(item.get("quantity", 1)) for order in orders for item in order.get("items", []))
    current_stock_units = sum(max(int(product.get("stock", 0)), 0) for product in products if product["strategy"] == "push")
    average_stock_units = max(current_stock_units, 1)
    inventory_turnover = round(units_sold / average_stock_units, 2) if units_sold else 0

    customer_profiles = [customer_profile_payload(user) for user in users if normalize_role(user.get("role")) == "customer"]
    anime_fans = sum(1 for profile in customer_profiles if profile.get("anime_affinity"))
    loyalty_active = sum(1 for profile in customer_profiles if profile.get("order_count", 0) >= 2)
    coupons_ready = sum(len(profile.get("available_coupons", [])) for profile in customer_profiles)
    odoo_synced = sum(1 for user in users if user.get("odoo_partner_sync_status") == "synced")

    return {
        "metrics": {
            "total_orders": total_orders,
            "total_revenue": fmt_money(total_revenue),
            "avg_ticket": fmt_money(avg_ticket),
            "custom_orders": custom_orders,
            "inventory_health": inventory_health,
            "conversion_rate": conversion_rate,
            "cpa": fmt_money(cpa),
            "aov": fmt_money(avg_ticket),
            "abandonment_rate": abandonment_rate,
            "retention_rate": retention_rate,
            "inventory_turnover": inventory_turnover,
        },
        "traffic_mix": traffic_mix,
        "crm": {
            "odoo_synced_customers": odoo_synced,
            "customers_with_loyalty": loyalty_active,
            "anime_fans": anime_fans,
            "ready_coupons": coupons_ready,
            "abandoned_cart_cases": len(abandoned_carts),
        },
        "abc_summary": abc_summary,
        "top_sellers": top_sellers,
        "low_stock": low_stock,
        "recent_orders": recent_orders,
    }


def compute_logistics_dashboard():
    orders = [serialize_order(order) for order in orders_collection().find({}).sort("created_at", -1)]
    ready_to_ship = [order for order in orders if order["strategy"] == "push" and order["status"] == "Pedido recibido"]
    in_production = [order for order in orders if order["strategy"] in {"pull", "hibrida"} and order["status"] == "Pedido recibido"]
    shipped = [order for order in orders if order["status"] == "Enviado"]

    alerts = []
    if ready_to_ship:
        alerts.append(f"{len(ready_to_ship)} pedido(s) listos para preparar y embarcar.")
    if in_production:
        alerts.append(f"{len(in_production)} pedido(s) requieren seguimiento con produccion.")
    if not alerts:
        alerts.append("Sin urgencias. La operacion logistica esta estable.")

    return {
        "metrics": {
            "orders_today": len([order for order in orders if order["created_at"][:10] == utc_now().date().isoformat()]),
            "ready_to_ship": len(ready_to_ship),
            "in_production": len(in_production),
            "shipped": len(shipped),
        },
        "alerts": alerts,
        "ready_to_ship": ready_to_ship[:6],
        "in_production": in_production[:6],
        "recent_orders": orders[:8],
    }


def compute_inventory_dashboard():
    products = [serialize_product(doc) for doc in products_collection().find({})]
    low_stock = [product for product in products if product["strategy"] == "push" and product["stock"] <= product["safety_stock"]]
    pull_catalog = [product for product in products if product["strategy"] == "pull"]
    orders = list(orders_collection().find({}))

    materials_alerts = []
    if low_stock:
        materials_alerts.append("Solicitar reabasto de playeras base y etiquetas para SKUs con stock critico.")
    if len(pull_catalog) >= 5:
        materials_alerts.append("Revisar consumo de pelicula DTF, tintas y bases para pedidos personalizados.")
    if not materials_alerts:
        materials_alerts.append("Inventario saludable. Sin compras urgentes de materia prima.")

    category_totals = []
    for category in fetch_categories():
        category_products = [product for product in products if product["category"] == category]
        category_totals.append(
            {
                "category": category,
                "count": len(category_products),
                "stock": sum(product["stock"] for product in category_products),
            }
        )

    abc_policies = []
    abc_labels = {
        "A": ("Alta rotacion", "Stock fijo", "Entrega 2-5 dias"),
        "B": ("Rotacion media", "Stock fijo", "Entrega 2-5 dias"),
        "C": ("Personalizados", "Bajo pedido", "Entrega 7-12 dias"),
    }
    for abc in ["A", "B", "C"]:
        matching = [
            product
            for product in products
            if product["abc_class"] == abc or (abc == "C" and product["strategy"] == "pull")
        ]
        label, stock_model, eta = abc_labels[abc]
        abc_policies.append(
            {
                "class_name": abc,
                "label": label,
                "stock_model": stock_model,
                "delivery_window": eta,
                "count": len(matching),
            }
        )

    units_sold = sum(int(item.get("quantity", 1)) for order in orders for item in order.get("items", []))
    push_units = sum(max(product["stock"], 0) for product in products if product["strategy"] == "push")
    inventory_turnover = round(units_sold / max(push_units, 1), 2) if units_sold else 0

    return {
        "metrics": {
            "total_skus": len(products),
            "low_stock": len(low_stock),
            "pull_products": len(pull_catalog),
            "stock_value": fmt_money(sum(product["price"] * max(product["stock"], 0) for product in products)),
            "inventory_turnover": inventory_turnover,
        },
        "alerts": materials_alerts,
        "products": products,
        "low_stock": low_stock[:8],
        "category_totals": category_totals,
        "abc_policies": abc_policies,
    }


def validate_customer(data):
    required = ["name", "email", "phone", "address", "city", "state", "zip_code"]
    missing = [field for field in required if not str(data.get(field, "")).strip()]
    if missing:
        return False, f"Faltan campos del cliente: {', '.join(missing)}"
    return True, ""


def has_saved_shipping(user):
    return all(str(user.get(field, "")).strip() for field in ["name", "phone", "address", "city", "state", "zip_code"])


def has_saved_payment(user):
    return bool(str(user.get("payment_method", "")).strip() and str(user.get("payment_last4", "")).strip())


def estimate_custom_unit_price(custom_request):
    base_price_default = 400
    fabric_addons = {
        "algodon": 0,
        "mixta": 45,
        "poliester": 70,
    }
    shirt_addons = {
        "clasica": 0,
        "oversize": 70,
        "deportiva": 55,
    }
    placement_addons = {
        "pecho": 0,
        "centro": 40,
        "espalda": 70,
    }
    base_sku = str(custom_request.get("base_sku", "")).strip()
    base_price = float(custom_request.get("base_price") or base_price_default)
    fabric = str(custom_request.get("fabric", "algodon")).strip().lower()
    shirt_type = str(custom_request.get("shirt_type", "clasica")).strip().lower()
    placement = str(custom_request.get("placement", "centro")).strip().lower()
    return (
        (base_price if base_price > 0 else base_price_default)
        + fabric_addons.get(fabric, fabric_addons["algodon"])
        + shirt_addons.get(shirt_type, 0)
        + placement_addons.get(placement, placement_addons["centro"])
    )


def build_order_from_payload(payload):
    customer = payload.get("customer", {})
    valid, error = validate_customer(customer)
    if not valid:
        raise ValueError(error)

    raw_items = [item for item in payload.get("items", []) if item.get("product_id")]
    custom_requests = payload.get("custom_requests") or []
    legacy_custom_request = payload.get("custom_request")
    if legacy_custom_request:
        custom_requests.append(legacy_custom_request)
    custom_requests = [request for request in custom_requests if str(request.get("design_title", "")).strip()]
    if not raw_items and not custom_requests:
        raise ValueError("Debes enviar productos del carrito o una solicitud personalizada.")

    object_ids = []
    for item in raw_items:
        try:
            object_ids.append(ObjectId(item["product_id"]))
        except Exception as exc:
            raise ValueError(f"Producto invalido: {item.get('product_id')}") from exc

    product_docs = {str(doc["_id"]): doc for doc in products_collection().find({"_id": {"$in": object_ids}})}
    if len(product_docs) != len(set(str(item_id) for item_id in object_ids)):
        raise ValueError("Hay productos del carrito que ya no existen en la base de datos.")

    order_items = []
    total = 0
    strategies = set()

    for item in raw_items:
        product = product_docs[item["product_id"]]
        quantity = int(item.get("quantity", 1))
        size = str(item.get("size", "M")).strip() or "M"
        if quantity <= 0:
            raise ValueError("La cantidad debe ser mayor a cero.")

        if product["strategy"] == "push" and product["stock"] < quantity:
            raise ValueError(f"Stock insuficiente para {product['name']}.")

        subtotal = product["price"] * quantity
        total += subtotal
        strategies.add(product["strategy"])

        order_items.append(
            {
                "product_id": str(product["_id"]),
                "sku": product["sku"],
                "name": product["name"],
                "strategy": product["strategy"],
                "abc_class": product["abc_class"],
                "size": size,
                "quantity": quantity,
                "unit_price": product["price"],
                "subtotal": subtotal,
                "image": product.get("image"),
            }
        )

    for custom_request in custom_requests:
        quantity = int(custom_request.get("quantity", 1))
        if quantity <= 0:
            raise ValueError("La cantidad personalizada debe ser mayor a cero.")
        unit_price = estimate_custom_unit_price(custom_request)
        subtotal = unit_price * quantity
        total += subtotal
        strategies.add("pull")
        base_note = str(custom_request.get("base_sku") or "").strip().upper()
        base_product = find_product_by_sku(base_note)
        base_name = str(custom_request.get("base_name") or (base_product.get("name") if base_product else "")).strip()
        base_image = str(custom_request.get("base_image") or (base_product.get("image") if base_product else "")).strip()
        preview_image = str(custom_request.get("preview_image") or base_image).strip()
        design_title = str(custom_request["design_title"]).strip()
        item_name = f"Personalizacion: {design_title}"
        if base_name and base_name.lower() not in design_title.lower():
            item_name = f"{item_name} sobre {base_name}"
        order_items.append(
            {
                "product_id": None,
                "sku": "CUSTOM-DTF",
                "name": item_name,
                "strategy": "pull",
                "abc_class": "C",
                "size": custom_request.get("size", "M"),
                "quantity": quantity,
                "unit_price": unit_price,
                "subtotal": subtotal,
                "image": preview_image,
                "base_sku": base_note,
                "base_name": base_name,
                "base_image": base_image,
                "notes": "\n".join(
                    part
                    for part in [
                        custom_request.get("notes", ""),
                        f"Base seleccionada: {base_note} - {base_name}" if base_note else "",
                    ]
                    if part
                ),
                "reference_url": custom_request.get("reference_url", ""),
                "color": custom_request.get("color", ""),
                "fabric": custom_request.get("fabric", "algodon"),
                "shirt_type": custom_request.get("shirt_type", "clasica"),
                "placement": custom_request.get("placement", "centro"),
                "print_scale": float(custom_request.get("print_scale") or 100),
                "print_offset_x": int(custom_request.get("print_offset_x") or 0),
                "print_offset_y": int(custom_request.get("print_offset_y") or 0),
            }
        )

    strategy = "hibrida" if len(strategies) > 1 else (next(iter(strategies)) if strategies else "push")
    
    coupon_code = payload.get("coupon_code", "")
    discount = 0
    if coupon_code:
        # Aplicacion simplificada de descuento 5% o similar
        discount = total * 0.05

    shipping = 0 if total >= 999 else 99
    grand_total = total - discount + shipping
    eta_days = 5 if strategy in {"pull", "hibrida"} else 2
    payment_payload = payload.get("payment", {}) or {}
    payment_method = str(payment_payload.get("method", "card_demo")).strip().lower()
    card_number = normalize_phone(payment_payload.get("card_number", ""))
    paypal_email = normalize_email(payment_payload.get("paypal_email", ""))
    payment_brand = str(payment_payload.get("brand", "")).strip().lower()
    use_saved_card = bool(payment_payload.get("use_saved_card", False))
    
    if use_saved_card:
        user = current_user()
        if user and user.get("payment_last4"):
            payment_brand = user.get("payment_brand", "") or "card"
            card_last4 = user.get("payment_last4", "")
            payment_method = user.get("payment_method", "card_demo")
        else:
            raise ValueError("No se encontro tarjeta guardada.")
    else:
        if payment_method == "paypal_demo":
            payment_brand = "paypal"
        elif not payment_brand and card_number:
            payment_brand = detect_card_brand(card_number)
        card_last4 = str(payment_payload.get("card_last4") or card_number)[-4:] if card_number else ""

    order_doc = {
        "order_number": next_order_number(),
        "status": "Pedido recibido",
        "strategy": strategy,
        "customer": customer,
        "items": order_items,
        "totals": {"subtotal": total, "discount": discount, "shipping": shipping, "grand_total": grand_total},
        "tracking_code": None,
        "timeline": build_timeline(strategy),
        "notes": payload.get("notes", ""),
        "payment": {
            "method": payment_method or "card_demo",
            "status": "Autorizado demo",
            "brand": payment_brand,
            "card_last4": card_last4,
            "paypal_email": paypal_email,
        },
        "created_at": utc_now(),
        "ship_eta": utc_now() + timedelta(days=eta_days),
    }
    return order_doc, product_docs, raw_items


def order_belongs_to_current_user(order):
    user = current_user()
    if not user:
        return False
    if user["role"] == "admin":
        return True
    return normalize_email(order.get("customer", {}).get("email")) == normalize_email(user["email"])


def append_timeline_status(order, status, detail):
    timeline = order.get("timeline", [])
    matched = False
    for step in timeline:
        if str(step.get("label", "")).strip().lower() == status.lower():
            step["completed_at"] = utc_now().isoformat()
            step["detail"] = detail
            matched = True
            break
    if not matched:
        timeline.append({"label": status, "detail": detail, "completed_at": utc_now().isoformat()})
    return timeline


def restore_cancelled_stock(order):
    for item in order.get("items", []):
        product_id = item.get("product_id")
        if item.get("strategy") == "push" and product_id:
            try:
                products_collection().update_one(
                    {"_id": ObjectId(product_id)},
                    {"$inc": {"stock": int(item.get("quantity", 1))}},
                )
            except Exception:
                continue


@app.route("/api/auth/me", methods=["GET"])
def api_auth_me():
    user = current_user()
    return jsonify({"ok": True, "user": api_user_payload(user)})


@app.route("/api/auth/login", methods=["POST"])
def api_auth_login():
    data = request.get_json(silent=True) or {}
    identifier = str(data.get("email", "")).strip()
    if is_rate_limited(rate_limit_key("login", identifier), LOGIN_RATE_LIMIT_MAX):
        return jsonify({"ok": False, "error": "Demasiados intentos. Espera unos minutos antes de volver a intentar."}), 429
    email = normalize_email(identifier)
    phone = normalize_phone(identifier)
    password = str(data.get("password", ""))
    user = users_collection().find_one({"email": email})
    if not user and phone:
        user = users_collection().find_one({"phone": phone})
    if not user:
        return jsonify({"ok": False, "error": "Correo o contrasena incorrectos."}), 401
    if is_user_locked(user):
        minutes = remaining_lock_minutes(user)
        return (
            jsonify(
                {
                    "ok": False,
                    "error": f"Cuenta bloqueada temporalmente. Intenta de nuevo en {minutes} minuto(s).",
                    "retry_after_minutes": minutes,
                }
            ),
            423,
        )
    if not verify_password(user, password):
        attempts = register_failed_login(user)
        if attempts >= 5:
            return jsonify({"ok": False, "error": "Demasiados intentos fallidos. La cuenta se bloqueo por 10 minutos.", "remaining_attempts": 0}), 401
        return jsonify({"ok": False, "error": f"Correo o contrasena incorrectos. Intento {attempts} de 5.", "remaining_attempts": max(0, 5 - attempts)}), 401

    clear_login_failures(user)
    user["phone"] = user.get("phone", "")
    set_user_session(user)
    return jsonify({"ok": True, "user": api_user_payload(current_user())})


@app.route("/api/auth/register", methods=["POST"])
def api_auth_register():
    data = request.get_json(silent=True) or {}
    name = str(data.get("name", "")).strip()
    email = normalize_email(data.get("email", ""))
    if is_rate_limited(rate_limit_key("register", email), RESET_RATE_LIMIT_MAX):
        return jsonify({"ok": False, "error": "Demasiadas solicitudes. Espera unos minutos antes de volver a intentar."}), 429
    phone = normalize_phone(data.get("phone", ""))
    password = str(data.get("password", ""))
    confirm_password = str(data.get("confirm_password", ""))
    accepted_terms = bool(data.get("accepted_terms"))

    errors = validate_registration_payload(name, email, phone, password, confirm_password, accepted_terms)
    if users_collection().find_one({"email": email}):
        errors.append("Ese correo ya existe.")
    if errors:
        return jsonify({"ok": False, "error": " ".join(errors)}), 400

    new_user = {
        "email": email,
        "name": name,
        "phone": phone,
        "role": "customer",
        "password_hash": hash_password(password),
        "password_hash_algo": PASSWORD_HASH_METHOD,
        "failed_login_attempts": 0,
        "locked_until": None,
        "session_version": 1,
        "password_changed_at": utc_now(),
        "created_at": utc_now(),
        "updated_at": utc_now(),
        "last_login_at": utc_now(),
        "coupons": [],
        "payment_brand": "",
        "paypal_email": "",
        "odoo_partner_sync_status": "pending",
    }
    result = users_collection().insert_one(new_user)
    created_user = users_collection().find_one({"_id": result.inserted_id})
    sync_user_to_odoo(created_user)
    created_user = users_collection().find_one({"_id": result.inserted_id}) or created_user
    set_user_session(created_user)
    return jsonify({"ok": True, "user": api_user_payload(current_user())}), 201


@app.route("/api/auth/logout", methods=["POST"])
def api_auth_logout():
    session.clear()
    return jsonify({"ok": True})


@app.route("/api/profile", methods=["PATCH"])
@login_required
def api_update_profile():
    user = current_user()
    payload = request.get_json(silent=True) or {}
    update = {}

    name = str(payload.get("name", user.get("name", ""))).strip()
    phone = normalize_phone(payload.get("phone", user.get("phone", "")))
    address = str(payload.get("address", user.get("address", ""))).strip()
    city = str(payload.get("city", user.get("city", ""))).strip()
    state = str(payload.get("state", user.get("state", ""))).strip()
    zip_code = str(payload.get("zip_code", user.get("zip_code", ""))).strip()

    if len(name) < 2:
        return jsonify({"ok": False, "error": "El nombre debe tener al menos 2 caracteres."}), 400
    if phone and (len(phone) < 10 or len(phone) > 15):
        return jsonify({"ok": False, "error": "Ingresa un telefono valido de 10 a 15 digitos."}), 400

    update.update(
        {
            "name": name,
            "phone": phone,
            "address": address,
            "city": city,
            "state": state,
            "zip_code": zip_code,
            "updated_at": utc_now(),
        }
    )

    payment = payload.get("payment") or {}
    if payment.get("clear"):
        update.update(
            {
                "payment_method": "",
                "payment_last4": "",
                "payment_card_name": "",
                "payment_exp": "",
                "payment_brand": "",
                "paypal_email": "",
            }
        )
    else:
        payment_method = str(payment.get("method", "")).strip().lower()
        card_number = normalize_phone(payment.get("card_number", ""))
        card_name = str(payment.get("card_name", "")).strip()
        card_exp = str(payment.get("card_exp", "")).strip()
        paypal_email = normalize_email(payment.get("paypal_email", ""))
        if payment_method == "paypal_demo":
            if not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", paypal_email):
                return jsonify({"ok": False, "error": "Ingresa un correo valido para PayPal demo."}), 400
            update["payment_method"] = "paypal_demo"
            update["paypal_email"] = paypal_email
            update["payment_last4"] = ""
            update["payment_brand"] = "paypal"
            update["payment_card_name"] = ""
            update["payment_exp"] = ""
        elif card_number:
            if len(card_number) < 15 or len(card_number) > 19:
                return jsonify({"ok": False, "error": "La tarjeta demo debe tener entre 15 y 19 digitos."}), 400
            update["payment_method"] = payment_method or "card_demo"
            update["payment_last4"] = card_number[-4:]
            update["payment_brand"] = detect_card_brand(card_number)
            update["paypal_email"] = ""
        if card_name:
            update["payment_card_name"] = card_name
        if card_exp:
            if not re.match(r"^(0[1-9]|1[0-2])/[0-9]{2}$", card_exp):
                return jsonify({"ok": False, "error": "La expiracion debe usar formato MM/AA."}), 400
            update["payment_exp"] = card_exp

    users_collection().update_one({"email": user["email"]}, {"$set": update})
    updated = users_collection().find_one({"email": user["email"]})
    sync_user_to_odoo(updated)
    updated = users_collection().find_one({"email": user["email"]}) or updated
    set_user_session(updated)
    return jsonify({"ok": True, "user": api_user_payload(current_user())})


@app.route("/api/customer/cart/snapshot", methods=["POST"])
@login_required
def api_customer_cart_snapshot():
    user = current_user()
    payload = request.get_json(silent=True) or {}
    session_id = str(payload.get("session_id", "")).strip()
    items = payload.get("items") or []
    item_count = sum(max(int(item.get("quantity", 1)), 1) for item in items) if items else 0
    total = round(sum(float(item.get("unitPrice", 0)) * max(int(item.get("quantity", 1)), 1) for item in items), 2)
    snapshot = {
        "email": normalize_email(user["email"]),
        "session_id": session_id,
        "items": [
            {
                "product_name": str(item.get("productName", "")).strip(),
                "product_sku": str(item.get("productSku", "")).strip().upper(),
                "quantity": max(int(item.get("quantity", 1)), 1),
                "strategy": "pull" if item.get("isMadeToOrder") else "push",
            }
            for item in items
        ],
        "item_count": item_count,
        "total": total,
        "checked_out_at": None,
        "abandoned_email_sent_at": None,
        "updated_at": utc_now(),
        "last_active_at": utc_now(),
    }
    cart_snapshots_collection().update_one(
        {"email": normalize_email(user["email"])},
        {"$set": snapshot, "$setOnInsert": {"created_at": utc_now()}},
        upsert=True,
    )
    
    # CRM: Ofertar cupón flash al indagar/agregar al carrito
    if total >= 1000 or item_count >= 3:
        existing_boost = any(
            c.get("origin") == "cart_boost" and not c.get("used_at") and (c.get("expires_at") and datetime.fromisoformat(str(c["expires_at"]).replace("Z", "+00:00")) > utc_now() or not c.get("expires_at"))
            for c in user.get("available_coupons", [])
        )
        if not existing_boost:
            coupon = {
                "code": build_coupon_code("BOOST"),
                "kind": "discount",
                "value": 5,
                "label": "Cupón Flash",
                "description": "Descuento del 5% por tu gran selección. ¡Aprovéchalo hoy!",
                "origin": "cart_boost",
                "created_at": utc_now(),
                "expires_at": utc_now() + timedelta(hours=24),
                "used_at": None,
            }
            add_coupon_to_user(user["email"], coupon)

    track_analytics_event(
        "cart_sync",
        session_id=session_id,
        user_email=user["email"],
        strategy="pull" if any(item.get("isMadeToOrder") for item in items) else "push",
        meta={"item_count": item_count, "total": total},
    )
    return jsonify({"ok": True})


@app.route("/api/auth/password-reset/request", methods=["POST"])
def api_password_reset_request():
    data = request.get_json(silent=True) or {}
    email = normalize_email(data.get("email", ""))
    if is_rate_limited(rate_limit_key("password-reset-request", email), RESET_RATE_LIMIT_MAX):
        return jsonify({"ok": False, "error": "Demasiadas solicitudes. Espera unos minutos antes de volver a intentar."}), 429

    response = {
        "ok": True,
        "message": "Si el correo existe, se genero una liga de recuperacion local.",
    }
    if LOCAL_PASSWORD_RESET_SHOW_LINK:
        response["delivery"] = "local_outbox"
        response["local_outbox"] = ".tmp/password-reset-links.log"
        response["expires_in_minutes"] = PASSWORD_RESET_TOKEN_MINUTES
    if not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", email):
        return jsonify(response)

    user = users_collection().find_one({"email": email})
    if not user:
        return jsonify(response)

    token = secrets.token_urlsafe(32)
    expires_at = utc_now() + timedelta(minutes=PASSWORD_RESET_TOKEN_MINUTES)
    users_collection().update_one(
        {"_id": user["_id"]},
        {
            "$set": {
                "password_reset_token_hash": hash_reset_token(token),
                "password_reset_requested_at": utc_now(),
                "password_reset_expires_at": expires_at,
                "password_reset_used_at": None,
                "updated_at": utc_now(),
            }
        },
    )

    if LOCAL_PASSWORD_RESET_SHOW_LINK:
        reset_url = build_app_url(f"/reset-password?token={token}")
        record_local_password_reset_link(email, reset_url)
        response["reset_url"] = reset_url
    return jsonify(response)


@app.route("/api/auth/password-reset/confirm", methods=["POST"])
def api_password_reset_confirm():
    data = request.get_json(silent=True) or {}
    token = str(data.get("token", "")).strip()
    password = str(data.get("password", ""))
    confirm_password = str(data.get("confirm_password", ""))
    if is_rate_limited(rate_limit_key("password-reset-confirm", token[:12]), RESET_RATE_LIMIT_MAX):
        return jsonify({"ok": False, "error": "Demasiados intentos. Solicita una nueva liga en unos minutos."}), 429

    errors = validate_password_strength(password, confirm_password)
    if not token:
        errors.append("La liga de recuperacion no es valida.")
    if errors:
        return jsonify({"ok": False, "error": " ".join(errors)}), 400

    token_hash = hash_reset_token(token)
    user = users_collection().find_one({"password_reset_token_hash": token_hash})
    if not user:
        return jsonify({"ok": False, "error": "La liga de recuperacion no es valida o ya fue usada."}), 400

    expires_at = as_utc(user.get("password_reset_expires_at"))
    if not expires_at or expires_at <= utc_now() or user.get("password_reset_used_at"):
        return jsonify({"ok": False, "error": "La liga de recuperacion expiro. Solicita una nueva."}), 400

    users_collection().update_one(
        {"_id": user["_id"]},
        {
            "$set": {
                "password_hash": hash_password(password),
                "password_hash_algo": PASSWORD_HASH_METHOD,
                "failed_login_attempts": 0,
                "locked_until": None,
                "password_reset_used_at": utc_now(),
                "password_changed_at": utc_now(),
                "updated_at": utc_now(),
            },
            "$inc": {"session_version": 1},
            "$unset": {
                "password_reset_token_hash": "",
                "password_reset_expires_at": "",
            },
        },
    )
    session.clear()
    return jsonify({"ok": True, "message": "Contrasena actualizada. Ya puedes iniciar sesion."})


@app.route("/api/customer/orders", methods=["GET"])
@login_required
def api_customer_orders():
    user = current_user()
    order_filter = request.args.get("filter", "active")
    if order_filter not in {"active", "completed", "all"}:
        order_filter = "active"
    orders = fetch_customer_orders(user["email"], order_filter)
    return jsonify({"ok": True, "orders": orders})


@app.route("/api/staff/orders", methods=["GET"])
@role_required("admin")
def api_staff_orders():
    limit = min(int(request.args.get("limit", 100)), 500)
    rows = list(orders_collection().find({}).sort("created_at", -1).limit(limit))
    return jsonify({"ok": True, "orders": [serialize_order(r) for r in rows]})


@app.route("/login", methods=["GET", "POST"])
def login():
    """Compatibilidad: la interfaz vive en el SPA (/auth)."""
    return redirect("/auth")


@app.route("/registro", methods=["GET", "POST"])
def register():
    return redirect("/auth")


@app.route("/recuperar-password", methods=["GET", "POST"])
def recover_password():
    return redirect("/auth")


@app.route("/auth/google")
def google_auth():
    if request.args.get("demo") == "1":
        email = "cliente.google.demo@gmail.com"
        user = users_collection().find_one({"email": email})
        if not user:
            user = {
                "email": email,
                "name": "Cliente Google Demo",
                "phone": "5512345678",
                "role": "customer",
                "provider": "google_demo",
                "oauth_enabled": True,
                "verified_email": True,
                "password_hash": hash_password("GoogleDemo123!"),
                "password_hash_algo": PASSWORD_HASH_METHOD,
                "failed_login_attempts": 0,
                "locked_until": None,
                "session_version": 1,
                "password_changed_at": utc_now(),
                "created_at": utc_now(),
                "updated_at": utc_now(),
                "last_login_at": utc_now(),
                "coupons": [],
                "payment_brand": "",
                "paypal_email": "",
                "odoo_partner_sync_status": "pending",
            }
            result = users_collection().insert_one(user)
            user = users_collection().find_one({"_id": result.inserted_id}) or user
        else:
            users_collection().update_one(
                {"_id": user["_id"]},
                {
                    "$set": {
                        "provider": "google_demo",
                        "oauth_enabled": True,
                        "verified_email": True,
                        "last_login_at": utc_now(),
                        "updated_at": utc_now(),
                    }
                },
            )
            user["provider"] = "google_demo"
            user["oauth_enabled"] = True
            user["verified_email"] = True
            user = users_collection().find_one({"_id": user["_id"]}) or user
        sync_user_to_odoo(user)
        user = users_collection().find_one({"email": email}) or user
        set_user_session(user)
        return redirect("/")

    return render_template("google_auth.html", db_status=database_status())


@app.route("/auth/apple")
def apple_auth():
    if request.args.get("demo") == "1":
        email = "cliente.apple.demo@icloud.com"
        user = users_collection().find_one({"email": email})
        if not user:
            user = {
                "email": email,
                "name": "Cliente Apple Demo",
                "phone": "5587654321",
                "role": "customer",
                "provider": "apple_demo",
                "oauth_enabled": True,
                "verified_email": True,
                "password_hash": hash_password("AppleDemo123!"),
                "password_hash_algo": PASSWORD_HASH_METHOD,
                "failed_login_attempts": 0,
                "locked_until": None,
                "session_version": 1,
                "password_changed_at": utc_now(),
                "created_at": utc_now(),
                "updated_at": utc_now(),
                "last_login_at": utc_now(),
                "coupons": [],
                "payment_brand": "",
                "paypal_email": "",
                "odoo_partner_sync_status": "pending",
            }
            result = users_collection().insert_one(user)
            user = users_collection().find_one({"_id": result.inserted_id}) or user
        else:
            users_collection().update_one(
                {"_id": user["_id"]},
                {
                    "$set": {
                        "provider": "apple_demo",
                        "oauth_enabled": True,
                        "verified_email": True,
                        "last_login_at": utc_now(),
                        "updated_at": utc_now(),
                    }
                },
            )
            user = users_collection().find_one({"_id": user["_id"]}) or user
        sync_user_to_odoo(user)
        user = users_collection().find_one({"email": email}) or user
        set_user_session(user)
        return redirect("/")

    return redirect("/auth")


@app.route("/logout")
def logout():
    session.clear()
    return redirect("/")


@app.route("/perfil", methods=["GET", "POST"])
@login_required
def perfil():
    return redirect("/profile")


@app.route("/catalogo")
def catalogo():
    return redirect("/catalog")


@app.route("/catalogo-completo")
def catalogo_completo():
    categoria = request.args.get("categoria", "")
    if categoria:
        return redirect(f"/catalog?categoria={categoria}")
    return redirect("/catalog")


@app.route("/personaliza")
def personaliza():
    return redirect("/customize")


@app.route("/recomendador")
def recomendador():
    return redirect("/recommend")


@app.route("/aviso-privacidad")
def aviso_privacidad():
    return redirect("/legal#privacidad")


@app.route("/terminos-condiciones")
def terminos_condiciones():
    return redirect("/legal#terminos")


@app.route("/checkout/continuar")
def checkout_continuar():
    if not current_user():
        return redirect("/auth")
    return redirect("/checkout")


@app.route("/checkout/envio", methods=["GET", "POST"])
@login_required
def checkout_envio():
    return redirect("/checkout")


@app.route("/checkout/pago", methods=["GET", "POST"])
@login_required
def checkout_pago():
    return redirect("/checkout")


@app.route("/checkout/revisar")
@login_required
def checkout_revisar():
    return redirect("/checkout")


@app.route("/seguimiento")
def seguimiento():
    return redirect("/orders")


@app.route("/checkout/confirmacion/<order_number>")
@login_required
def checkout_confirmacion(order_number):
    on = order_number.upper()
    return redirect(f"/orders/{on}")


@app.route("/panel")
@role_required("admin")
def panel():
    return redirect("/admin")


@app.route("/api/products")
def api_products():
    strategy = request.args.get("strategy")
    category = request.args.get("category")
    return jsonify(fetch_products(strategy=strategy, category=category))


@app.route("/api/analytics/event", methods=["POST"])
def api_analytics_event():
    payload = request.get_json(silent=True) or {}
    event_type = str(payload.get("event_type", "")).strip().lower()
    if not event_type:
        return jsonify({"ok": False, "error": "Falta el tipo de evento."}), 400
    viewer = current_user()
    track_analytics_event(
        event_type,
        session_id=str(payload.get("session_id", "")).strip(),
        user_email=viewer["email"] if viewer else str(payload.get("email", "")).strip(),
        product_sku=str(payload.get("product_sku", "")).strip(),
        strategy=str(payload.get("strategy", "")).strip(),
        meta=payload.get("meta") or {},
    )
    return jsonify({"ok": True})


def review_sort_value(review, sort_key):
    created_at = review.get("created_at")
    created_value = created_at.timestamp() if isinstance(created_at, datetime) else 0
    helpful_count = len(review.get("helpful_by", []))
    rating = int(review.get("rating", 0))
    if sort_key == "critical":
        return (rating, -helpful_count, -created_value)
    if sort_key == "helpful":
        return (-helpful_count, -rating, -created_value)
    return (-rating, -helpful_count, -created_value)


def find_review(review_id):
    candidates = [review_id]
    if ObjectId.is_valid(review_id):
        candidates.append(ObjectId(review_id))
    return reviews_collection().find_one({"_id": {"$in": candidates}})


@app.route("/api/reviews")
def api_reviews():
    sort_key = request.args.get("sort", "positive")
    if sort_key not in {"positive", "critical", "helpful"}:
        sort_key = "positive"
    viewer = current_user()
    viewer_email = viewer["email"] if viewer else None
    rows = sorted(list(reviews_collection().find({})), key=lambda review: review_sort_value(review, sort_key))
    return jsonify({"ok": True, "reviews": [serialize_review(row, viewer_email) for row in rows]})


@app.route("/api/reviews", methods=["POST"])
@login_required
def api_create_review():
    user = current_user()
    payload = request.get_json(silent=True) or {}
    try:
        rating = int(payload.get("rating", 0))
    except (TypeError, ValueError):
        rating = 0
    content = re.sub(r"\s+", " ", str(payload.get("content", "")).strip())

    if rating < 1 or rating > 5:
        return jsonify({"ok": False, "error": "Selecciona una calificacion de 1 a 5 estrellas."}), 400
    if len(content) < 12:
        return jsonify({"ok": False, "error": "Escribe una resena un poco mas completa."}), 400
    if len(content) > 600:
        return jsonify({"ok": False, "error": "La resena debe tener maximo 600 caracteres."}), 400

    email = normalize_email(user["email"])
    verified = orders_collection().count_documents({"customer.email": email}) > 0
    review_doc = {
        "author": user.get("name") or "Cliente",
        "email": email,
        "rating": rating,
        "content": content,
        "verified": verified,
        "helpful_by": [],
        "not_helpful_by": [],
        "created_at": utc_now(),
        "updated_at": utc_now(),
    }
    result = reviews_collection().insert_one(review_doc)
    created = reviews_collection().find_one({"_id": result.inserted_id})
    return jsonify({"ok": True, "review": serialize_review(created, email)}), 201


@app.route("/api/reviews/<review_id>/vote", methods=["POST"])
@login_required
def api_vote_review(review_id):
    user = current_user()
    payload = request.get_json(silent=True) or {}
    vote = str(payload.get("vote", "")).strip()
    if vote not in {"helpful", "not_helpful"}:
        return jsonify({"ok": False, "error": "Voto invalido."}), 400

    review = find_review(review_id)
    if not review:
        return jsonify({"ok": False, "error": "Resena no encontrada."}), 404

    email = normalize_email(user["email"])
    helpful_by = {normalize_email(item) for item in review.get("helpful_by", [])}
    not_helpful_by = {normalize_email(item) for item in review.get("not_helpful_by", [])}
    if vote == "helpful" and email in helpful_by:
        update = {"$pull": {"helpful_by": email}, "$set": {"updated_at": utc_now()}}
    elif vote == "not_helpful" and email in not_helpful_by:
        update = {"$pull": {"not_helpful_by": email}, "$set": {"updated_at": utc_now()}}
    elif vote == "helpful":
        update = {
            "$addToSet": {"helpful_by": email},
            "$pull": {"not_helpful_by": email},
            "$set": {"updated_at": utc_now()},
        }
    else:
        update = {
            "$addToSet": {"not_helpful_by": email},
            "$pull": {"helpful_by": email},
            "$set": {"updated_at": utc_now()},
        }

    reviews_collection().update_one({"_id": review["_id"]}, update)
    updated = reviews_collection().find_one({"_id": review["_id"]})
    return jsonify({"ok": True, "review": serialize_review(updated, email)})


@app.route("/api/recommendations/outfit", methods=["POST"])
def api_outfit_recommendations():
    payload = request.get_json(silent=True) or {}
    if not any(str(payload.get(field, "")).strip() for field in ["style", "color", "occasion", "vibe", "description"]):
        return jsonify({"ok": False, "error": "Cuéntanos al menos un detalle del outfit."}), 400
    viewer = current_user()
    if viewer:
        profile = customer_profile_payload(viewer)
        payload.setdefault("preferred_category", profile.get("preferred_category", ""))
        payload.setdefault("anime_affinity", profile.get("anime_affinity", False))
    recommendations = recommend_outfit_products(payload, limit=3)
    return jsonify({"ok": True, "recommendations": recommendations})


@app.route("/api/orders", methods=["POST"])
@login_required
def create_order():
    try:
        payload = request.get_json(force=True)
        order_doc, product_docs, raw_items = build_order_from_payload(payload)
        session_id = str(payload.get("session_id", "")).strip()

        for item in raw_items:
            product = product_docs[item["product_id"]]
            quantity = int(item.get("quantity", 1))
            update = {"$inc": {"sold_count": quantity}}
            if product["strategy"] == "push":
                update["$inc"]["stock"] = -quantity
            products_collection().update_one({"_id": product["_id"]}, update)

        odoo_result = {
            "ok": False,
            "skipped": False,
            "pending": True,
            "message": "Pedido guardado en MongoDB. Sincronizacion con Odoo en segundo plano.",
        }
        order_doc["odoo_sync_status"] = "pending"
        order_doc["odoo_sync_checked_at"] = utc_now()

        result = orders_collection().insert_one(order_doc)
        cart_snapshots_collection().update_many(
            {"email": normalize_email(order_doc["customer"]["email"])},
            {"$set": {"checked_out_at": utc_now(), "updated_at": utc_now()}},
        )
        buyer = users_collection().find_one({"email": normalize_email(order_doc["customer"]["email"])})
        if buyer:
            sync_user_to_odoo(buyer)
        track_analytics_event(
            "order_created",
            session_id=session_id,
            user_email=order_doc["customer"]["email"],
            strategy=order_doc.get("strategy", ""),
            meta={"order_number": order_doc["order_number"], "grand_total": order_doc["totals"]["grand_total"]},
        )
        enqueue_odoo_order_push(result.inserted_id)
        created = orders_collection().find_one({"_id": result.inserted_id})
        return jsonify({"ok": True, "order": serialize_order(created), "odoo": odoo_result}), 201
    except ValueError as exc:
        return jsonify({"ok": False, "error": str(exc)}), 400
    except PyMongoError as exc:
        return jsonify({"ok": False, "error": f"Error de base de datos: {exc}"}), 500
    except Exception as exc:
        return jsonify({"ok": False, "error": f"Error inesperado: {exc}"}), 500


@app.route("/api/orders/<order_number>")
@login_required
def get_order(order_number):
    order = orders_collection().find_one({"order_number": order_number.upper()})
    if not order:
        return jsonify({"ok": False, "error": "Pedido no encontrado."}), 404
    if not order_belongs_to_current_user(order):
        return jsonify({"ok": False, "error": "No tienes permiso para consultar este pedido."}), 403
    return jsonify({"ok": True, "order": serialize_order(order)})


@app.route("/api/orders/<order_number>/cancel", methods=["POST"])
@login_required
def cancel_order(order_number):
    order = orders_collection().find_one({"order_number": order_number.upper()})
    if not order:
        return jsonify({"ok": False, "error": "Pedido no encontrado."}), 404
    if not order_belongs_to_current_user(order):
        return jsonify({"ok": False, "error": "No tienes permiso para cancelar este pedido."}), 403

    serialized = serialize_order(order)
    if not serialized["actions"]["can_cancel"]:
        return jsonify({"ok": False, "error": "Este pedido ya no se puede cancelar desde la tienda."}), 400

    restore_cancelled_stock(order)
    timeline = append_timeline_status(order, "Cancelado", "Cancelacion solicitada desde la cuenta del cliente.")
    orders_collection().update_one(
        {"_id": order["_id"]},
        {
            "$set": {
                "status": "Cancelado",
                "timeline": timeline,
                "cancelled_at": utc_now(),
                "cancelled_by": current_user()["email"],
            }
        },
    )
    updated = orders_collection().find_one({"_id": order["_id"]})
    return jsonify({"ok": True, "order": serialize_order(updated), "message": "Pedido cancelado."})


@app.route("/api/orders/<order_number>/return", methods=["POST"])
@login_required
def request_return(order_number):
    order = orders_collection().find_one({"order_number": order_number.upper()})
    if not order:
        return jsonify({"ok": False, "error": "Pedido no encontrado."}), 404
    if not order_belongs_to_current_user(order):
        return jsonify({"ok": False, "error": "No tienes permiso para solicitar devolucion de este pedido."}), 403

    serialized = serialize_order(order)
    if not serialized["actions"]["can_return"]:
        return jsonify({"ok": False, "error": "Solo puedes solicitar devolucion cuando el pedido esta entregado."}), 400

    timeline = append_timeline_status(order, "Devolucion solicitada", "El cliente solicito revision para devolucion.")
    orders_collection().update_one(
        {"_id": order["_id"]},
        {
            "$set": {
                "status": "Devolucion solicitada",
                "timeline": timeline,
                "return_requested_at": utc_now(),
                "return_requested_by": current_user()["email"],
            }
        },
    )
    updated = orders_collection().find_one({"_id": order["_id"]})
    return jsonify({"ok": True, "order": serialize_order(updated), "message": "Solicitud de devolucion registrada."})


@app.route("/api/dashboard")
@role_required("admin")
def dashboard():
    try:
        return jsonify({"ok": True, "dashboard": compute_dashboard()})
    except Exception as exc:
        return jsonify({"ok": False, "error": str(exc)}), 500


@app.route("/api/admin/users")
@role_required("admin")
def admin_users():
    rows = list(users_collection().find({}).sort("created_at", -1))
    return jsonify({"ok": True, "users": [serialize_admin_user(row) for row in rows]})


@app.route("/api/admin/users/<path:email>/role", methods=["POST"])
@role_required("admin")
def admin_update_user_role(email):
    target_email = normalize_email(email)
    payload = request.get_json(silent=True) or {}
    role = normalize_role(payload.get("role"))
    current = current_user()
    if target_email == normalize_email(current["email"]) and role != "admin":
        return jsonify({"ok": False, "error": "No puedes quitarte tu propio acceso de administrador."}), 400

    user = users_collection().find_one({"email": target_email})
    if not user:
        return jsonify({"ok": False, "error": "Usuario no encontrado."}), 404
    if normalize_role(user.get("role")) == "admin" and role != "admin":
        if users_collection().count_documents({"role": "admin"}) <= 1:
            return jsonify({"ok": False, "error": "Debe existir al menos un administrador."}), 400

    users_collection().update_one(
        {"_id": user["_id"]},
        {"$set": {"role": role, "updated_at": utc_now()}, "$inc": {"session_version": 1}},
    )
    updated = users_collection().find_one({"_id": user["_id"]})
    return jsonify({"ok": True, "user": serialize_admin_user(updated)})


@app.route("/api/admin/users/<path:email>/lock", methods=["POST"])
@role_required("admin")
def admin_lock_user(email):
    target_email = normalize_email(email)
    current = current_user()
    if target_email == normalize_email(current["email"]):
        return jsonify({"ok": False, "error": "No puedes bloquear tu propia cuenta."}), 400
    user = users_collection().find_one({"email": target_email})
    if not user:
        return jsonify({"ok": False, "error": "Usuario no encontrado."}), 404
    locked_until = utc_now() + timedelta(days=3650)
    users_collection().update_one(
        {"_id": user["_id"]},
        {
            "$set": {"locked_until": locked_until, "manual_locked": True, "updated_at": utc_now()},
            "$inc": {"session_version": 1},
        },
    )
    updated = users_collection().find_one({"_id": user["_id"]})
    return jsonify({"ok": True, "user": serialize_admin_user(updated)})


@app.route("/api/admin/users/<path:email>/unlock", methods=["POST"])
@role_required("admin")
def admin_unlock_user(email):
    target_email = normalize_email(email)
    user = users_collection().find_one({"email": target_email})
    if not user:
        return jsonify({"ok": False, "error": "Usuario no encontrado."}), 404
    users_collection().update_one(
        {"_id": user["_id"]},
        {
            "$set": {
                "locked_until": None,
                "manual_locked": False,
                "failed_login_attempts": 0,
                "updated_at": utc_now(),
            },
            "$inc": {"session_version": 1},
        },
    )
    updated = users_collection().find_one({"_id": user["_id"]})
    return jsonify({"ok": True, "user": serialize_admin_user(updated)})


@app.route("/api/admin/security/password-reset-outbox")
@role_required("admin")
def admin_password_reset_outbox():
    limit = min(max(int(request.args.get("limit", 25)), 1), 100)
    return jsonify({"ok": True, "items": read_local_reset_outbox(limit=limit)})


@app.route("/api/admin/crm/abandoned-cart-outbox")
@role_required("admin")
def admin_abandoned_cart_outbox():
    limit = min(max(int(request.args.get("limit", 25)), 1), 100)
    process_abandoned_cart_followups()
    return jsonify({"ok": True, "items": read_local_abandoned_cart_outbox(limit=limit)})


@app.route("/api/admin/products/<path:sku>", methods=["PATCH"])
@role_required("admin")
def admin_update_product(sku):
    product = products_collection().find_one({"sku": sku.upper()})
    if not product:
        return jsonify({"ok": False, "error": "Producto no encontrado."}), 404
    payload = request.get_json(silent=True) or {}
    update = {}
    if "stock" in payload:
        stock = int(payload.get("stock"))
        if stock < 0:
            return jsonify({"ok": False, "error": "El stock no puede ser negativo."}), 400
        update["stock"] = stock
    if "safety_stock" in payload:
        safety_stock = int(payload.get("safety_stock"))
        if safety_stock < 0:
            return jsonify({"ok": False, "error": "El stock minimo no puede ser negativo."}), 400
        update["safety_stock"] = safety_stock
    if "category" in payload:
        category = str(payload.get("category", "")).strip()
        if not category:
            return jsonify({"ok": False, "error": "La categoria no puede estar vacia."}), 400
        update["category"] = category
    if not update:
        return jsonify({"ok": False, "error": "No hay cambios para guardar."}), 400
    update["updated_at"] = utc_now()
    products_collection().update_one({"_id": product["_id"]}, {"$set": update})
    updated = products_collection().find_one({"_id": product["_id"]})
    return jsonify({"ok": True, "product": serialize_product(updated)})


@app.route("/api/admin/orders/<order_number>/status", methods=["POST"])
@role_required("admin")
def update_status(order_number):
    payload = request.get_json(force=True)
    status = str(payload.get("status", "")).strip()
    note = str(payload.get("note", "")).strip()

    if not status:
        return jsonify({"ok": False, "error": "Debes indicar un estado."}), 400

    order = orders_collection().find_one({"order_number": order_number.upper()})
    if not order:
        return jsonify({"ok": False, "error": "Pedido no encontrado."}), 404

    timeline = order["timeline"]
    matched = False
    for step in timeline:
        if step["label"].lower() == status.lower():
            step["completed_at"] = utc_now().isoformat()
            if note:
                step["detail"] = note
            matched = True
            break
    if not matched:
        timeline.append({"label": status, "detail": note or "Actualizacion manual.", "completed_at": utc_now().isoformat()})

    actor = current_user()
    audit_event = {
        "from_status": order.get("status"),
        "to_status": status,
        "note": note,
        "changed_by": actor["email"],
        "changed_at": utc_now().isoformat(),
    }
    update_doc = {"status": status, "timeline": timeline}
    if status.lower() == "enviado" and not order.get("tracking_code"):
        update_doc["tracking_code"] = f"TRK-{random.randint(100000, 999999)}"

    orders_collection().update_one({"_id": order["_id"]}, {"$set": update_doc, "$push": {"status_audit": audit_event}})
    updated = orders_collection().find_one({"_id": order["_id"]})
    return jsonify({"ok": True, "order": serialize_order(updated)})


@app.route("/api/admin/orders/<order_number>/odoo/retry", methods=["POST"])
@role_required("admin")
def retry_order_odoo(order_number):
    order = orders_collection().find_one({"order_number": order_number.upper()})
    if not order:
        return jsonify({"ok": False, "error": "Pedido no encontrado."}), 404
    if order.get("odoo_sale_order_id"):
        if order.get("odoo_sync_status") != "synced" or order.get("odoo_sync_error"):
            orders_collection().update_one(
                {"_id": order["_id"]},
                {
                    "$set": {"odoo_sync_status": "synced", "odoo_sync_checked_at": utc_now()},
                    "$unset": {"odoo_sync_error": ""},
                },
            )
            order = orders_collection().find_one({"_id": order["_id"]})
        return jsonify(
            {
                "ok": True,
                "order": serialize_order(order),
                "odoo": {
                    "ok": True,
                    "skipped": True,
                    "sale_order_id": order["odoo_sale_order_id"],
                    "message": "Este pedido ya esta sincronizado con Odoo.",
                },
            }
        )

    try:
        odoo_result = push_order_to_odoo(order)
    except Exception as exc:
        odoo_result = {"ok": False, "skipped": False, "message": f"No se pudo reenviar a Odoo: {exc}"}

    orders_collection().update_one({"_id": order["_id"]}, build_odoo_order_update(odoo_result))
    updated = orders_collection().find_one({"_id": order["_id"]})
    return jsonify({"ok": True, "order": serialize_order(updated), "odoo": odoo_result})


@app.route("/api/admin/odoo/status")
@role_required("admin")
def admin_odoo_status():
    status = odoo_status()
    code = 200 if status["ok"] else 503
    return jsonify(status), code


@app.route("/api/admin/odoo/sync-products", methods=["POST"])
@role_required("admin")
def admin_sync_odoo_products():
    payload = request.get_json(silent=True) or {}
    prune_missing = bool(payload.get("prune_missing", False))
    try:
        result = sync_odoo_products(prune_missing=prune_missing)
        return jsonify({"ok": True, "result": result, "odoo": odoo_status()})
    except Exception as exc:
        return jsonify({"ok": False, "error": str(exc), "odoo": odoo_status()}), 500


@app.route("/api/logistics/dashboard")
@role_required("admin")
def api_logistics_dashboard():
    try:
        return jsonify({"ok": True, "dashboard": compute_logistics_dashboard()})
    except Exception as exc:
        return jsonify({"ok": False, "error": str(exc)}), 500


@app.route("/api/inventory/dashboard")
@role_required("admin")
def api_inventory_dashboard():
    try:
        return jsonify({"ok": True, "dashboard": compute_inventory_dashboard()})
    except Exception as exc:
        return jsonify({"ok": False, "error": str(exc)}), 500


@app.route("/healthz")
def healthz():
    status = database_status()
    code = 200 if status["ok"] else 503
    return jsonify(status), code


def _send_spa_index():
    if not os.path.isdir(FRONTEND_DIST):
        return (
            "<!DOCTYPE html><html><head><meta charset='utf-8'><title>World of T-shirts</title></head>"
            "<body style='font-family:system-ui;padding:2rem'>"
            "<h1>Frontend no compilado</h1>"
            "<p>En la carpeta <code>frontend</code> ejecuta:</p>"
            "<pre>npm install && npm run build</pre>"
            "<p>La API sigue disponible en <code>/api/</code> y <code>/healthz</code>.</p>"
            "</body></html>",
            503,
            {"Content-Type": "text/html; charset=utf-8"},
        )
    return send_from_directory(FRONTEND_DIST, "index.html")


@app.route("/", defaults={"path": ""})
@app.route("/<path:path>")
def spa(path):
    if path.startswith("api/"):
        abort(404)
    if path == "healthz" or path.startswith("healthz/"):
        abort(404)
    if path.startswith("static/"):
        tail = path[len("static/") :]
        if tail and os.path.isfile(os.path.join(app.static_folder, tail)):
            return send_from_directory(app.static_folder, tail)
        abort(404)
    if path and os.path.isfile(os.path.join(FRONTEND_DIST, path)):
        return send_from_directory(FRONTEND_DIST, path)
    return _send_spa_index()


@app.errorhandler(404)
def not_found_error(error):
    if request.path.startswith("/api/"):
        return jsonify({"ok": False, "error": "No encontrado."}), 404
    return render_template(
        "error.html",
        db_status=database_status(),
        title="Pagina no encontrada",
        message="No encontramos esa pagina. Puedes volver al catalogo o revisar tu carrito.",
    ), 404


@app.errorhandler(500)
def internal_error(error):
    if request.path.startswith("/api/"):
        return jsonify({"ok": False, "error": "Error interno del servidor."}), 500
    try:
        return render_template(
            "error.html",
            db_status=database_status(),
            title="Algo salio mal",
            message="Tuvimos un problema procesando la solicitud. Vuelve a intentar en un momento.",
        ), 500
    except Exception:
        return "Algo salio mal (Error 500)", 500


if os.getenv("SKIP_APP_BOOTSTRAP", "false").strip().lower() not in {"1", "true", "yes", "on"}:
    ensure_seed_data()


if __name__ == "__main__":
    app.run(debug=APP_DEBUG, port=PORT)
