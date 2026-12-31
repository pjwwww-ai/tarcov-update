# 가짜 타르코프 창: 제목이 같은 테두리 없는 전체 크기 창. 시키는 그림이나 1인칭 영상(.bin)을 보여 주고, 받은 클릭과 글쇠를 적는다.
param([string]$dir)
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -ReferencedAssemblies System.Windows.Forms, System.Drawing -TypeDefinition @'
using System; using System.IO; using System.Drawing; using System.Drawing.Drawing2D; using System.Windows.Forms; using System.Collections.Generic; using System.Diagnostics;
public class GameForm : Form {
 List<Bitmap> film; Stopwatch w; int at = -1; Timer t = new Timer(); Font f = new Font("Arial", 9);
 public GameForm() { DoubleBuffered = true; SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.UserPaint | ControlStyles.OptimizedDoubleBuffer, true); t.Interval = 10; t.Tick += (s, e) => { int i = Math.Min(film.Count - 1, (int)(w.ElapsedMilliseconds / 50)); if (i != at) { at = i; Invalidate(); } }; }
 // 처음 1.5초는 첫 장에 멈춰 있다가 1초에 20장씩 튼다
 public void Play(string p) { film = new List<Bitmap>(); using (var r = new BinaryReader(File.OpenRead(p))) { int n = r.ReadInt32(); for (int i = 0; i < n; i++) { var m = new MemoryStream(r.ReadBytes(r.ReadInt32())); film.Add(new Bitmap(Image.FromStream(m))); } } at = 0; Invalidate(); w = new Stopwatch(); }
 public void Go() { w.Start(); t.Start(); }
 public void Stop() { t.Stop(); film = null; Invalidate(); }
 protected override void OnPaint(PaintEventArgs e) { base.OnPaint(e); if (film == null) return; var g = e.Graphics; g.InterpolationMode = InterpolationMode.Bilinear; g.PixelOffsetMode = PixelOffsetMode.Half; g.DrawImage(film[Math.Max(0, at)], 0, 0, ClientSize.Width, ClientSize.Height); }
}
'@
$f = New-Object GameForm; $f.Text = 'EscapeFromTarkov'; $f.FormBorderStyle = 'None'; $f.StartPosition = 'Manual'; $f.Bounds = [Windows.Forms.Screen]::PrimaryScreen.Bounds; $f.KeyPreview = $true; $f.BackColor = [Drawing.Color]::Black; $f.BackgroundImageLayout = 'Stretch'
$log = Join-Path $dir 'got.txt'; Set-Content $log ''
$f.Add_MouseDown({ param($s, $e) Add-Content $log "click $($e.X) $($e.Y)" }); $f.Add_KeyDown({ param($s, $e) Add-Content $log "key $($e.KeyCode)" })
$script:last = ''; $t = New-Object Windows.Forms.Timer; $t.Interval = 100
$t.Add_Tick({ $c = Join-Path $dir 'show.txt'; if (Test-Path $c) { $v = "$(Get-Content $c -Raw)".Trim(); if ($v -and $v -ne $script:last) { $script:last = $v; if ($v -eq 'quit') { $f.Close() } elseif ($v -eq 'go') { $f.Go() } elseif ($v -eq 'full') { $f.Bounds = [Windows.Forms.Screen]::PrimaryScreen.Bounds } elseif ($v -like '*.bin*') { $f.Play($v.Split('?')[0]) } else { $f.Stop(); $f.BackgroundImage = [Drawing.Image]::FromFile($v) } } } })
$t.Start(); [Windows.Forms.Application]::Run($f)
