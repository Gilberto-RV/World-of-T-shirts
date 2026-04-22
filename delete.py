import os
from pymongo import MongoClient
from dotenv import load_dotenv

load_dotenv(".env")
mongo_uri = os.environ.get("MONGO_URI")
client = MongoClient(mongo_uri)
db = client["world_of_tshirts"]

products = db["products"]
res = products.delete_many({"sku": {"$in": ["WTS-P1", "WTS-E1"]}})
print(f"Deleted {res.deleted_count} products.")
