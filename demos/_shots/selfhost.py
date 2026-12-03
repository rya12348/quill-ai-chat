import re, os, urllib.request

UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")
URL = ("https://fonts.googleapis.com/css2?family=Archivo:wght@400;500;600"
       "&family=Fraunces:ital,opsz,wght@0,9..144,300..600;1,9..144,300..600&display=swap")

SITE = "demos/general-paving"
FONTS = os.path.join(SITE, "fonts")
os.makedirs(FONTS, exist_ok=True)

req = urllib.request.Request(URL, headers={"User-Agent": UA})
css = urllib.request.urlopen(req).read().decode("utf-8")

blocks = re.findall(r"@font-face\s*\{[^}]*\}", css)
out = []
for b in blocks:
    if "U+0000-00FF" not in b:
        continue
    fam = re.search(r"font-family:\s*'([^']+)'", b).group(1)
    sty = re.search(r"font-style:\s*(\w+)", b).group(1)
    wgt = re.search(r"font-weight:\s*([^;]+);", b).group(1).strip()
    src = re.search(r"url\((https://[^)]+)\)", b).group(1)
    name = "%s-%s-%s.woff2" % (fam.lower(), sty, wgt.replace(" ", "-"))
    data = urllib.request.urlopen(urllib.request.Request(src, headers={"User-Agent": UA})).read()
    with open(os.path.join(FONTS, name), "wb") as f:
        f.write(data)
    print("wrote", name, len(data) // 1024, "KB")
    out.append(b.replace(src, "fonts/" + name))

with open(os.path.join(SITE, "fonts.css"), "w", encoding="utf-8") as f:
    f.write("/* self-hosted latin subsets */\n" + "\n".join(out) + "\n")
print("fonts.css blocks:", len(out))
