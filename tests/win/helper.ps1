# 시험 도우미: 화면 찍기, 마우스·글쇠 흉내, 맨 앞 창 이름. 한 줄에 하나씩 받아 답한다.
$ErrorActionPreference = 'Stop'; [Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type @'
using System; using System.Text; using System.Runtime.InteropServices;
public class U {
 [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
 [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
 [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint x, uint y, uint d, UIntPtr e);
 [DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, uint f, UIntPtr e);
 [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowTextW(IntPtr h, StringBuilder s, int n);
 [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindowW(string c, string t);
 [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
 [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
 [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int n);
 [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int w, int d, uint f);
 [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] public struct DEVMODE { [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string dmDeviceName; public short dmSpecVersion, dmDriverVersion, dmSize, dmDriverExtra; public int dmFields, dmPositionX, dmPositionY, dmDisplayOrientation, dmDisplayFixedOutput; public short dmColor, dmDuplex, dmYResolution, dmTTOption, dmCollate; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string dmFormName; public short dmLogPixels; public int dmBitsPerPel, dmPelsWidth, dmPelsHeight, dmDisplayFlags, dmDisplayFrequency, a, b, c, d, e, f, g, h; }
 [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern bool EnumDisplaySettingsW(string n, int m, ref DEVMODE d);
 public delegate bool Each(IntPtr h, IntPtr p);
 [DllImport("user32.dll")] public static extern bool EnumWindows(Each f, IntPtr p);
 public static string List() { var o = new StringBuilder(); EnumWindows((h, p) => { if (IsWindowVisible(h)) { var s = new StringBuilder(200); if (GetWindowTextW(h, s, 200) > 0) o.Append(s).Append(" / "); } return true; }, IntPtr.Zero); return o.ToString(); }
}
'@
[U]::SetProcessDPIAware() | Out-Null
$in = New-Object IO.StreamReader([Console]::OpenStandardInput(), (New-Object Text.UTF8Encoding $false))   # 한글 창 이름을 그대로 받으려고
while ($null -ne ($l = $in.ReadLine())) {
  $a = $l.Split('|'); $r = 'ok'
  try { switch ($a[0]) {
    'shot' { $d = New-Object U+DEVMODE; $d.dmSize = [Runtime.InteropServices.Marshal]::SizeOf($d); [U]::EnumDisplaySettingsW([NullString]::Value, -1, [ref]$d) | Out-Null; $b = New-Object Drawing.Size $d.dmPelsWidth, $d.dmPelsHeight; $i = New-Object Drawing.Bitmap $b.Width, $b.Height; $g = [Drawing.Graphics]::FromImage($i); $g.CopyFromScreen(0, 0, 0, 0, $i.Size); $i.Save($a[1]); $g.Dispose(); $i.Dispose(); $r = "$($b.Width)x$($b.Height)" }
    'pixel' { $i = New-Object Drawing.Bitmap 1, 1; $g = [Drawing.Graphics]::FromImage($i); $g.CopyFromScreen([int]$a[1], [int]$a[2], 0, 0, $i.Size); $c = $i.GetPixel(0, 0); $r = "$($c.R),$($c.G),$($c.B)" }
    'click' { [U]::SetCursorPos([int]$a[1], [int]$a[2]) | Out-Null; Start-Sleep -m 80; [U]::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero); Start-Sleep -m 40; [U]::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero) }
    'key' { $k = [byte][Convert]::ToInt32($a[1], 16); [U]::keybd_event($k, 0, 0, [UIntPtr]::Zero); Start-Sleep -m 50; [U]::keybd_event($k, 0, 2, [UIntPtr]::Zero) }
    'front' { $s = New-Object Text.StringBuilder 256; [U]::GetWindowTextW([U]::GetForegroundWindow(), $s, 256) | Out-Null; $r = $s.ToString() }
    'focus' {   # 실제로 누른 것처럼 맨 앞으로: 잠깐 맨 위로 올렸다가 그래도 안 되면 창을 눌러 준다
      $h = [U]::FindWindowW([NullString]::Value, $a[1]); if ($h -eq [IntPtr]::Zero) { $r = 'False none'; break }
      [U]::ShowWindow($h, 5) | Out-Null; [U]::SetWindowPos($h, [IntPtr](-1), 0, 0, 0, 0, 3) | Out-Null; [U]::SetWindowPos($h, [IntPtr](-2), 0, 0, 0, 0, 3) | Out-Null
      [U]::keybd_event(0x12, 0, 0, [UIntPtr]::Zero); [U]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero); [U]::SetForegroundWindow($h) | Out-Null; Start-Sleep -m 120
      if ([U]::GetForegroundWindow() -ne $h) { [U]::SetCursorPos(6, 6) | Out-Null; Start-Sleep -m 60; [U]::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero); [U]::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero); Start-Sleep -m 200 }
      $r = "$([U]::GetForegroundWindow() -eq $h) $h" }
    'list' { $r = [U]::List() }
    'res' { Set-DisplayResolution -Width ([int]$a[1]) -Height ([int]$a[2]) -Force *> $null; Start-Sleep 2; $d = New-Object U+DEVMODE; $d.dmSize = [Runtime.InteropServices.Marshal]::SizeOf($d); [U]::EnumDisplaySettingsW([NullString]::Value, -1, [ref]$d) | Out-Null; $r = "$($d.dmPelsWidth)x$($d.dmPelsHeight)" }
    'cpus' { $r = [Math]::Round((Get-Process $a[1] | ForEach-Object { $_.TotalProcessorTime.TotalMilliseconds } | Measure-Object -Sum).Sum) }
    'cpu' { $r = [Math]::Round((Get-Process -Id ([int]$a[1])).TotalProcessorTime.TotalMilliseconds) }
    'jpg' { $i = [Drawing.Image]::FromFile($a[1]); $e = [Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }; $p = New-Object Drawing.Imaging.EncoderParameters 1; $p.Param[0] = New-Object Drawing.Imaging.EncoderParameter ([Drawing.Imaging.Encoder]::Quality), ([long]72); $i.Save($a[2], $e, $p); $i.Dispose() }
    'seen' { $h = [U]::FindWindowW([NullString]::Value, $a[1]); $r = "$([U]::IsWindowVisible($h))" }
  } } catch { $r = 'ERR ' + $_.Exception.Message }
  [Console]::Out.WriteLine($r); [Console]::Out.Flush()
}
