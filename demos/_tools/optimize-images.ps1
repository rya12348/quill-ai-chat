Add-Type -AssemblyName System.Drawing

$dir = Join-Path (Get-Location) 'demos/griffin-landscaping/img'
$codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
if (-not $codec) { throw 'No JPEG encoder' }

function Save-Jpeg($image, $path, $quality) {
  $ep = New-Object System.Drawing.Imaging.EncoderParameters(1)
  $ep.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality, [long]$quality)
  $bmp = New-Object System.Drawing.Bitmap($image.Width, $image.Height, [System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.DrawImage($image, 0, 0, $image.Width, $image.Height)
  $g.Dispose()
  $bmp.Save($path, $codec, $ep)
  $bmp.Dispose()
  $ep.Dispose()
}

$before = 0
$after = 0

# 1. re-encode the existing JPEG photos at 82
Get-ChildItem $dir -Filter *.jpg | ForEach-Object {
  $before += $_.Length
  $img = [System.Drawing.Image]::FromFile($_.FullName)
  $tmp = $_.FullName + '.tmp.jpg'
  Save-Jpeg $img $tmp 82
  $img.Dispose()
  Move-Item -Force $tmp $_.FullName
  $after += (Get-Item $_.FullName).Length
}

# 2. the old site served photos as GIF; convert them to JPEG
Get-ChildItem $dir -Filter *.gif | ForEach-Object {
  $before += $_.Length
  $out = Join-Path $dir ($_.BaseName + '.jpg')
  $img = [System.Drawing.Image]::FromFile($_.FullName)
  Save-Jpeg $img $out 84
  $img.Dispose()
  Remove-Item $_.FullName
  $after += (Get-Item $out).Length
  Write-Output ("{0} -> {1}.jpg" -f $_.Name, $_.BaseName)
}

# 3. 1200x630 social preview cropped from the hero photograph
$src = [System.Drawing.Image]::FromFile((Join-Path $dir 'home-02.jpg'))
$og = New-Object System.Drawing.Bitmap(1200, 630, [System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
$g = [System.Drawing.Graphics]::FromImage($og)
$g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
$cropH = [int][math]::Round($src.Width / (1200 / 630))
$cropY = [int](($src.Height - $cropH) / 2)
$srcRect = New-Object System.Drawing.Rectangle(0, $cropY, $src.Width, $cropH)
$dstRect = New-Object System.Drawing.Rectangle(0, 0, 1200, 630)
$g.DrawImage($src, $dstRect, $srcRect, [System.Drawing.GraphicsUnit]::Pixel)
$g.Dispose()
$ep = New-Object System.Drawing.Imaging.EncoderParameters(1)
$ep.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality, [long]86)
$og.Save((Join-Path $dir 'og.jpg'), $codec, $ep)
$og.Dispose(); $ep.Dispose(); $src.Dispose()

Write-Output ("TOTAL: {0:N0} KB -> {1:N0} KB" -f ($before / 1KB), ($after / 1KB))
Write-Output ("FILES: {0}" -f (Get-ChildItem $dir | Measure-Object).Count)
