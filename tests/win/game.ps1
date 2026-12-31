# 가짜 타르코프 창: 제목이 같은 테두리 없는 전체 크기 창. 시키는 그림을 보여 주고, 받은 클릭과 글쇠를 적는다.
param([string]$dir)
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$f = New-Object Windows.Forms.Form; $f.Text = 'EscapeFromTarkov'; $f.FormBorderStyle = 'None'; $f.StartPosition = 'Manual'; $f.Bounds = [Windows.Forms.Screen]::PrimaryScreen.Bounds; $f.KeyPreview = $true; $f.BackColor = [Drawing.Color]::Black; $f.BackgroundImageLayout = 'Stretch'
$log = Join-Path $dir 'got.txt'; Set-Content $log ''
$f.Add_MouseDown({ param($s, $e) Add-Content $log "click $($e.X) $($e.Y)" }); $f.Add_KeyDown({ param($s, $e) Add-Content $log "key $($e.KeyCode)" })
$script:last = ''; $t = New-Object Windows.Forms.Timer; $t.Interval = 100
$t.Add_Tick({ $c = Join-Path $dir 'show.txt'; if (Test-Path $c) { $v = (Get-Content $c -Raw).Trim(); if ($v -ne $script:last) { $script:last = $v; if ($v -eq 'quit') { $f.Close() } else { $f.BackgroundImage = [Drawing.Image]::FromFile($v) } } } })
$t.Start(); [Windows.Forms.Application]::Run($f)
