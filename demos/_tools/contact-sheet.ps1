param(
  [string]$Dir = "demos/griffin-landscaping/img",
  [string]$Out = "demos/_shots/griffin-contact.jpg",
  [int]$Cols = 5,
  [int]$Cell = 240
)

Add-Type -AssemblyName System.Drawing

$files = Get-ChildItem $Dir -File | Where-Object { $_.Extension -match 'jpg|jpeg|png|gif' } | Sort-Object Name
$rows = [math]::Ceiling($files.Count / $Cols)
$labelH = 22
$sheet = New-Object System.Drawing.Bitmap ($Cols * $Cell), ($rows * ($Cell + $labelH))
$g = [System.Drawing.Graphics]::FromImage($sheet)
$g.Clear([System.Drawing.Color]::FromArgb(24, 24, 24))
$g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$font = New-Object System.Drawing.Font "Consolas", 11
$brush = [System.Drawing.Brushes]::White

for ($i = 0; $i -lt $files.Count; $i++) {
  $f = $files[$i]
  $img = [System.Drawing.Image]::FromFile($f.FullName)
  $col = $i % $Cols
  $row = [math]::Floor($i / $Cols)
  $boxW = $Cell - 10
  $boxH = $Cell - 10
  $scale = [math]::Min($boxW / $img.Width, $boxH / $img.Height)
  $w = [int]($img.Width * $scale)
  $h = [int]($img.Height * $scale)
  $x = $col * $Cell + [int](($Cell - $w) / 2)
  $y = $row * ($Cell + $labelH) + [int](($boxH - $h) / 2)
  $g.DrawImage($img, $x, $y, $w, $h)
  $g.DrawString("$($f.BaseName)  $($img.Width)x$($img.Height)", $font, $brush, ($col * $Cell + 6), ($row * ($Cell + $labelH) + $Cell - 4))
  $img.Dispose()
}

$sheet.Save((Join-Path (Get-Location) $Out), [System.Drawing.Imaging.ImageFormat]::Jpeg)
$g.Dispose(); $sheet.Dispose()
Write-Output "sheet: $Out  ($($files.Count) files)"