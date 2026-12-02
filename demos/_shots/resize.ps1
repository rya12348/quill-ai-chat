param(
  [string]$In,
  [string]$Out,
  [int]$Width = 1000,
  [int]$Quality = 82
)

Add-Type -AssemblyName System.Drawing

$img = [System.Drawing.Image]::FromFile((Resolve-Path $In))
$ratio = $Width / $img.Width
$h = [int]($img.Height * $ratio)
if ($h -gt 20000) { $h = 20000 }

$bmp = New-Object System.Drawing.Bitmap $Width, $h
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$g.DrawImage($img, 0, 0, $Width, $h)

$codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
$params = New-Object System.Drawing.Imaging.EncoderParameters 1
$params.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter ([System.Drawing.Imaging.Encoder]::Quality), $Quality

$bmp.Save((Join-Path (Get-Location) $Out), $codec, $params)
$g.Dispose(); $bmp.Dispose(); $img.Dispose()
Write-Output "wrote $Out ${Width}x$h"