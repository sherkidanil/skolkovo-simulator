# /// script
# dependencies = ["shapely==2.2.0"]
# ///
"""Bake the East Ring's separate street and upper footprints, in local metres.
Run with uv run scripts/campus.py after updating skolkovo.json.
"""
import json
import math
from pathlib import Path
from shapely import Point, Polygon, LineString, box, get_parts, union_all, orient_polygons

root = Path(__file__).resolve().parents[1]
data = json.loads((root / 'public/data/skolkovo.json').read_text())
campus = next(a for a in data['areas']['building'] if a.get('place') == 'skoltech')
center = Point(287.5, -277.5)
# The multipolygon describes the top of the building, including 22 light wells.
outer = center.buffer(140, quad_segs=56)
upper = outer.difference(union_all([Polygon(h) for h in campus['holes']]))
# Outer endpoints of covered walkways in OSM. Widths estimated from the
# published ground floor plan; the SE portal is at the main entrance node.
gates = [
    (427.8,-277.8,12), (418.4,-226.1,10), (371.7,-163.6,17),
    (199.5,-168.1,11), (156,-225.5,10), (147.5,-277.3,12),
    (156.1,-329.3,10), (205.8,-392.6,11), (256.8,-414.1,8),
    (313.4,-415.4,8), (374,-387.2,11), (417.8,-330.4,10),
]
ring = outer.difference(center.buffer(124, quad_segs=56))
for x, z, width in gates:
    ray = LineString([(center.x, center.y), (2*x-center.x, 2*z-center.y)])
    ring = ring.difference(ray.buffer(width / 2))
# The rectangular laboratories alternate with narrower transverse blocks.
# The spaces between their ends form the two north-south passages.
labs = []
for north, south in [(-368,-339),(-317,-288),(-266,-237.5),(-215,-186.5)]:
    labs.extend([box(145,north,246,south), box(326,north,430,south)])
for north, south in [(-390,-369),(-338.5,-317.5),(-237,-215.5),(-186,-163.8)]:
    labs.append(box(252,north,320,south))
labs.append(box(260,-303,270,-251))
# Keep the slots clear where a lab meets the timber ring.
floor = union_all(labs).intersection(center.buffer(124.3, quad_segs=56)).union(ring)
floor = floor.intersection(upper).buffer(-.12).buffer(.12, quad_segs=1).simplify(.08)

def path(ring):
    return [[round(x,3),round(z,3)] for x,z in list(ring.coords)[:-1]]

def areas(shape):
    result = []
    for poly in get_parts(orient_polygons(shape)):
        if poly.area < .1:
            continue
        row = dict(ring=path(poly.exterior))
        if poly.interiors:
            row['holes'] = [path(h) for h in poly.interiors]
        result.append(row)
    return result

# Cut the roof at every ridge and valley so no triangle bridges a fold.
edges = [-418,-390,-368,-339,-317,-288,-266,-237,-215,-186,-163,-137]
folds = [[edges[0],13.5]]
for a,b in zip(edges,edges[1:]):
    folds.extend([[(a+b)/2, 13.5 + (b-a)*.256], [b,13.5]])
roof = []
for (a,_),(b,_) in zip(folds,folds[1:]):
    roof.extend(areas(upper.intersection(box(140,a,434,b))))
assert all(not floor.contains(Point(x,z)) for x,z,_ in gates)
assert math.isclose(sum(Polygon(a['ring'],a.get('holes')).area for a in roof),upper.area,rel_tol=.0001)
output = dict(ground=areas(floor),upper=areas(upper)[0],folds=folds,roof=roof,gates=gates)
(root/'src/campus-plan.json').write_text(json.dumps(output,separators=(',',':'))+'\n')
print(len(output['ground']), 'ground sections,',len(roof),'roof panels')
