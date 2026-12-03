# -*- coding: utf-8 -*-
p = "demos/general-paving/index.html"
s = open(p, encoding="utf-8").read()

pairs = [
("<title>General Paving Corp. \u2014 Rocky Hill, Connecticut, since 1959</title>",
 "<title>General Paving Corp., Rocky Hill, Connecticut, since 1959</title>"),

('<meta name="description" content="General Paving and Construction Corp. builds driveways, parking lots and roads in Hartford and Middlesex County, Connecticut. Excavation, gravel base, drainage and hot-mix asphalt from one family-owned crew since 1959.">',
 '<meta name="description" content="General Paving and Construction Corp. builds driveways, parking lots and roads in Hartford and Middlesex counties. The company does excavation, drainage, gravel base and asphalt, and has been family-owned in Rocky Hill since 1959.">'),

('<meta property="og:description" content="Driveways, parking lots and roads in Hartford and Middlesex County \u2014 and everything that has to happen underneath them first. Rocky Hill, Connecticut, since 1959.">',
 '<meta property="og:description" content="Driveways, parking lots and roads in Hartford and Middlesex County. Excavation, drainage, gravel base and asphalt, all by the same company. Rocky Hill, Connecticut, since 1959.">'),

('<p class="cover__deck">Driveways, parking lots and roads in Hartford and Middlesex County \u2014 and everything that has to happen underneath them first.</p>',
 '<p class="cover__deck">Driveways, parking lots and roads in Hartford and Middlesex County. We do the excavation, drainage and gravel base as well as the asphalt.</p>'),

("<p>General Paving and Construction Corp. is family-owned, and has been since 1959. The yard is on Cromwell Avenue in Rocky Hill.</p>",
 "<p>General Paving and Construction Corp. has been family-owned since 1959. The yard is on Cromwell Avenue in Rocky Hill.</p>"),

("<p class=\"standfirst\">Three generations of Hartford County customers have called the same number to have a driveway torn out and put back. We also build the roads those driveways connect to.</p>",
 "<p class=\"standfirst\">We've been putting in driveways around Hartford County since 1959. We also build the roads they lead onto.</p>"),

("<p>The company started with driveways for homeowners, developers and private contractors in Hartford County. In 1980 it added site development \u2014 road construction, excavation, storm drainage, sanitary sewers and water mains \u2014 and has run both sides of the business ever since.</p>",
 "<p>The company started in 1959, paving driveways for homeowners, developers and contractors in Hartford County. In 1980 it added road construction, excavation, storm drainage, sanitary sewers and water mains. It has done both ever since.</p>"),

("<p>That range is the useful part. A crew that sets pipe for a subdivision knows what has to happen under a driveway before the first ton of asphalt arrives.</p>",
 "<p>A crew that sets pipe for a subdivision knows what has to happen under a driveway before the first load of asphalt arrives.</p>"),

('<figcaption>Fig. 1 \u2014 A driveway in section. Depths are typical for a residential drive; a lot carrying plow trucks is built heavier. The order does not change.</figcaption>',
 '<figcaption>Fig. 1 \u2014 A driveway in section. Depths are typical for a residential drive. A lot carrying plow trucks is built heavier.</figcaption>'),

('<p class="lead">A driveway fails from the bottom up.</p>',
 '<p class="lead">Most driveway failures start in the base.</p>'),

("<p>Water reaches the subgrade, the subgrade softens, and the asphalt above it cracks. That is why patching a driveway built on bad base is a subscription rather than a repair.</p>",
 "<p>Water gets into the subgrade, the soil softens, and the asphalt over it cracks. Patching a driveway like that is a temporary fix. The base is the problem.</p>"),

("<p>So the work starts below the surface: excavate, grade, stone, compact. On a residential drive that means six to eight inches of compacted gravel. On a lot taking plow trucks it means more, and a drainage plan to go with it.</p>",
 "<p>So the work starts underneath. We excavate, grade, stone and compact. A residential drive takes six to eight inches of compacted gravel. A lot that carries plow trucks takes more, and a drainage plan to go with it.</p>"),

("<p>The blacktop is the cheapest layer and the only one you can see. It is laid hot and rolled before it cools.</p>",
 "<p>The asphalt is the cheapest part and the only part you can see. It goes down hot and gets rolled before it cools.</p>"),

('<p class="section__pull">Ask what is under it before you ask what it costs.</p>',
 "<p class=\"section__pull\">We'll tell you what's under it before we give you a price.</p>"),

('<p class="work__note">Every picture on this page came off one of our jobs. No stock, no renders.</p>',
 '<p class="work__note">Every photo on this page is from a job we did.</p>'),

("<figcaption><span>Fig. 2</span>Road resurfacing. Paver, roller, and a crew working the edges by hand.</figcaption>",
 "<figcaption><span>Fig. 2</span>Resurfacing a residential street. Paver, roller, and a crew on the edges.</figcaption>"),

("<figcaption><span>Fig. 4</span>Compaction is the whole job. Everything above it is decoration.</figcaption>",
 "<figcaption><span>Fig. 4</span>Compacting behind the paver.</figcaption>"),

("<figcaption><span>Fig. 5</span>Grading and prep before anything black goes down.</figcaption>",
 "<figcaption><span>Fig. 5</span>Grading before paving.</figcaption>"),

("<figcaption><span>Fig. 6</span>Edge work. The machine cannot reach the last foot.</figcaption>",
 "<figcaption><span>Fig. 6</span>Edge work. The machine can't reach the last foot.</figcaption>"),

("<figcaption><span>Fig. 7</span>A finished lot, catch basin set and working.</figcaption>",
 "<figcaption><span>Fig. 7</span>A finished lot, with the catch basin set.</figcaption>"),

("<h2>Seven kinds of work. One crew.</h2>",
 "<h2>Driveways, parking lots and roads.</h2>"),

('<p class="services__note">Residential, commercial and municipal, priced from the smallest patch to a road built from the ground up.</p>',
 '<p class="services__note">Residential, commercial and municipal work. Some jobs are a patch; some are a road built from the ground up.</p>'),

("<p>New asphalt, replacement and widening. Excavated, stoned, compacted, then rolled \u2014 not laid over whatever was already there.</p>",
 "<p>New asphalt, replacement and widening. We take out the old surface, fix the base, and pave.</p>"),

("<p>Commercial lots, entries and aprons, including islands, line striping and the drainage that keeps them from flooding.</p>",
 "<p>Commercial lots, entrances and aprons, including islands, line striping and drainage.</p>"),

("<p>Patching, crack filling, overlays and sealcoat for a surface that is tired rather than finished.</p>",
 "<p>Patching, crack filling, overlays and sealcoat, when the surface is worn but the base is sound.</p>"),

("<p>Catch basins, pipe and trench work. The part of a road job nobody photographs and everybody needs.</p>",
 "<p>Catch basins, pipe and trench work for roads, lots and subdivisions.</p>"),

("<h2>Sixty-seven years, one yard.</h2>",
 "<h2>Sixty-seven years.</h2>"),

("<p>The company starts, paving driveways for Hartford County homeowners, developers and private contractors.</p>",
 "<p>The company starts out paving driveways for homeowners, developers and contractors in Hartford County.</p>"),

("<p>Site development is added: road construction, excavation, storm drainage, sanitary sewers and water mains.</p>",
 "<p>Road construction, excavation, storm drainage, sanitary sewers and water mains are added.</p>"),

("<p>Still family-owned. Working out of the yard on Cromwell Avenue, and running jobs from a thousand dollars to four million.</p>",
 "<p>Family-owned, working out of the Cromwell Avenue yard, taking jobs from a thousand dollars to four million.</p>"),

('<span class="scale__note">One of the few companies in the state diversified enough to price both ends of the line.</span>',
 '<span class="scale__note">Few companies in Connecticut will price both ends of that line.</span>'),

("<p>Call the yard and you get a person who can price the job. If a photograph of the driveway is easier than a description, send one.</p>",
 "<p>Call the yard and you'll get someone who can price it. If a photo of the driveway is easier than a description, send one.</p>"),

('<p class="foot__legal">Typeset in Fraunces &amp; Archivo</p>',
 '<p class="foot__legal">Set in Fraunces and Archivo</p>'),
]

for old, new in pairs:
    n = s.count(old)
    assert n == 1, (n, old[:70])
    s = s.replace(old, new)

open(p, "w", encoding="utf-8").write(s)
print("replaced", len(pairs), "passages")
