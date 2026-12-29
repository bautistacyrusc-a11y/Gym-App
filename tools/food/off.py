"""Keeps the foods of Open Food Facts that the food list may use: sold in the Philippines, or looked up often.
  curl -s https://openfoodfacts-ds.s3.eu-west-3.amazonaws.com/en.openfoodfacts.org.products.csv.gz | gunzip | python3 -I tools/food/off.py $FOOD_ASSETS/off.jsonl
"""
import csv,sys,json
csv.field_size_limit(10**9)
r=csv.reader((l.decode('utf8','replace') for l in sys.stdin.buffer),delimiter='\t',quoting=csv.QUOTE_NONE)
h=next(r); ix={k:i for i,k in enumerate(h)}
print(len(h),file=sys.stderr)
g=lambda row,k: row[ix[k]] if k in ix and ix[k]<len(row) else ''
out=open(sys.argv[1],'w'); n=k=0
F=['code','product_name','brands','quantity','serving_size','serving_quantity','categories_en','pnns_groups_1','pnns_groups_2','countries_en','unique_scans_n','completeness','energy-kcal_100g','proteins_100g','carbohydrates_100g','fat_100g','alcohol_100g','main_category_en','last_modified_t']
for row in r:
    n+=1
    if not g(row,'product_name') or not g(row,'energy-kcal_100g') or not g(row,'proteins_100g') or not g(row,'fat_100g') or not g(row,'carbohydrates_100g'): continue
    ph='Philippines' in g(row,'countries_en')
    try: s=int(float(g(row,'unique_scans_n') or 0))
    except: s=0
    if not ph and s<25: continue
    k+=1; out.write(json.dumps({f:g(row,f) for f in F},ensure_ascii=False)+'\n')
print(n,k,file=sys.stderr)
