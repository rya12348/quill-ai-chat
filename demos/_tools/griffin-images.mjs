// Pull the full-size project photos off Griffin Landscaping's current site.
// The live pages reference *_mod_W_H thumbs; dropping that suffix returns the original.
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

const BASE = "http://www.johnmorrisconsulting.com/GriffinLandscaping/";
const OUT = "demos/griffin-landscaping/img";

const PAGES = [
  ["home", "page_home.html"],
  ["walls", "page_walls.html"],
  ["walkways", "page_walkways.html"],
  ["patios", "page_patios.html"],
  ["poolscapes", "page_poolscapes.html"],
  ["steps", "page_steps__landings.html"],
  ["lawns", "page_lawns.html"],
  ["contact", "page_contacts.html"],
];

const seen = new Set();
await mkdir(OUT, { recursive: true });

let saved = 0;
for (const [slug, file] of PAGES) {
  let html = "";
  try {
    const res = await fetch(BASE + file);
    html = await res.text();
  } catch (err) {
    console.log(`skip ${slug}: ${err.message}`);
    continue;
  }

  const srcs = [...html.matchAll(/src=["']?([^"' >]+)["']?/gi)].map((m) => m[1]);
  let n = 0;

  for (const raw of srcs) {
    if (!/\.(jpe?g|png|gif)$/i.test(raw)) continue;
    if (/pixel\.gif$/i.test(raw)) continue;

    const full = raw.replace(/_mod_\d+_\d+(\.[a-z]+)$/i, "$1");
    if (seen.has(full)) continue;
    seen.add(full);

    const url = new URL(full, BASE).href;
    try {
      const res = await fetch(url);
      if (!res.ok) continue;
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 3000) continue;
      const ext = (url.match(/\.(jpe?g|png|gif)$/i) || [, "jpg"])[1].toLowerCase();
      n += 1;
      const name = `${slug}-${String(n).padStart(2, "0")}.${ext}`;
      await writeFile(join(OUT, name), buf);
      saved += 1;
      console.log(`${name}\t${(buf.length / 1024).toFixed(0)}kb\t${url}`);
    } catch (err) {
      console.log(`fail ${url}: ${err.message}`);
    }
  }
}

console.log(`\n${saved} images in ${OUT}`);