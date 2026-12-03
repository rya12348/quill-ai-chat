Add-Type -AssemblyName System.Drawing

function New-Sheet($folder, $out, $cols) {
  $files = Get-ChildItem $folder -File | Where-Object { $_.Extension -match '^\.(jpg|jpeg|png)$' } | Sort-Object Name
  if (-not $files) { Write-Output "no files in $folder"; return }
  $cellW = 300; $cellH = 220; $pad = 8
  $rows = [math]::Ceiling($files.Count / $cols)
  $bmp = New-Object System.Drawing.Bitmap(($cellW + $pad) * $cols, ($cellH + $pad) * $rows)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.Clear([System.Drawing.Color]::FromArgb(30,30,30))
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $i = 0
  foreach ($f in $files) {
    $img = [System.Drawing.Image]::FromFile($f.FullName)
    $x = ($i % $cols) * ($cellW + $pad) + $pad
    $y = [math]::Floor($i / $cols) * ($cellH + $pad) + $pad
    $scale = [math]::Min($cellW / $img.Width, ($cellH - 24) / $img.Height)
    $w = [int]($img.Width * $scale); $h = [int]($img.Height * $scale)
    $g.DrawImage($img, $x, $y, $w, $h)
    $font = New-Object System.Drawing.Font('Consolas', 10)
    $g.DrawString(("{0} {1}x{2}" -f $f.Name, $img.Width, $img.Height), $font, [System.Drawing.Brushes]::White, $x, ($y + $h + 2))
    $font.Dispose(); $img.Dispose()
    $i++
  }
  $g.Dispose()
  $bmp.Save($out, [System.Drawing.Imaging.ImageFormat]::Jpeg)
  $bmp.Dispose()
  Write-Output ("{0}: {1} files" -f $out, $files.Count)
}

New-Sheet 'C:\Users\DELL\AppData\Local\Temp\mts' 'C:\Users\DELL\.config\freebuff-desktop\local-projects\75c0b67e-09b2-49d0-afcc-6fa5fab89fcc\demos\_shots\mts-sheet.jpg' 4
New-Sheet 'C:\Users\DELL\AppData\Local\Temp\brt' 'C:\Users\DELL\.config\freebuff-desktop\local-projects\75c0b67e-09b2-49d0-afcc-6fa5fab89fcc\demos\_shots\brt-sheet.jpg' 4
