"""Downloads the furniture models for the Good Hope interiors.

They come from the Amazon Berkeley Objects set (CC BY 4.0, credit: Amazon.com). See ../README.md.
"""
import csv
import gzip
import os
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'lib'))
from paths import S

BASE = 'https://amazon-berkeley-objects.s3.amazonaws.com/3dmodels'
OUT = os.path.join(S, 'dl', 'abo')

# name in the scene: (model id, largest texture size kept)
PICKS = {
    'sofa3': ('B07HZ5XRNC', 2048), 'sofa2': ('B07HZ65PW3', 2048), 'sofaB': ('B075X4QMX3', 1024), 'sofaC': ('B07BWL4C41', 1024),
    'arm': ('B07B4MMPSW', 2048), 'armB': ('B071J7Q9WN', 1024),
    'coffee': ('B07QFB1TLZ', 2048), 'coffeeB': ('B07QC85YG7', 1024),
    'rugA': ('B07HSHMVLK', 2048), 'rugB': ('B0735TH3TT', 1024), 'rugC': ('B07Q9CTQ2K', 1024), 'rugBed': ('B07B51T9QZ', 2048),
    'dtable': ('B07B7BJK89', 2048), 'dtableB': ('B075YMXWZC', 1024), 'dchair': ('B07B79SZV1', 2048), 'dchairB': ('B07TZRKLXL', 1024),
    'tvunit': ('B072ZNBRR6', 2048), 'tvunitB': ('B074KMVDRS', 1024),
    'pendant': ('B07374M9ZW', 1024), 'floorlamp': ('B07K54LSM8', 1024), 'floorlampB': ('B082XMFBY2', 1024),
    'tlamp': ('B075X2Y3Q9', 1024), 'tlampB': ('B073755HVV', 1024),
    'artA': ('B073P5FM7Y', 1024), 'artB': ('B073P13P8Z', 1024), 'artC': ('B073P16R6Z', 1024), 'artD': ('B07HSLQY59', 1024),
    'artE': ('B073P511YV', 1024), 'artF': ('B075YLTDZP', 1024),
    'bedA': ('B07B4ZFC57', 2048), 'bedB': ('B07B4YXNR3', 2048), 'bedC': ('B07B4SBZFN', 1024),
    'nightA': ('B075QMHYVD', 1024), 'nightB': ('B07B7J84KR', 1024), 'dresser': ('B07B4ZFC5H', 1024),
    'pilA': ('B074VMFX72', 1024), 'pilB': ('B07JXDPKGC', 1024), 'pilC': ('B07MBFDQPK', 1024), 'pilD': ('B07JLSSWLL', 1024), 'pilE': ('B074VLRNLC', 1024),
    'fan': ('B082XLG9TD', 1024), 'fanB': ('B082XMF2RV', 1024),
    'planterA': ('B07HSGPBPR', 1024), 'planterB': ('B0842H2F7C', 1024), 'planterC': ('B07QB73ZCH', 1024),
    'vaseA': ('B07B8TGC9Z', 1024), 'vaseB': ('B075HXPFTG', 512), 'vaseC': ('B07B8NZQ68', 1024),
    'bowl': ('B075HWDSDK', 1024), 'jar': ('B075HWTX4Z', 1024), 'jarB': ('B075HWDS7Y', 1024), 'pan': ('B07BLC96G2', 1024), 'candle': ('B075HR7LD2', 512),
    'clock': ('B07B8NSY3Z', 1024), 'mirrorA': ('B073WHZK9W', 512), 'mirrorB': ('B07RRR2NDK', 1024), 'mirrorC': ('B0718ZKL8B', 1024),
    'shelf': ('B07HSLTLGP', 1024), 'shelfB': ('B07HSCNKCT', 1024), 'desk': ('B075ZBVZST', 1024),
    'cane': ('B0857K54FM', 2048), 'sidetable': ('B072ZLCB3M', 1024),
}


def fetch(url, path):
    if not os.path.exists(path):
        urllib.request.urlretrieve(url, path + '.part')
        os.replace(path + '.part', path)
    return path


def main():
    os.makedirs(OUT, exist_ok=True)
    table = fetch(f'{BASE}/metadata/3dmodels.csv.gz', os.path.join(OUT, '3dmodels.csv.gz'))
    where = {r['3dmodel_id']: r['path'] for r in csv.DictReader(gzip.open(table, 'rt'))}

    def one(item):
        name, (model, _) = item
        return name, os.path.getsize(fetch(f'{BASE}/original/{where[model]}', os.path.join(OUT, model + '.glb')))

    with ThreadPoolExecutor(8) as pool:
        sizes = dict(pool.map(one, PICKS.items()))
    print(len(sizes), 'models,', round(sum(sizes.values()) / 1e6), 'MB in', OUT)


if __name__ == '__main__':
    main()
