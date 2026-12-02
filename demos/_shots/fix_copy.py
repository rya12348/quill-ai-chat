# -*- coding: utf-8 -*-
p = "demos/general-paving/index.html"
s = open(p, encoding="utf-8").read()

html_pairs = [
# counties, not county
("Driveways, parking lots and roads in Hartford and Middlesex County. We do the excavation",
 "Driveways, parking lots and roads in Hartford and Middlesex counties. We do the excavation"),
("Driveways, parking lots and roads in Hartford and Middlesex County. Excavation, drainage",
 "Driveways, parking lots and roads in Hartford and Middlesex counties. Excavation, drainage"),

# the dangling wisdom sentence -> information
("<p>A crew that sets pipe for a subdivision knows what has to happen under a driveway before the first load of asphalt arrives.</p>",
 "<p>Both halves of the business run out of the same yard. A driveway needs drainage, gravel and asphalt. A subdivision road needs the same things, in larger quantities.</p>"),

# drop the restatement
("<p>Water gets into the subgrade, the soil softens, and the asphalt over it cracks. Patching a driveway like that is a temporary fix. The base is the problem.</p>",
 "<p>Water gets into the subgrade, the soil softens, and the asphalt over it cracks. Patching a driveway like that is a temporary fix.</p>"),

# heading already says it
('<p class="work__note">Every photo on this page is from a job we did.</p>', ""),

# do not repeat the cover deck
("<h2>Driveways, parking lots and roads.</h2>",
 "<h2>Seven kinds of work.</h2>"),

# "still" claims continuity of address their site does not
("<p>Family-owned, and still working out of the Cromwell Avenue yard. Jobs run from a thousand dollars to four million.</p>",
 "<p>The company is family-owned and works out of the Cromwell Avenue yard. Jobs run from a thousand dollars to four million.</p>"),
]

for old, new in html_pairs:
    n = s.count(old)
    assert n == 1, ("HTML", n, old[:60])
    s = s.replace(old, new)
open(p, "w", encoding="utf-8").write(s)

c = "demos/general-paving/styles.css"
t = open(c, encoding="utf-8").read()

css_pairs = [
("  max-width:23em;\n  font-weight:400;\n}",
 "  max-width:23em;\n  font-weight:400;\n  text-wrap:balance;\n}"),

("  font-size:12.5px;\n  letter-spacing:0;\n  text-transform:none;\n  font-weight:400;\n  line-height:1.5;\n  color:var(--muted);\n  text-align:right;\n}",
 "  font-size:12.5px;\n  letter-spacing:0;\n  text-transform:none;\n  font-weight:400;\n  line-height:1.5;\n  color:var(--muted);\n  text-align:right;\n  text-wrap:pretty;\n}"),

(".timeline p{max-width:34ch;font-size:14.5px;line-height:1.55;color:var(--body-ink)}",
 ".timeline p{max-width:34ch;font-size:14.5px;line-height:1.55;color:var(--body-ink);text-wrap:pretty}"),

("  color:var(--body-ink);\n  transition:color .22s ease;\n}",
 "  color:var(--body-ink);\n  transition:color .22s ease;\n  text-wrap:pretty;\n}"),

# remove the now-unused work note
(".work__note{\n  grid-column:9/13;\n  align-self:end;\n  max-width:30ch;\n  font-size:13px;\n  line-height:1.55;\n  color:var(--muted);\n}\n\n", ""),

("  .work__note,.services__note{grid-column:9/13}",
 "  .services__note{grid-column:9/13}"),

("  .work__head h2,.work__note,.services__head h2,.services__note{grid-column:1/-1}",
 "  .work__head h2,.services__head h2,.services__note{grid-column:1/-1}"),

("  .work__note,.services__note{margin-top:18px}",
 "  .services__note{margin-top:18px}"),
]

for old, new in css_pairs:
    n = t.count(old)
    assert n == 1, ("CSS", n, old[:60])
    t = t.replace(old, new)
open(c, "w", encoding="utf-8").write(t)

print("html + css updated")
