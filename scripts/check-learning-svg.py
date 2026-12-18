"""Validate standalone SVG assets referenced by the Splunk Learning series."""
from pathlib import Path
import re
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
NS = "{http://www.w3.org/2000/svg}"
POSTS = ROOT / "src/content/posts/00-splunk-learning"
expected = {
    "ch01-1-2-splunk-products-fig01.svg": (1200, 680),
    "ch01-1-2-splunk-products-fig02.svg": (1200, 620),
    "ch01-1-3-splunk-data-flow-fig01.svg": (1200, 620),
    "ch01-1-3-splunk-data-flow-fig02.svg": (1200, 600),
    "ch01-1-4-splunk-environment-fig01.svg": (1200, 620),
    "ch01-1-4-splunk-environment-fig02.svg": (1200, 660),
    "ch02-2-1-splunk-installation-fig01.svg": (1200, 640),
    "ch02-2-1-splunk-installation-fig02.svg": (1200, 680),
    "ch02-2-2-splunk-instance-roles-fig01.svg": (1200, 660),
    "ch02-2-2-splunk-instance-roles-fig02.svg": (1200, 640),
    "ch02-2-3-single-vs-distributed-fig01.svg": (1200, 680),
    "ch02-2-3-single-vs-distributed-fig02.svg": (1200, 660),
    "ch02-2-4-management-servers-fig01.svg": (1200, 700),
    "ch02-2-4-management-servers-fig02.svg": (1200, 660),
    "ch02-2-5-indexer-cluster-fig01.svg": (1200, 720),
    "ch02-2-5-indexer-cluster-fig02.svg": (1200, 700),
    "ch02-2-6-search-head-cluster-fig01.svg": (1200, 720),
    "ch02-2-6-search-head-cluster-fig02.svg": (1200, 720),
    "ch02-2-7-network-ports-and-tls-fig01.svg": (1240, 740),
    "ch02-2-7-network-ports-and-tls-fig02.svg": (1200, 680),
    "ch02-2-8-multisite-cluster-fig01.svg": (1240, 740),
    "ch02-2-8-multisite-cluster-fig02.svg": (1200, 720),
    "ch02-2-9-sidecar-architecture-fig01.svg": (1240, 720),
    "ch02-2-9-sidecar-architecture-fig02.svg": (1200, 700),
    "ch03-3-1-data-ingestion-methods-fig01.svg": (1240, 720),
    "ch03-3-1-data-ingestion-methods-fig02.svg": (1200, 680),
    "ch03-3-2-forwarder-data-transmission-fig01.svg": (1240, 680),
    "ch03-3-2-forwarder-data-transmission-fig02.svg": (1240, 740),
    "ch03-3-3-file-monitor-fig01.svg": (1240, 660),
    "ch03-3-3-file-monitor-fig02.svg": (1240, 720),
    "ch03-3-4-scripted-input-fig01.svg": (1240, 660),
    "ch03-3-4-scripted-input-fig02.svg": (1240, 700),
    "ch05-5-1-conf-precedence-fig01.svg": (1200, 660),
    "ch05-5-1-conf-precedence-fig02.svg": (1240, 760),
    "ch05-5-2-app-ta-ko-scope-fig01.svg": (1240, 720),
    "ch05-5-2-app-ta-ko-scope-fig02.svg": (1240, 680),
    "ch05-5-3-props-transforms-fig01.svg": (1240, 700),
    "ch05-5-3-props-transforms-fig02.svg": (1240, 720),
    "ch05-5-4-search-time-fields-fig01.svg": (1240, 780),
    "ch05-5-4-search-time-fields-fig02.svg": (1240, 680),
    "ch05-5-5-lookup-architecture-fig01.svg": (1240, 700),
    "ch05-5-5-lookup-architecture-fig02.svg": (1240, 720),
    "ch05-5-6-eventtype-tag-fig01.svg": (1240, 700),
    "ch05-5-6-eventtype-tag-fig02.svg": (1240, 680),
    "ch05-5-7-datamodel-cim-fig01.svg": (1240, 740),
    "ch05-5-7-datamodel-cim-fig02.svg": (1240, 760),
    "ch05-5-8-saved-search-report-alert-fig01.svg": (1240, 740),
    "ch05-5-8-saved-search-report-alert-fig02.svg": (1240, 720),
    "ch05-5-9-summary-indexing-storage-fig01.svg": (1240, 740),
    "ch05-5-9-summary-indexing-storage-fig02.svg": (1240, 740),
    "ch05-5-10-dma-tstats-fig01.svg": (1240, 740),
    "ch05-5-10-dma-tstats-fig02.svg": (1240, 760),
}
referenced = set()
for post in sorted(POSTS.glob("*.md")):
    content = post.read_text(encoding="utf-8")
    for url in re.findall(r"!\[[^\]]*\]\((/images/splunk/[^)]+\.svg)\)", content):
        path = ROOT / ("public" + url)
        assert path.is_file(), f"{post.name}: missing {url}"
        root = ET.parse(path).getroot()
        assert root.tag == NS + "svg", f"{path.name}: invalid SVG namespace"
        assert root.get("viewBox"), f"{path.name}: missing viewBox"
        assert root.get("width") and root.get("height"), f"{path.name}: missing dimensions"
        if path.name in expected:
            width, height = expected[path.name]
            assert root.get("viewBox") == f"0 0 {width} {height}", path.name
            assert root.get("width") == str(width) and root.get("height") == str(height), path.name
        ids = [el.get("id") for el in root.iter() if el.get("id")]
        assert len(ids) == len(set(ids)), f"{path.name}: duplicate IDs"
        markers = {el.get("id") for el in root.iter(NS + "marker")}
        for el in root.iter():
            for attr in ("marker-start", "marker-mid", "marker-end"):
                if value := el.get(attr):
                    match = re.fullmatch(r"url\(#([^()]+)\)", value)
                    assert match and match.group(1) in markers, f"{path.name}: unresolved marker {value}"
        referenced.add(path.name)
        print(f"VALID {path.relative_to(ROOT)}")
assert set(expected).issubset(referenced), f"Missing required references: {set(expected)-referenced}"
print(f"Validated {len(referenced)} unique learning SVGs.")
