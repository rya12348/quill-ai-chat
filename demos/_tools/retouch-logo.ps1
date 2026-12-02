param(
  [string]$In = "demos/griffin-landscaping/img/home-01.gif",
  [string]$Out = "demos/griffin-landscaping/img/logo.png"
)

Add-Type -AssemblyName System.Drawing

$img = [System.Drawing.Image]::FromFile((Resolve-Path $In))
$bmp = New-Object System.Drawing.Bitmap 250, 84
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality

# Base: the panel up to y=84, which drops the "250" badge at the bottom corner.
$g.DrawImage($img, (New-Object System.Drawing.Rectangle 0, 0, 250, 84), (New-Object System.Drawing.Rectangle 0, 0, 250, 84), [System.Drawing.GraphicsUnit]::Pixel)

# No retouching: the tailgate handle sits above the LANDSCAPING lettering, so
# filling it would either clip the wordmark or leave a flat patch. The crop
# above the badge is the honest version of the real logo.

$bmp.Save((Join-Path (Get-Location) $Out), [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose(); $bmp.Dispose(); $img.Dispose()
Write-Output "wrote $Out"