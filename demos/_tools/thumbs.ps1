Add-Type -AssemblyName System.Drawing

$root = 'C:\Users\DELL\.config\freebuff-desktop\local-projects\75c0b67e-09b2-49d0-afcc-6fa5fab89fcc'
$outDir = Join-Path $root 'demos\_shots\src'
New-Item -ItemType Directory -Force -Path $outDir | Out-Null

$codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
$ep = New-Object System.Drawing.Imaging.EncoderParameters(1)
$ep.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality, [long]82)

$folders = @('C:\Users\DELL\AppData\Local\Temp\mts', 'C:\Users\DELL\AppData\Local\Temp\brt')
foreach ($folder in $folders) {
  foreach ($f in (Get-ChildItem -Path $folder -File)) {
    if ($f.Extension -notmatch '^\.(jpg|jpeg|png)$') { continue }
    $img = [System.Drawing.Image]::FromFile($f.FullName)
    $max = 700
    $scale = [math]::Min(1.0, $max / [double]$img.Width)
    $w = [int]($img.Width * $scale)
    $h = [int]($img.Height * $scale)
    $bmp = New-Object System.Drawing.Bitmap($w, $h, [System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.DrawImage($img, 0, 0, $w, $h)
    $g.Dispose()
    $name = (Split-Path $folder -Leaf) + '-' + $f.BaseName + '.jpg'
    $bmp.Save((Join-Path $outDir $name), $codec, $ep)
    $bmp.Dispose()
    $img.Dispose()
    Write-Output ("{0} <- {1} {2}x{3}" -f $name, $f.Name, $img.Width, $img.Height)
  }
}
$ep.Dispose()
