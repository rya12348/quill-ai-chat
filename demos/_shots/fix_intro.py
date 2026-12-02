# -*- coding: utf-8 -*-
p = "demos/general-paving/index.html"
s = open(p, encoding="utf-8").read()

pairs = [
# shorter standfirst, so it sets in two lines instead of three balanced ones
("<p class=\"standfirst\">We've been putting in driveways around Hartford County since 1959. We also build the roads they lead onto.</p>",
 "<p class=\"standfirst\">We've paved driveways in Hartford County since 1959. We also build the roads they lead onto.</p>"),

# no second 1959, and a longer right-hand column
("<p>The company started in 1959, paving driveways for homeowners, developers and contractors in Hartford County. In 1980 it added road construction, excavation, storm drainage, sanitary sewers and water mains. It has done both ever since.</p>",
 "<p>The company started by paving driveways for homeowners, developers and contractors in Hartford County. In 1980 it added road construction, excavation, storm drainage, sanitary sewers and water mains.</p>"),

# footer: Hartford County is what their site supports; drop the designer's colophon
("<p>Paving and site development in Rocky Hill, Connecticut since 1959.</p>",
 "<p>Paving and site development in Hartford County since 1959.</p>"),
('<p class="foot__legal">Set in Fraunces and Archivo</p>', ""),

# meta: family ownership is since 1959, the address is current
("and has been family-owned in Rocky Hill since 1959.",
 "and has been family-owned since 1959."),
]

for old, new in pairs:
    n = s.count(old)
    assert n == 1, ("HTML", n, old[:60])
    s = s.replace(old, new)
open(p, "w", encoding="utf-8").write(s)

c = "demos/general-paving/styles.css"
t = open(c, encoding="utf-8").read()

css_pairs = [
# two lines at 1440, no balanced slogans
("  font-size:clamp(24px,2.9vw,38px);\n  line-height:1.16;\n  letter-spacing:-.022em;\n  max-width:23em;\n  font-weight:400;\n  text-wrap:balance;\n}",
 "  font-size:clamp(22px,2.4vw,33px);\n  line-height:1.18;\n  letter-spacing:-.02em;\n  max-width:27em;\n  font-weight:400;\n  text-wrap:pretty;\n}"),

# the skip target must not draw a rule around the whole document
(":focus-visible{outline:2px solid currentColor;outline-offset:3px}",
 ":focus-visible{outline:2px solid currentColor;outline-offset:3px}\n#main:focus{outline:none}"),

# no-op declarations
(".scale__note{\n  max-width:none;\n", ".scale__note{\n"),
("  .spec li:hover{padding-left:0;padding-right:0}\n", ""),
]

for old, new in css_pairs:
    n = t.count(old)
    assert n == 1, ("CSS", n, old[:60])
    t = t.replace(old, new)
open(c, "w", encoding="utf-8").write(t)

print("intro, footer, meta and skip link updated")
