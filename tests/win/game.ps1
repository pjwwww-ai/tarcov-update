# 가짜 타르코프 창: 제목이 같은 테두리 없는 전체 크기 창. 시키는 그림이나 1인칭 영상(.bin)을 보여 주고, 받은 클릭과 글쇠를 적는다.
param([string]$dir)
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -ReferencedAssemblies System.Windows.Forms, System.Drawing -TypeDefinition @'
using System; using System.IO; using System.Drawing; using System.Drawing.Drawing2D; using System.Windows.Forms; using System.Collections.Generic; using System.Diagnostics; using System.Runtime.InteropServices;
public class GameForm : Form {
 [DllImport("gdi32.dll")] static extern bool StretchBlt(IntPtr d, int x, int y, int w, int h, IntPtr s, int sx, int sy, int sw, int sh, uint op);
 [DllImport("gdi32.dll")] static extern int SetStretchBltMode(IntPtr d, int m); [DllImport("gdi32.dll")] static extern IntPtr CreateCompatibleDC(IntPtr d); [DllImport("gdi32.dll")] static extern bool DeleteDC(IntPtr d); [DllImport("gdi32.dll")] static extern IntPtr SelectObject(IntPtr d, IntPtr o);
 List<IntPtr> film; Size size; Stopwatch w; int at = -1; Timer t = new Timer(); Font f = new Font("Arial", 9);
 public GameForm() { DoubleBuffered = true; SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.UserPaint | ControlStyles.OptimizedDoubleBuffer, true); t.Interval = 10; t.Tick += (s, e) => { int i = Math.Min(film.Count - 1, (int)(w.ElapsedMilliseconds / 50)); if (i != at) { at = i; Invalidate(); } }; }
 // 처음 1.5초는 첫 장에 멈춰 있다가 1초에 20장씩 튼다
 public void Play(string p) { film = new List<IntPtr>(); using (var r = new BinaryReader(File.OpenRead(p))) { int n = r.ReadInt32(); for (int i = 0; i < n; i++) { var m = new MemoryStream(r.ReadBytes(r.ReadInt32())); using (var b = new Bitmap(Image.FromStream(m))) { size = b.Size; film.Add(b.GetHbitmap()); } } } at = 0; sway = null; Invalidate(); w = new Stopwatch(); }
 public void Go() { w.Start(); t.Start(); }
 public void Stop() { t.Stop(); beat = null; film = null; Invalidate(); }
 // 가만히 서 있는 사람처럼 첫 장을 조금씩 흔든다. 1초에 32장
 Stopwatch sway; Timer sw = new Timer(); public void Sway() { sway = Stopwatch.StartNew(); int had = -1; sw.Interval = 10; sw.Tick += (s, e) => { if (sway == null) return; int i = (int)(sway.ElapsedMilliseconds / 31.25); if (i != had) { had = i; Invalidate(); } }; sw.Start(); }
 // 1초에 32장: 장마다 막대를 옮겨 그리고 실제로 그린 장수를 센다
 Stopwatch beat; int beats; Timer bt = new Timer(); public void Beat() { film = null; beats = 0; beat = Stopwatch.StartNew(); int had = -1; bt.Interval = 10; bt.Tick += (s, e) => { if (beat == null) return; int i = (int)(beat.ElapsedMilliseconds / 31.25); if (i != had) { had = i; Invalidate(); Update(); } }; bt.Start(); } public string BeatEnd() { string r = beats + " " + beat.ElapsedMilliseconds; bt.Stop(); beat = null; Invalidate(); return r; }
 // 빠르게 그린다: 그래픽 카드가 없는 시험 컴퓨터에서도 큰 화면을 1초에 20장 넘게. 화면이 4:3 이면 양옆을 자른다(진짜 게임처럼 위아래 시야는 그대로)
 protected override void OnPaint(PaintEventArgs e) { base.OnPaint(e); if (beat != null) { beats++; e.Graphics.FillRectangle(Brushes.OliveDrab, (beats * 37) % 900, 200, 120, 300); return; } if (film == null) return; IntPtr d = e.Graphics.GetHdc(), m = CreateCompatibleDC(d), o = SelectObject(m, film[Math.Max(0, at)]); SetStretchBltMode(d, 3); int dx = sway == null ? 0 : (int)Math.Round(3 * Math.Sin(sway.ElapsedMilliseconds / 330.0)); int cw = Math.Min(size.Width, size.Height * ClientSize.Width / ClientSize.Height); StretchBlt(d, dx, 0, ClientSize.Width, ClientSize.Height, m, (size.Width - cw) / 2, 0, cw, size.Height, 0xCC0020); SelectObject(m, o); DeleteDC(m); e.Graphics.ReleaseHdc(d); }
}
'@
$f = New-Object GameForm; $f.Text = 'EscapeFromTarkov'; $f.FormBorderStyle = 'None'; $f.StartPosition = 'Manual'; $f.Bounds = [Windows.Forms.Screen]::PrimaryScreen.Bounds; $f.KeyPreview = $true; $f.BackColor = [Drawing.Color]::Black; $f.BackgroundImageLayout = 'Stretch'
$log = Join-Path $dir 'got.txt'; Set-Content $log ''
$f.Add_MouseDown({ param($s, $e) Add-Content $log "click $($e.X) $($e.Y)" }); $f.Add_KeyDown({ param($s, $e) Add-Content $log "key $($e.KeyCode)" })
$script:last = ''; $t = New-Object Windows.Forms.Timer; $t.Interval = 100
$t.Add_Tick({ $c = Join-Path $dir 'show.txt'; if (Test-Path $c) { $v = "$(Get-Content $c -Raw)".Trim(); if ($v -and $v -ne $script:last) { $script:last = $v; if ($v -eq 'quit') { $f.Close() } elseif ($v -eq 'go') { $f.Go() } elseif ($v -eq 'sway') { $f.Sway() } elseif ($v -eq 'beat') { $f.Beat() } elseif ($v -eq 'beatend') { Set-Content (Join-Path $dir 'beat.txt') $f.BeatEnd() } elseif ($v -eq 'full') { $f.Bounds = [Windows.Forms.Screen]::PrimaryScreen.Bounds } elseif ($v -like '*.bin*') { $f.Play($v.Split('?')[0]) } else { $f.Stop(); $f.BackgroundImage = [Drawing.Image]::FromFile($v) } } } })
$t.Start(); [Windows.Forms.Application]::Run($f)
