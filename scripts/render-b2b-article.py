"""Render the authored guide with the workspace's Markdown-It installation."""

import json
import re
import sys
import unicodedata

from markdown_it import MarkdownIt


source = sys.stdin.read()
markdown = MarkdownIt("commonmark", {"html": False}).enable("table")
tokens = markdown.parse(source)
headings = []
seen = set()
for index, token in enumerate(tokens):
    if token.type != "heading_open":
        continue
    title = tokens[index + 1].content
    folded = unicodedata.normalize("NFKD", title)
    folded = "".join(c for c in folded if not unicodedata.combining(c))
    slug = re.sub(r"[^a-z0-9]+", "-", folded.lower()).strip("-")
    candidate = slug
    suffix = 2
    while candidate in seen:
        candidate = f"{slug}-{suffix}"
        suffix += 1
    seen.add(candidate)
    token.attrSet("id", candidate)
    if token.tag == "h2":
        headings.append({"id": candidate, "title": title})

print(json.dumps({"html": markdown.renderer.render(tokens, markdown.options, {}), "headings": headings}, ensure_ascii=False))
