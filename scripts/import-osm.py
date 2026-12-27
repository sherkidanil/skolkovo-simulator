#!/usr/bin/env python3
"""Convert an OpenStreetMap map API export to local, metre-based scene data."""

import json
import math
import re
import sys
import xml.etree.ElementTree as ET
from collections import defaultdict
from pathlib import Path

LON, LAT = 37.355, 55.6965
# Points retain their geographic position. Spawn points sit on nearby public paths.
PLACES = {
    "skoltech": ("r7231508", 55.6989928, 37.3595826, 55.6977576, 37.3612005, 20.9),
    "hypercube": ("w226770789", 55.6965719, 37.3559085, 55.6970300, 37.3563867, 29),
    "matrex": ("w347271914", 55.6968414, 37.3606266, 55.6973175, 37.3598934, 50),
    "technopark": ("w382743663", 55.6911820, 37.3476360, 55.6904633, 37.3476997, 24),
    "gymnasium": ("w494046243", 55.6914425, 37.3512383, 55.6914066, 37.3504413, 13.2),
    "skolka": ("w1315414450", 55.6983146, 37.3645318, 55.6986739, 37.3642290, 13.2),
    "amalthea": ("w1233885287", 55.6949639, 37.3474447, 55.6951256, 37.3485445, 23),
    "orbion": ("w696637991", 55.6989793, 37.3430295, 55.6982966, 37.3445596, 77),
    "station": ("r12188311", 55.6984673, 37.3460739, 55.6980720, 37.3466796, 13),
    "innovation": ("", 55.7012, 37.3599, 55.700372, 37.361053, 70),
    "park": ("r13421323", 55.69496, 37.35415, 55.69535, 37.35383, 0),
}
LANDMARKS = {values[0]: (key, values[-1]) for key, values in PLACES.items()}


# In this development each block is split into a low podium and towers.
INNOVATION = {13758662,13758663,13758664,13758665,13758666,
              13758940,13758941,13758942,13758943,13758944,
              13759057,13759058,13759059,13759060,
              14399103,14399105,14399106,14399107,
              17626193,17626194,17626195,17626197,17626198,17626199}
COMPLEXES = {13758667,13758945,13759061,14399104,17626196}


def local_point(lat, lon):
    return [
        round((lon - LON) * math.cos(math.radians(LAT)) * 111_320, 1),
        round((LAT - lat) * 111_320, 1),
    ]


def tags(element):
    return {tag.attrib["k"]: tag.attrib["v"] for tag in element.findall("tag")}


def number(value):
    match = re.fullmatch(r"\s*(\d+(?:[.,]\d+)?)\s*(?:m)?\s*", value or "")
    return float(match[1].replace(",", ".")) if match else None


def ring_area(ring):
    return abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(ring, ring[1:] + ring[:1]))) / 2


def contains(ring, point):
    x, z = point
    inside = False
    for a, b in zip(ring, ring[1:] + ring[:1]):
        if (a[1] > z) != (b[1] > z) and x < a[0] + (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]):
            inside = not inside
    return inside


def stitch(rings):
    """Join split multipolygon members by their shared OSM node IDs."""
    pending = [list(ring) for ring in rings if len(ring) >= 2]
    closed = []
    while pending:
        ring = pending.pop()
        while ring[0] != ring[-1]:
            for i, part in enumerate(pending):
                if ring[-1] == part[0] or ring[-1] == part[-1]:
                    segment = pending.pop(i)
                    ring.extend((segment if ring[-1] == segment[0] else segment[::-1])[1:])
                    break
            else:
                break
        if len(ring) >= 4 and ring[0] == ring[-1]:
            closed.append(ring)
    return closed


def kind(t):
    if "building" in t and t["building"] != "no":
        return "building"
    if t.get("amenity") == "parking" and t.get("parking", "surface") == "surface":
        return "parking"
    if t.get("leisure") == "pitch":
        return "pitch"
    if t.get("natural") == "sand":
        return "sand"
    if t.get("natural") in {"water", "bay"} or t.get("waterway") == "riverbank":
        return "water"
    if t.get("area:highway") in {"footway", "pedestrian"}:
        return "plaza"
    if t.get("natural") == "grassland":
        return "green"
    if t.get("natural") in {"wood", "scrub"} or t.get("landuse") == "forest":
        return "wood"
    if t.get("leisure") in {"park", "garden", "nature_reserve", "golf_course"} or t.get("landuse") in {"grass", "meadow", "recreation_ground", "village_green"}:
        return "green"
    if t.get("highway") in {"pedestrian", "footway"} and t.get("area") == "yes":
        return "plaza"
    return None


# The two carriageways and both pavements of Zvorykina pass under the
# narrow link between Technopark and Amalthea. Keep its roof continuous.
PASSAGE_WAYS = {"493971302", "493971305", "495015039", "495015042"}


def split_link(ring, boundary):
    def offset(point):
        x, z = point
        return z + .088 * (x + 482) - boundary

    halves = [[], []]
    for a, b in zip(ring[-1:] + ring[:-1], ring):
        u, v = offset(a), offset(b)
        if (u < 0) != (v < 0):
            cut = [round(x + (y-x) * u/(u-v), 2) for x, y in zip(a, b)]
            for half in halves:
                half.append(cut)
        halves[v >= 0].append(b)
    return halves


def import_map(input_path):
    root = ET.parse(input_path).getroot()
    bounds = root.find("bounds").attrib
    nodes = {e.attrib["id"]: local_point(float(e.attrib["lat"]), float(e.attrib["lon"])) for e in root.findall("node")}
    ways = {e.attrib["id"]: ([n.attrib["ref"] for n in e.findall("nd")], tags(e)) for e in root.findall("way")}

    def points(node_ids):
        if not all(node in nodes for node in node_ids):
            return []
        result = []
        for node in node_ids:
            if not result or result[-1] != nodes[node]:
                result.append(nodes[node])
        return result

    areas = defaultdict(list)
    addresses = {}

    def add_area(category, key, t, outer, holes):
        if len(outer) < 3 or ring_area(outer) < 2:
            return
        row = {"ring": outer}
        if holes:
            row["holes"] = holes
        if category == "building":
            place, preferred = LANDMARKS.get(key, ("", 0))
            levels = number(t.get("building:levels"))
            fallback = 4.2 if t.get("building") in {"shed", "garage", "garages", "service"} else 8
            row["height"] = round(number(t.get("height")) or preferred or (levels * 3.25 if levels else fallback), 1)
            if key.startswith("r") and int(key[1:]) in INNOVATION:
                row["style"] = "innovation"
            if place == "station":
                row["base"] = 6.4
            if place:
                row["place"] = place
            street = t.get("addr:street") or t.get("addr:place")
            house = t.get("addr:housenumber")
            if street and house:
                position = [round(sum(point[i] for point in outer) / len(outer), 1) for i in (0, 1)]
                row["address"] = f"{street}, {house}"
                addresses.setdefault(row["address"], position)
            if t.get("building") in {"office", "commercial", "industrial", "university", "retail"}:
                row["style"] = "modern"
            if place == "technopark":
                north, rest = split_link(outer, 276.3)
                span, south = split_link(rest, 301)
                areas[category].extend([dict(row, ring=south), dict(row, ring=north),
                                        dict(row, ring=span, base=6.1)])
                return
        areas[category].append(row)

    used = set()
    for e in root.findall("relation"):
        t = tags(e)
        rid = int(e.get("id"))
        if rid in COMPLEXES:
            continue
        category = "building" if rid in INNOVATION else kind(t)
        if t.get("type") != "multipolygon" or not category:
            continue
        members = [m.attrib for m in e.findall("member") if m.get("type") == "way" and m.get("ref") in ways]
        outers = stitch([ways[m["ref"]][0] for m in members if m.get("role") != "inner"])
        inners = [points(ring[:-1]) for ring in stitch([ways[m["ref"]][0] for m in members if m.get("role") == "inner"])]
        complete = False
        for ring in outers:
            outer = points(ring[:-1])
            if outer:
                add_area(category, "r" + e.attrib["id"], t, outer, [hole for hole in inners if hole and contains(outer, hole[0])])
                complete = True
        if complete:
            used.update((category, m["ref"]) for m in members)

    crossings, benches, trees = [], [], []
    for node in root.findall("node"):
        info = tags(node)
        point = nodes[node.attrib["id"]]
        if info.get("natural") == "tree":
            trees.append(point)
        if info.get("amenity") == "bench":
            benches.append(point)
        if info.get("highway") == "crossing" and info.get("crossing") not in {"informal", "unmarked"}:
            marking = info.get("crossing:markings")
            if marking not in {"dots", "no"}:
                crossings.append([*point, marking == "zebra:bicolour"])
    tree_rows = []
    roads = []
    rail = []
    road_widths = {"motorway": 13, "trunk": 12, "primary": 10, "secondary": 9, "tertiary": 7.5,
                   "unclassified": 6, "residential": 6, "living_street": 5.5, "service": 4.5,
                   "pedestrian": 5, "cycleway": 2.45, "footway": 1.65, "path": 1.4, "track": 2.5, "steps": 1.55}
    for key, (refs, t) in ways.items():
        category = kind(t)
        if category and (category, key) not in used and len(refs) >= 4 and refs[0] == refs[-1]:
            add_area(category, "w" + key, t, points(refs[:-1]), [])
        if t.get("natural") == "tree_row" and len(refs) >= 2:
            tree_rows.append(points(refs))
        if t.get("railway") == "rail":
            track = points(refs)
            if len(track) >= 2:
                rail.append(track)
        highway = t.get("highway", "")
        width = road_widths.get(highway.removesuffix("_link"))
        underground = t.get("tunnel") in {"yes", "building_passage"}
        if not width or (underground and key not in PASSAGE_WAYS) or t.get("area") == "yes":
            continue
        line = points(refs)
        if len(line) >= 2:
            roads.append([round(number(t.get("width")) or width, 1), line,
                          bool(t.get("bridge") and t["bridge"] != "no"), t.get("name", "")])

    return {
        "bounds": [*local_point(float(bounds["maxlat"]), float(bounds["minlon"])), *local_point(float(bounds["minlat"]), float(bounds["maxlon"]))],
        "areas": areas,
        "roads": roads,
        "rail": rail,
        "addresses": sorted(addresses.items()),
        "trees": trees, "treeRows": tree_rows,
        "benches": benches, "crossings": crossings,
        "places": {key: {"point": local_point(lat, lon), "spawn": local_point(slat, slon), "height": height}
                   for key, (_, lat, lon, slat, slon, height) in PLACES.items()},
    }


if __name__ == "__main__":
    source, destination = map(Path, sys.argv[1:])
    data = import_map(source)
    destination.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print({key: len(value) for key, value in data["areas"].items()}, len(data["roads"]), "roads and paths")
