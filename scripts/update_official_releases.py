#!/usr/bin/env python3
"""Refresh upcoming Takara Tomy BEYBLADE X releases from the official English lineup.

This only updates catalog.json. Personal collections and Supabase data are untouched.
"""
from __future__ import annotations

import json
import re
import sys
from datetime import date, datetime
from html.parser import HTMLParser
from pathlib import PurePosixPath
from urllib.parse import urljoin, urlparse
from urllib.request import Request, urlopen

SOURCE_URL = "https://beyblade.takaratomy.co.jp/english/beyblade-x/lineup/"
NEWS_SOURCE_URL = "https://beyblade.com/news/"
NEWS_ID_PREFIX = "news-beyblade-com-"
USER_AGENT = "BeybladeCollectorsHubReleaseRefresh/1.0 (+https://github.com/jbship2/Beyblade-collectors-hub)"
AUTO_ID_PREFIX = "release-tt-bbx-"
CODE_RE = re.compile(r"(?<![A-Z0-9])((?:BX|UX|CX))\s*[-－]?\s*(\d{1,2})(?!\d)", re.I)
JP_DATE_RE = re.compile(r"(?<!\d)(20\d{2})\s*[./年-]\s*(\d{1,2})\s*[./月-]\s*(\d{1,2})\s*日?")
NEWS_DATE_RE = re.compile(r"^\s*(20\d{2})[./-](\d{1,2})[./-](\d{1,2})\s+(.+?)\s*$")
EN_DATE_RE = re.compile(
    r"\b(January|February|March|April|May|June|July|August|September|October|November|December)"
    r"\s+(\d{1,2}),?\s+(20\d{2})\b",
    re.I,
)


class ProductLinks(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.current_href: str | None = None
        self.current_text: list[str] = []
        self.rows: list[tuple[str, str]] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag.lower() == "a":
            attrs_map = dict(attrs)
            self.current_href = attrs_map.get("href")
            self.current_text = []

    def handle_data(self, data: str) -> None:
        if self.current_href is not None:
            self.current_text.append(data)

    def handle_endtag(self, tag: str) -> None:
        if tag.lower() == "a" and self.current_href is not None:
            text = " ".join(" ".join(self.current_text).split())
            self.rows.append((self.current_href, text))
            self.current_href = None
            self.current_text = []


def parse_date(text: str) -> date | None:
    match = JP_DATE_RE.search(text)
    if match:
        try:
            return date(int(match.group(1)), int(match.group(2)), int(match.group(3)))
        except ValueError:
            return None
    match = EN_DATE_RE.search(text)
    if match:
        try:
            return datetime.strptime(
                f"{match.group(1)} {match.group(2)} {match.group(3)}", "%B %d %Y"
            ).date()
        except ValueError:
            return None
    return None


def parse_products(html: str) -> list[dict]:
    parser = ProductLinks()
    parser.feed(html)
    products: dict[str, dict] = {}
    for href, raw_text in parser.rows:
        url = urljoin(SOURCE_URL, href)
        parsed_url = urlparse(url)
        if (
            parsed_url.hostname != "beyblade.takaratomy.co.jp"
            or "/english/beyblade-x/lineup/" not in parsed_url.path
            or not parsed_url.path.lower().endswith(".html")
        ):
            continue
        code_match = CODE_RE.search(raw_text)
        release_date = parse_date(raw_text)
        if not code_match or not release_date:
            continue
        code = f"{code_match.group(1).upper()}-{int(code_match.group(2)):02d}"
        slug = PurePosixPath(parsed_url.path).stem.lower()
        title = re.sub(r"\s+", " ", raw_text).strip()
        date_match = JP_DATE_RE.search(title) or EN_DATE_RE.search(title)
        if date_match:
            title = title[:date_match.start()].strip(" ·|—–-")
        title = re.sub(r"\s*¥\s*[\d,]+.*$", "", title).strip()
        if not title:
            title = code
        price_match = re.search(r"¥\s*([\d,]+)", raw_text)
        products[url] = {
            "id": AUTO_ID_PREFIX + slug,
            "name": title,
            "productCode": code,
            "date": release_date.isoformat(),
            "releaseYear": release_date.year,
            "brand": "Takara Tomy",
            "region": "Japan",
            "status": "Upcoming" if release_date >= date.today() else "Released",
            "source": url,
            "catalog": True,
            "notes": "Official Takara Tomy Japan schedule. The English lineup is used for product names; other regions may have different release dates.",
            **({"priceYen": int(price_match.group(1).replace(",", ""))} if price_match else {}),
        }
    return list(products.values())


def compact(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", "", value.lower())


def code_matches(record: dict, code: str) -> bool:
    existing = str(record.get("productCode") or "").upper().replace("－", "-")
    return existing == code or existing.startswith(code + "-")


def names_match(existing: str, current: str) -> bool:
    left, right = compact(existing), compact(current)
    if min(len(left), len(right)) >= 6 and (left in right or right in left):
        return True
    words = [word for word in re.findall(r"[a-z0-9]+", existing.lower()) if len(word) >= 3]
    matched = sum(1 for word in words if word in right)
    return len(words) >= 2 and matched >= 2 and matched / len(words) >= 0.6


def parse_news(html: str) -> list[dict]:
    parser = ProductLinks()
    parser.feed(html)
    records: dict[str, dict] = {}
    for href, raw_text in parser.rows:
        url = urljoin(NEWS_SOURCE_URL, href)
        parsed_url = urlparse(url)
        if parsed_url.hostname != "beyblade.com" or not parsed_url.path.startswith("/news/"):
            continue
        match = NEWS_DATE_RE.match(raw_text)
        if not match:
            continue
        try:
            published = date(int(match.group(1)), int(match.group(2)), int(match.group(3)))
        except ValueError:
            continue
        title = match.group(4).strip()
        slug = PurePosixPath(parsed_url.path.rstrip("/")).name.lower()
        if not slug or slug == "news":
            continue
        text = title.lower()
        if any(word in text for word in ("championship", "grand prix", "qualifier", "tournament", "gp final")):
            category = "Tournaments"
        elif any(word in text for word in ("anime", "season", "episode", "arc", "theme song")):
            category = "Anime"
        elif any(word in text for word in ("beyblade day", "community", "artwork")):
            category = "Community"
        elif any(word in text for word in ("launcher", "battle set", "product", "new bey")):
            category = "Products & play"
        else:
            category = "Announcements"
        records[url] = {
            "id": NEWS_ID_PREFIX + slug,
            "title": title,
            "date": published.isoformat(),
            "category": category,
            "summary": "Official Beyblade.com announcement. Open the source for full details.",
            "source": url,
            "sourceName": "Beyblade.com",
            "region": "Global",
            "catalog": True,
        }
    return list(records.values())


def self_test() -> None:
    fixture = """
    <a href="bx99.html">BX-99 TESTBEY 3-60F starter ¥2,000（税込） 2027.1.24発売予定</a>
    <a href="cx98.html">CX-98 TEST BEY booster ¥1,600 Scheduled for release on June 13, 2027</a>
    <a href="https://example.com/bx77.html">BX-77 not official</a>
    """
    found = parse_products(fixture)
    assert len(found) == 2, found
    assert found[0]["productCode"] == "BX-99" and found[0]["date"] == "2027-01-24", found[0]
    assert found[0].get("priceYen") == 2000, found[0]
    assert found[1]["productCode"] == "CX-98" and found[1]["date"] == "2027-06-13", found[1]
    assert names_match("Bahamut Blitz BK 1-50I Metallic Coat: Black", "CX-00 [B4 Store Exclusive]BAHAMUTBLITZ BK 1-50I Metal Coat: Black starter")
    news_found = parse_news('<a href="/news/test-story/">2026.5.13 A new official announcement</a><a href="https://example.com/news/nope">2026.5.13 Ignored outside site</a>')
    assert len(news_found) == 1 and news_found[0]["date"] == "2026-05-13", news_found
    assert news_found[0]["category"] == "Announcements", news_found[0]
    print("Release and news parser self-tests passed (dates, source filtering, categories, deduplication).")


def fetch_page(url: str) -> str:
    request = Request(url, headers={"User-Agent": USER_AGENT, "Accept-Language": "en"})
    with urlopen(request, timeout=30) as response:
        if response.status != 200:
            raise RuntimeError(f"Official page returned HTTP {response.status}: {url}")
        raw = response.read(8_000_001)
    if len(raw) > 8_000_000:
        raise RuntimeError(f"Official page exceeded the 8 MB safety limit: {url}")
    return raw.decode("utf-8", errors="replace")


def fetch_source() -> str:
    return fetch_page(SOURCE_URL)


def refresh() -> None:
    catalog_path = "catalog.json"
    with open(catalog_path, "r", encoding="utf-8") as file:
        catalog = json.load(file)
    releases = catalog.get("releases")
    if not isinstance(releases, list):
        raise RuntimeError("catalog.json has no releases list")

    products = parse_products(fetch_source())
    if len(products) < 10:
        raise RuntimeError(
            f"Only {len(products)} dated products were found; refusing to change the catalog"
        )

    news_records = catalog.setdefault("news", [])
    if not isinstance(news_records, list):
        raise RuntimeError("catalog.json news field must be an array")
    try:
        news_items = parse_news(fetch_page(NEWS_SOURCE_URL))
        if len(news_items) < 1:
            raise RuntimeError("No dated articles were found on the official news page")
    except Exception as error:
        print(f"Official Beyblade.com news refresh skipped: {error}")
        news_items = []

    today = date.today()
    release_by_id = {str(row.get("id")): row for row in releases}
    added = 0
    updated = 0
    status_changed = 0
    news_added = 0
    news_updated = 0

    for row in releases:
        if str(row.get("id", "")).startswith(AUTO_ID_PREFIX) and row.get("date"):
            expected = "Upcoming" if str(row["date"]) >= today.isoformat() else "Released"
            if row.get("status") != expected:
                row["status"] = expected
                status_changed += 1

    for product in products:
        existing_auto = release_by_id.get(product["id"])
        if existing_auto is not None:
            if existing_auto != {**existing_auto, **product}:
                existing_auto.update(product)
                updated += 1
            continue

        # Reuse a matching previously curated release where the name and code agree.
        candidates = [
            row for row in releases
            if row.get("brand") == "Takara Tomy"
            and code_matches(row, product["productCode"])
            and names_match(str(row.get("name", "")), product["name"])
        ]
        if len(candidates) == 1:
            existing = candidates[0]
            changed = False
            for key in ("date", "releaseYear", "status", "source"):
                if existing.get(key) != product[key]:
                    existing[key] = product[key]
                    changed = True
            if product.get("priceYen") and existing.get("priceYen") != product["priceYen"]:
                existing["priceYen"] = product["priceYen"]
                changed = True
            if changed:
                updated += 1
            continue

        # The published list contains historical products too; add only future dates.
        if product["date"] >= today.isoformat():
            releases.append(product)
            release_by_id[product["id"]] = product
            added += 1

    news_by_id = {str(row.get("id")): row for row in news_records}
    for item in news_items:
        existing = news_by_id.get(item["id"])
        if existing is None:
            news_records.append(item)
            news_by_id[item["id"]] = item
            news_added += 1
            continue
        changed = False
        for key in ("title", "date", "category", "source", "sourceName", "region", "catalog"):
            if existing.get(key) != item[key]:
                existing[key] = item[key]
                changed = True
        if changed:
            news_updated += 1

    source_rows = catalog.setdefault("sources", [])
    source_changed = False
    for row in (
        {
            "name": "Takara Tomy — Official BEYBLADE X Lineup (weekly refresh)",
            "url": SOURCE_URL,
            "coverage": "Official English product names and Japanese release dates for dated BEYBLADE X releases; refreshed weekly. Regional release schedules may differ.",
        },
        {
            "name": "Beyblade.com — Official Global News (weekly refresh)",
            "url": NEWS_SOURCE_URL,
            "coverage": "Dated official global Beyblade news and announcements; checked weekly. Article summaries link to the original source.",
        },
    ):
        if not any(source.get("url") == row["url"] for source in source_rows):
            source_rows.append(row)
            source_changed = True

    if added == 0 and updated == 0 and status_changed == 0 and news_added == 0 and news_updated == 0 and not source_changed:
        print(
            f"No catalog changes. Checked {len(products)} dated product pages "
            f"and {len(news_items)} official news items."
        )
        return

    catalog["updatedAt"] = today.isoformat()
    summary = catalog.setdefault("catalogSummary", {})
    summary["releaseRecords"] = len(releases)
    summary["upcomingReleaseRecords"] = sum(1 for row in releases if row.get("status") == "Upcoming")
    summary["newsRecords"] = len(news_records)
    quality = catalog.setdefault("dataQuality", {})
    record_counts = quality.setdefault("recordCounts", {})
    record_counts["releases"] = len(releases)
    record_counts["news"] = len(news_records)
    duplicate_ids = quality.setdefault("duplicateIds", {})
    release_ids = [str(row.get("id", "")) for row in releases]
    news_ids = [str(row.get("id", "")) for row in news_records]
    duplicate_ids["releases"] = len(release_ids) - len(set(release_ids))
    duplicate_ids["news"] = len(news_ids) - len(set(news_ids))
    missing_sources = quality.setdefault("recordsMissingSources", {})
    missing_sources["releases"] = sum(1 for row in releases if not row.get("source"))
    missing_sources["news"] = sum(1 for row in news_records if not row.get("source"))

    with open(catalog_path, "w", encoding="utf-8", newline="\n") as file:
        json.dump(catalog, file, ensure_ascii=False, indent=2)
        file.write("\n")
    print(
        f"Checked {len(products)} official product pages and {len(news_items)} news items; "
        f"releases added {added}, updated {updated}, status changes {status_changed}; "
        f"news added {news_added}, updated {news_updated}."
    )

if __name__ == "__main__":
    if "--self-test" in sys.argv:
        self_test()
    else:
        refresh()
