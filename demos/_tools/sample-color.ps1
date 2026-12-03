param(
  [string]$In = "demos/griffin-landscaping/img/logo.png",
  [int]$X1 = 60, [int]$Y1 = 78, [int]$X2 = 200, [int]$Y2 = 84
)

Add-Type -AssemblyName System.Drawing
$bmp = [System.Drawing.Bitmap]::FromFile((Resolve-Path $In))
$r = 0; $g = 0; $b = 0; $n = 0

for ($x = $X1; $x -lt $X2; $x++) {
  for ($y = $Y1; $y -lt $Y2; $y++) {
    $c = $bmp.GetPixel($x, $y)
    $r += $c.R; $g += $c.G; $b += $c.B; $n++
  }
}

$avg = '{0:X2}{1:X2}{2:X2}' -f [int]($r / $n), [int]($g / $n), [int]($b / $n)
Write-Output "#$avg"
$bmp.Dispose()