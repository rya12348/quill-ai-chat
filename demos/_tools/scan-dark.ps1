param([string]$In = "demos/griffin-landscaping/img/home-01.gif")

Add-Type -AssemblyName System.Drawing
$bmp = [System.Drawing.Bitmap]::FromFile((Resolve-Path $In))

for ($y = 0; $y -lt $bmp.Height; $y++) {
  $count = 0
  for ($x = 0; $x -lt 70; $x++) {
    $c = $bmp.GetPixel($x, $y)
    if ($c.R -lt 110 -and $c.G -lt 110 -and $c.B -lt 110) { $count++ }
  }
  if ($count -gt 0) { Write-Output "y=$y dark=$count" }
}

$bmp.Dispose()