# -*- coding: utf-8 -*-
p = "demos/general-paving/index.html"
s = open(p, encoding="utf-8").read()

pairs = [
# site development started in 1980, not 1959
("<p>Paving and site development in Hartford County since 1959.</p>",
 "<p>Paving in Hartford County since 1959. Site development since 1980.</p>"),

# "as well as" -> "too"
("We do the excavation, drainage and gravel base as well as the asphalt.</p>",
 "We do the excavation, drainage and gravel base too.</p>"),

# "in larger quantities" -> how it is said aloud
("A subdivision road needs the same things, in larger quantities.</p>",
 "A subdivision road needs the same things, just more of it.</p>"),
]

for old, new in pairs:
    n = s.count(old)
    assert n == 1, ("HTML", n, old[:60])
    s = s.replace(old, new)
open(p, "w", encoding="utf-8").write(s)

c = "demos/general-paving/styles.css"
t = open(c, encoding="utf-8").read()

css_pairs = [
# colophon deleted, rule is dead
(".foot__legal{font-size:10.5px;letter-spacing:.06em}\n", ""),
# body already sets text-wrap, it inherits
("  color:var(--muted);\n  text-align:right;\n  text-wrap:pretty;\n}", "  color:var(--muted);\n  text-align:right;\n}"),
(";color:var(--body-ink);text-wrap:pretty}", ";color:var(--body-ink)}"),
("  transition:color .22s ease;\n  text-wrap:pretty;\n}", "  transition:color .22s ease;\n}"),
("  max-width:26em;\n  font-weight:400;\n  text-wrap:pretty;\n}", "  max-width:26em;\n  font-weight:400;\n}"),
]

for old, new in css_pairs:
    n = t.count(old)
    assert n == 1, ("CSS", n, old[:60])
    t = t.replace(old, new)
open(c, "w", encoding="utf-8").write(t)

print("copy and css corrected")
