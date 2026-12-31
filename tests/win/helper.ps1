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
}
'@
[U]::SetProcessDPIAware() | Out-Null
while ($null -ne ($l = [Console]::In.ReadLine())) {
  $a = $l.Split('|'); $r = 'ok'
  try { switch ($a[0]) {
    'shot' { $b = [Windows.Forms.Screen]::PrimaryScreen.Bounds; $i = New-Object Drawing.Bitmap $b.Width, $b.Height; $g = [Drawing.Graphics]::FromImage($i); $g.CopyFromScreen(0, 0, 0, 0, $i.Size); $i.Save($a[1]); $g.Dispose(); $i.Dispose(); $r = "$($b.Width)x$($b.Height)" }
    'pixel' { $i = New-Object Drawing.Bitmap 1, 1; $g = [Drawing.Graphics]::FromImage($i); $g.CopyFromScreen([int]$a[1], [int]$a[2], 0, 0, $i.Size); $c = $i.GetPixel(0, 0); $r = "$($c.R),$($c.G),$($c.B)" }
    'click' { [U]::SetCursorPos([int]$a[1], [int]$a[2]) | Out-Null; Start-Sleep -m 80; [U]::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero); Start-Sleep -m 40; [U]::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero) }
    'key' { $k = [byte][Convert]::ToInt32($a[1], 16); [U]::keybd_event($k, 0, 0, [UIntPtr]::Zero); Start-Sleep -m 50; [U]::keybd_event($k, 0, 2, [UIntPtr]::Zero) }
    'front' { $s = New-Object Text.StringBuilder 256; [U]::GetWindowTextW([U]::GetForegroundWindow(), $s, 256) | Out-Null; $r = $s.ToString() }
    'focus' { $h = [U]::FindWindowW($null, $a[1]); [U]::keybd_event(0x12, 0, 0, [UIntPtr]::Zero); [U]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero); $r = "$([U]::SetForegroundWindow($h)) $h" }
    'seen' { $h = [U]::FindWindowW($null, $a[1]); $r = "$([U]::IsWindowVisible($h))" }
  } } catch { $r = 'ERR ' + $_.Exception.Message }
  [Console]::Out.WriteLine($r); [Console]::Out.Flush()
}
