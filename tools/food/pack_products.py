"""Turns a packed Open Food Facts Danish product list (JSON, as old Aven's scripts/build-dk-foods.mjs makes it) into
src/food/data/off-dk.ts. Rows: [code, name, brand, liquid, kcal, protein, carbs, fat, fibre, sugar, satFat, sodium mg,
serving amount, serving label]. Data: Open Food Facts contributors, ODbL.
    python3 tools/food/pack_products.py path/to/off-dk.json
"""
import json, sys
sys.path.insert(0, 'tools/food')
from build_official import write_pack

meta = json.load(open(sys.argv[1], encoding='utf-8'))
write_pack('src/food/data/off-dk.ts', 'PRODUCTS', meta)
print(f"{len(meta['rows'])} products written")
