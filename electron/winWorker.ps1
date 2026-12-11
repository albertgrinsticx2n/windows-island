[Console]::InputEncoding = [System.Text.Encoding]::UTF8
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = 'SilentlyContinue'

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;

public class LiquidWinHost {
  public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

  [DllImport("kernel32.dll", SetLastError = true)]
  public static extern IntPtr OpenProcess(uint dwDesiredAccess, bool bInheritHandle, int dwProcessId);

  [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
  public static extern bool QueryFullProcessImageName(IntPtr hProcess, int dwFlags, StringBuilder lpExeName, ref int lpdwSize);

  [DllImport("kernel32.dll", SetLastError = true)]
  public static extern bool CloseHandle(IntPtr hObject);

  private class CachedAppMeta {
    public string displayName;
    public string iconDataUrl;
  }

  private static readonly Dictionary<string, CachedAppMeta> AppMetaCache =
    new Dictionary<string, CachedAppMeta>(StringComparer.OrdinalIgnoreCase);

  private static string TryGetProcessExePath(int pid) {
    IntPtr hProc = IntPtr.Zero;
    try {
      hProc = OpenProcess(0x1000, false, pid); // PROCESS_QUERY_LIMITED_INFORMATION
      if (hProc == IntPtr.Zero) return "";
      var sb = new StringBuilder(1024);
      int size = sb.Capacity;
      if (QueryFullProcessImageName(hProc, 0, sb, ref size) && size > 0) {
        return sb.ToString();
      }
    } catch { }
    finally {
      if (hProc != IntPtr.Zero) CloseHandle(hProc);
    }
    return "";
  }

  private static string CleanFriendlyName(string raw, string fallback) {
    string s = (raw ?? "").Trim();
    if (string.IsNullOrEmpty(s)) return fallback;
    if (s.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)) {
      s = s.Substring(0, s.Length - 4);
    }
    // Trim common noisy suffixes
    if (s.Length > 28) {
      int dash = s.IndexOf(" - ");
      if (dash > 2 && dash <= 28) s = s.Substring(0, dash).Trim();
    }
    return string.IsNullOrEmpty(s) ? fallback : s;
  }

  private static CachedAppMeta GetAppMeta(int pid, string fallbackName) {
    string exePath = TryGetProcessExePath(pid);
    if (string.IsNullOrEmpty(exePath)) {
      return new CachedAppMeta { displayName = fallbackName, iconDataUrl = "" };
    }

    CachedAppMeta cached;
    if (AppMetaCache.TryGetValue(exePath, out cached)) {
      return cached;
    }

    string display = fallbackName;
    string iconUrl = "";
    try {
      var fvi = FileVersionInfo.GetVersionInfo(exePath);
      string desc = (fvi.FileDescription ?? "").Trim();
      string prod = (fvi.ProductName ?? "").Trim();
      if (!string.IsNullOrEmpty(desc) && desc.Length <= 36) {
        display = CleanFriendlyName(desc, fallbackName);
      } else if (!string.IsNullOrEmpty(prod) && prod.Length <= 36) {
        display = CleanFriendlyName(prod, fallbackName);
      } else if (!string.IsNullOrEmpty(desc)) {
        display = CleanFriendlyName(desc, fallbackName);
      }
    } catch { }

    try {
      using (Icon ico = Icon.ExtractAssociatedIcon(exePath)) {
        if (ico != null) {
          using (Bitmap src = ico.ToBitmap())
          using (Bitmap dst = new Bitmap(28, 28, PixelFormat.Format32bppArgb))
          using (Graphics g = Graphics.FromImage(dst))
          using (MemoryStream ms = new MemoryStream()) {
            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
            g.SmoothingMode = SmoothingMode.HighQuality;
            g.PixelOffsetMode = PixelOffsetMode.HighQuality;
            g.Clear(Color.Transparent);
            g.DrawImage(src, 0, 0, 28, 28);
            dst.Save(ms, ImageFormat.Png);
            iconUrl = "data:image/png;base64," + Convert.ToBase64String(ms.ToArray());
          }
        }
      }
    } catch { }

    var meta = new CachedAppMeta { displayName = display, iconDataUrl = iconUrl };
    if (AppMetaCache.Count < 240) {
      AppMetaCache[exePath] = meta;
    }
    return meta;
  }

  [DllImport("user32.dll", CharSet = CharSet.Unicode)]
  public static extern IntPtr FindWindow(string lpClassName, string lpWindowName);

  [DllImport("user32.dll", CharSet = CharSet.Unicode)]
  public static extern IntPtr FindWindowEx(IntPtr hwndParent, IntPtr hwndChildAfter, string lpszClass, string lpszWindow);

  [DllImport("user32.dll")]
  public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

  [DllImport("user32.dll")]
  public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);

  [DllImport("user32.dll")]
  public static extern bool IsWindowVisible(IntPtr hWnd);

  [DllImport("user32.dll")]
  public static extern bool IsIconic(IntPtr hWnd);

  [DllImport("user32.dll")]
  public static extern bool IsZoomed(IntPtr hWnd);

  [DllImport("user32.dll", CharSet = CharSet.Unicode)]
  public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);

  [DllImport("user32.dll")]
  public static extern int GetWindowTextLength(IntPtr hWnd);

  [DllImport("user32.dll")]
  public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

  [DllImport("user32.dll")]
  public static extern int GetWindowLong(IntPtr hWnd, int nIndex);

  [DllImport("user32.dll")]
  public static extern IntPtr GetForegroundWindow();

  [DllImport("user32.dll")]
  public static extern bool SetForegroundWindow(IntPtr hWnd);

  [DllImport("user32.dll")]
  public static extern bool BringWindowToTop(IntPtr hWnd);

  [DllImport("user32.dll")]
  public static extern bool PostMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);

  [DllImport("user32.dll")]
  public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);

  [DllImport("user32.dll")]
  public static extern bool LockWorkStation();

  [DllImport("user32.dll")]
  public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);

  [DllImport("dwmapi.dll")]
  public static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out int pvAttribute, int cbAttribute);

  public static string ExtractIconForPath(string targetPath) {
    if (string.IsNullOrWhiteSpace(targetPath)) return "";
    try {
      CachedAppMeta cached;
      if (AppMetaCache.TryGetValue(targetPath, out cached)) {
        return cached.iconDataUrl ?? "";
      }
      if (!File.Exists(targetPath) && !Directory.Exists(targetPath)) return "";
      string iconUrl = "";
      using (Icon ico = Icon.ExtractAssociatedIcon(targetPath)) {
        if (ico != null) {
          using (Bitmap src = ico.ToBitmap())
          using (Bitmap dst = new Bitmap(28, 28, PixelFormat.Format32bppArgb))
          using (Graphics g = Graphics.FromImage(dst))
          using (MemoryStream ms = new MemoryStream()) {
            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
            g.SmoothingMode = SmoothingMode.HighQuality;
            g.PixelOffsetMode = PixelOffsetMode.HighQuality;
            g.Clear(Color.Transparent);
            g.DrawImage(src, 0, 0, 28, 28);
            dst.Save(ms, ImageFormat.Png);
            iconUrl = "data:image/png;base64," + Convert.ToBase64String(ms.ToArray());
          }
        }
      }
      if (AppMetaCache.Count < 420) {
        AppMetaCache[targetPath] = new CachedAppMeta { displayName = "", iconDataUrl = iconUrl };
      }
      return iconUrl;
    } catch {
      return "";
    }
  }

  public static void SetTaskbarVisible(bool visible) {
    int cmd = visible ? 5 : 0;
    IntPtr primary = FindWindow("Shell_TrayWnd", null);
    if (primary != IntPtr.Zero) ShowWindow(primary, cmd);
    IntPtr sec = FindWindowEx(IntPtr.Zero, IntPtr.Zero, "Shell_SecondaryTrayWnd", null);
    while (sec != IntPtr.Zero) {
      ShowWindow(sec, cmd);
      sec = FindWindowEx(IntPtr.Zero, sec, "Shell_SecondaryTrayWnd", null);
    }
  }

  public static void FocusHwnd(long rawHwnd) {
    IntPtr h = new IntPtr(rawHwnd);
    if (IsIconic(h)) ShowWindow(h, 9);
    BringWindowToTop(h);
    SetForegroundWindow(h);
  }

  public static bool WindowAction(long rawHwnd, string action) {
    IntPtr h = new IntPtr(rawHwnd);
    if (h == IntPtr.Zero) return false;
    if (action == "focus") {
      if (IsIconic(h)) ShowWindow(h, 9);
      BringWindowToTop(h);
      SetForegroundWindow(h);
      return true;
    }
    if (action == "toggle_focus") {
      IntPtr fg = GetForegroundWindow();
      if (fg == h && !IsIconic(h)) {
        ShowWindow(h, 6); // SW_MINIMIZE
      } else {
        if (IsIconic(h)) ShowWindow(h, 9);
        BringWindowToTop(h);
        SetForegroundWindow(h);
      }
      return true;
    }
    if (action == "minimize") {
      return ShowWindow(h, 6); // SW_MINIMIZE
    }
    if (action == "maximize") {
      return ShowWindow(h, IsZoomed(h) ? 9 : 3); // SW_RESTORE / SW_MAXIMIZE
    }
    if (action == "close") {
      return PostMessage(h, 0x0010, IntPtr.Zero, IntPtr.Zero); // WM_CLOSE
    }
    if (action == "toggle_topmost") {
      int exStyle = GetWindowLong(h, -20);
      bool isTop = (exStyle & 0x00000008) != 0; // WS_EX_TOPMOST
      IntPtr insertAfter = isTop ? new IntPtr(-2) : new IntPtr(-1);
      return SetWindowPos(h, insertAfter, 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010);
    }
    return false;
  }

  public static bool KillProcessById(int pid) {
    try {
      if (pid <= 4) return false;
      var p = Process.GetProcessById(pid);
      p.Kill();
      return true;
    } catch {
      return false;
    }
  }

  public static bool KillProcessGroup(string procName, int excludePid) {
    try {
      if (string.IsNullOrWhiteSpace(procName) || ProtectedProcs.Contains(procName)) return false;
      int currentSession = Process.GetCurrentProcess().SessionId;
      bool any = false;
      foreach (var p in Process.GetProcessesByName(procName)) {
        try {
          if (p.Id <= 4 || p.Id == excludePid || p.SessionId != currentSession) continue;
          p.Kill();
          any = true;
        } catch { }
      }
      return any;
    } catch {
      return false;
    }
  }

  public static void TapKey(byte vk) {
    keybd_event(vk, 0, 0, UIntPtr.Zero);
    keybd_event(vk, 0, 2, UIntPtr.Zero);
  }

  public class WinItem {
    public long id;
    public int pid;
    public string title;
    public string processName;
    public string displayName;
    public string iconDataUrl;
    public bool isActive;
    public bool isMinimized;
    public bool isMaximized;
    public bool isTopMost;
    public int memoryMb;
  }

  public static List<WinItem> ListVisibleWindows(int excludePid) {
    var list = new List<WinItem>();
    IntPtr fg = GetForegroundWindow();
    EnumWindows((hWnd, lParam) => {
      if (!IsWindowVisible(hWnd)) return true;
      int len = GetWindowTextLength(hWnd);
      if (len <= 0) return true;
      int exStyle = GetWindowLong(hWnd, -20);
      if ((exStyle & 0x00000080) != 0) return true; // WS_EX_TOOLWINDOW
      int cloaked = 0;
      if (DwmGetWindowAttribute(hWnd, 14, out cloaked, sizeof(int)) == 0 && cloaked != 0) return true;

      var sb = new StringBuilder(len + 1);
      GetWindowText(hWnd, sb, sb.Capacity);
      string title = sb.ToString().Trim();
      if (string.IsNullOrEmpty(title) || title == "Program Manager" || title == "Windows Input Experience") return true;

      uint pid = 0;
      GetWindowThreadProcessId(hWnd, out pid);
      if ((int)pid == excludePid) return true;

      string procName = "";
      int memMb = 0;
      try {
        var proc = Process.GetProcessById((int)pid);
        procName = proc.ProcessName;
        memMb = (int)Math.Round(proc.WorkingSet64 / (1024.0 * 1024.0));
      } catch { }
      if (procName == "TextInputHost") return true;

      var meta = GetAppMeta((int)pid, procName);

      list.Add(new WinItem {
        id = hWnd.ToInt64(),
        pid = (int)pid,
        title = title,
        processName = procName,
        displayName = meta.displayName,
        iconDataUrl = meta.iconDataUrl,
        isActive = hWnd == fg,
        isMinimized = IsIconic(hWnd),
        isMaximized = IsZoomed(hWnd),
        isTopMost = (exStyle & 0x00000008) != 0,
        memoryMb = memMb
      });
      return list.Count < 40;
    }, IntPtr.Zero);
    return list;
  }

  public class ProcItem {
    public int pid;
    public string name;
    public string displayName;
    public string iconDataUrl;
    public string windowTitle;
    public int memoryMb;
    public int instanceCount;
    public bool hasWindow;
  }

  private static readonly HashSet<string> ProtectedProcs = new HashSet<string>(StringComparer.OrdinalIgnoreCase) {
    "Idle", "System", "Registry", "smss", "csrss", "wininit", "services", "lsass",
    "svchost", "dwm", "winlogon", "fontdrvhost", "Memory Compression", "explorer", "ShellExperienceHost"
  };

  public static List<ProcItem> ListTopUserProcesses(int excludePid) {
    var groups = new Dictionary<string, ProcItem>(StringComparer.OrdinalIgnoreCase);
    try {
      int currentSession = Process.GetCurrentProcess().SessionId;
      foreach (var p in Process.GetProcesses()) {
        try {
          if (p.Id == excludePid || p.SessionId != currentSession) continue;
          if (ProtectedProcs.Contains(p.ProcessName)) continue;
          int memMb = (int)Math.Round(p.WorkingSet64 / (1024.0 * 1024.0));
          string wt = "";
          try { wt = p.MainWindowTitle ?? ""; } catch { }
          bool hasWin = !string.IsNullOrWhiteSpace(wt);

          if (!groups.ContainsKey(p.ProcessName)) {
            groups[p.ProcessName] = new ProcItem {
              pid = p.Id,
              name = p.ProcessName,
              displayName = p.ProcessName,
              iconDataUrl = "",
              windowTitle = wt,
              memoryMb = memMb,
              instanceCount = 1,
              hasWindow = hasWin
            };
          } else {
            var existing = groups[p.ProcessName];
            existing.memoryMb += memMb;
            existing.instanceCount += 1;
            if (!existing.hasWindow && hasWin) {
              existing.pid = p.Id;
              existing.windowTitle = wt;
              existing.hasWindow = true;
            }
          }
        } catch { }
      }
    } catch { }

    var result = new List<ProcItem>(groups.Values);
    result.Sort((a, b) => b.memoryMb.CompareTo(a.memoryMb));
    if (result.Count > 30) result.RemoveRange(30, result.Count - 30);

    // Extract & cache icons ONLY for the top 30 shown processes (zero wasted work!)
    foreach (var item in result) {
      var meta = GetAppMeta(item.pid, item.name);
      item.displayName = meta.displayName;
      item.iconDataUrl = meta.iconDataUrl;
    }
    return result;
  }

  [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDeviceEnumerator {
    int EnumAudioEndpoints(int dataFlow, int dwStateMask, out IntPtr ppDevices);
    int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice ppEndpoint);
  }

  [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDevice {
    int Activate(ref Guid iid, int dwClsCtx, IntPtr pActivationParams, [MarshalAs(UnmanagedType.IUnknown)] out object ppInterface);
  }

  [ComImport, Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioEndpointVolume {
    int RegisterControlChangeNotify(IntPtr pNotify);
    int UnregisterControlChangeNotify(IntPtr pNotify);
    int GetChannelCount(out uint pnChannelCount);
    int SetMasterVolumeLevel(float fLevelDB, Guid pguidEventContext);
    int SetMasterVolumeLevelScalar(float fLevel, Guid pguidEventContext);
    int GetMasterVolumeLevel(out float pfLevelDB);
    int GetMasterVolumeLevelScalar(out float pfLevel);
    int SetChannelVolumeLevel(uint nChannel, float fLevelDB, Guid pguidEventContext);
    int SetChannelVolumeLevelScalar(uint nChannel, float fLevel, Guid pguidEventContext);
    int GetChannelVolumeLevel(uint nChannel, out float pfLevelDB);
    int GetChannelVolumeLevelScalar(uint nChannel, out float pfLevel);
    int SetMute([MarshalAs(UnmanagedType.Bool)] bool bMute, Guid pguidEventContext);
    int GetMute(out bool pbMute);
  }

  private static IAudioEndpointVolume GetEndpointVolume() {
    Type t = Type.GetTypeFromCLSID(new Guid("BCDE0395-E52F-467C-8E3D-C4579291692E"));
    var enumerator = (IMMDeviceEnumerator)Activator.CreateInstance(t);
    IMMDevice device;
    enumerator.GetDefaultAudioEndpoint(0, 1, out device);
    Guid iid = typeof(IAudioEndpointVolume).GUID;
    object ep;
    device.Activate(ref iid, 23, IntPtr.Zero, out ep);
    return (IAudioEndpointVolume)ep;
  }

  public static int GetVolumePercent() {
    try {
      float scalar = 0f;
      GetEndpointVolume().GetMasterVolumeLevelScalar(out scalar);
      return (int)Math.Round(scalar * 100f);
    } catch { return 50; }
  }

  public static bool GetMuted() {
    try {
      bool muted = false;
      GetEndpointVolume().GetMute(out muted);
      return muted;
    } catch { return false; }
  }

  public static void SetVolumePercent(int pct) {
    try {
      float clamped = Math.Max(0f, Math.Min(1f, pct / 100f));
      var ep = GetEndpointVolume();
      ep.SetMasterVolumeLevelScalar(clamped, Guid.Empty);
      if (pct > 0) ep.SetMute(false, Guid.Empty);
    } catch { }
  }

  public static bool ToggleMute() {
    try {
      var ep = GetEndpointVolume();
      bool muted = false;
      ep.GetMute(out muted);
      ep.SetMute(!muted, Guid.Empty);
      return !muted;
    } catch { return false; }
  }
}
'@

$script:WinRtReady = $false
$script:AsTaskGeneric = $null
function Ensure-WinRt {
  if ($script:WinRtReady) { return $true }
  try {
    Add-Type -AssemblyName System.Runtime.WindowsRuntime
    $script:AsTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
      $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
    })[0]
    [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType=WindowsRuntime] | Out-Null
    $script:WinRtReady = $true
    return $true
  } catch {
    return $false
  }
}

function Await-WinRt($WinRtTask, $ResultType) {
  $asTask = $script:AsTaskGeneric.MakeGenericMethod($ResultType)
  $netTask = $asTask.Invoke($null, @($WinRtTask))
  if (-not $netTask.Wait(1500)) { return $null }
  return $netTask.Result
}

function Get-SmtcJson {
  if (-not (Ensure-WinRt)) { return $null }
  try {
    $mgr = Await-WinRt ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
    if ($null -eq $mgr) { return $null }
    $session = $mgr.GetCurrentSession()
    if ($null -eq $session) { return $null }
    $props = Await-WinRt ($session.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
    if ($null -eq $props -or [string]::IsNullOrWhiteSpace($props.Title)) { return $null }
    $pb = $session.GetPlaybackInfo()
    $tl = $session.GetTimelineProperties()
    $isPlaying = ($null -ne $pb -and $pb.PlaybackStatus.ToString() -eq 'Playing')
    $pos = if ($null -ne $tl) { [Math]::Max(0, $tl.Position.TotalSeconds) } else { 0 }
    $dur = if ($null -ne $tl) { [Math]::Max(0, $tl.EndTime.TotalSeconds) } else { 0 }
    return @{
      title = [string]$props.Title
      artist = [string]$props.Artist
      album = [string]$props.AlbumTitle
      isPlaying = [bool]$isPlaying
      positionSec = [Math]::Round($pos, 2)
      durationSec = [Math]::Round($dur, 2)
      sourceApp = [string]$session.SourceAppUserModelId
    }
  } catch {
    return $null
  }
}

[Console]::Out.WriteLine('{"ready":true}')
[Console]::Out.Flush()

while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line) { break }
  if ([string]::IsNullOrWhiteSpace($line)) { continue }

  $id = 0
  try {
    $req = $line | ConvertFrom-Json
    $id = $req.id
    $cmd = [string]$req.cmd
    $data = $null

    switch ($cmd) {
      'windows' {
        $exPid = if ($req.excludePid) { [int]$req.excludePid } else { 0 }
        $wins = [LiquidWinHost]::ListVisibleWindows($exPid)
        $arr = @()
        foreach ($w in $wins) {
          $arr += @{
            id = $w.id; pid = $w.pid; title = $w.title; processName = $w.processName;
            displayName = $w.displayName; iconDataUrl = $w.iconDataUrl;
            isActive = $w.isActive; isMinimized = $w.isMinimized;
            isMaximized = $w.isMaximized; isTopMost = $w.isTopMost; memoryMb = $w.memoryMb
          }
        }
        $data = $arr
      }
      'processes' {
        $exPid = if ($req.excludePid) { [int]$req.excludePid } else { 0 }
        $procs = [LiquidWinHost]::ListTopUserProcesses($exPid)
        $arr = @()
        foreach ($p in $procs) {
          $arr += @{
            pid = $p.pid; name = $p.name; displayName = $p.displayName;
            iconDataUrl = $p.iconDataUrl; windowTitle = $p.windowTitle;
            memoryMb = $p.memoryMb; instanceCount = $p.instanceCount; hasWindow = $p.hasWindow
          }
        }
        $data = $arr
      }
      'window_action' {
        $data = [LiquidWinHost]::WindowAction([long]$req.hwnd, [string]$req.action)
      }
      'kill_process' {
        $data = [LiquidWinHost]::KillProcessById([int]$req.pid)
      }
      'kill_process_group' {
        $exPid = if ($req.excludePid) { [int]$req.excludePid } else { 0 }
        $data = [LiquidWinHost]::KillProcessGroup([string]$req.name, $exPid)
      }
      'battery_audio' {
        $ps = [System.Windows.Forms.SystemInformation]::PowerStatus
        $hasBattery = ($ps.BatteryChargeStatus -band [System.Windows.Forms.BatteryChargeStatus]::NoSystemBattery) -eq 0
        $batPct = if ($hasBattery) { [int][Math]::Round($ps.BatteryLifePercent * 100) } else { $null }
        $charging = ($ps.PowerLineStatus -eq [System.Windows.Forms.PowerLineStatus]::Online)
        $data = @{
          batteryPercent = $batPct
          isCharging = $charging
          volumePercent = [LiquidWinHost]::GetVolumePercent()
          isMuted = [LiquidWinHost]::GetMuted()
        }
      }
      'set_volume' {
        [LiquidWinHost]::SetVolumePercent([int]$req.percent)
        $data = $true
      }
      'toggle_mute' {
        $data = [LiquidWinHost]::ToggleMute()
      }
      'focus' {
        [LiquidWinHost]::FocusHwnd([long]$req.hwnd)
        $data = $true
      }
      'taskbar' {
        [LiquidWinHost]::SetTaskbarVisible([bool]$req.visible)
        $data = $true
      }
      'show_desktop' {
        $sh = New-Object -ComObject Shell.Application
        $sh.ToggleDesktop()
        $data = $true
      }
      'power' {
        if ($req.action -eq 'lock') {
          [LiquidWinHost]::LockWorkStation() | Out-Null
        } elseif ($req.action -eq 'sleep') {
          [System.Windows.Forms.Application]::SetSuspendState([System.Windows.Forms.PowerState]::Suspend, $false, $false) | Out-Null
        }
        $data = $true
      }
      'media' {
        $data = Get-SmtcJson
      }
      'media_control' {
        $act = [string]$req.action
        $vk = if ($act -eq 'next') { 0xB0 } elseif ($act -eq 'previous') { 0xB1 } else { 0xB3 }
        [LiquidWinHost]::TapKey([byte]$vk)
        $data = $true
      }
      'start_apps' {
        $list = @()
        try {
          foreach ($a in (Get-StartApps)) {
            if ($a.Name -and $a.AppID) {
              $list += @{ name = [string]$a.Name; appId = [string]$a.AppID }
            }
          }
        } catch { }
        $data = $list
      }
      'extract_icons' {
        $map = @{}
        if ($req.paths) {
          foreach ($fp in $req.paths) {
            $s = [string]$fp
            if ($s) {
              $ico = [LiquidWinHost]::ExtractIconForPath($s)
              if ($ico) { $map[$s] = $ico }
            }
          }
        }
        $data = $map
      }
      'system_search' {
        $q = ([string]$req.query).Replace("'", "''").Replace("%", "").Replace("[", "").Trim()
        $limit = if ($req.limit) { [Math]::Min(30, [int]$req.limit) } else { 20 }
        $rows = @()
        if ($q.Length -ge 2) {
          $conn = $null
          $rs = $null
          try {
            $conn = New-Object -ComObject ADODB.Connection
            $conn.Open("Provider=Search.CollatorDSO;Extended Properties='Application=Windows';")
            $sql = "SELECT TOP $limit System.ItemName, System.ItemPathDisplay, System.ItemType, System.Size FROM SystemIndex WHERE System.ItemName LIKE '%$q%' AND System.ItemName <> 'desktop.ini'"
            $rs = $conn.Execute($sql)
            while (-not $rs.EOF) {
              $itemName = [string]$rs.Fields.Item("System.ItemName").Value
              $itemPath = [string]$rs.Fields.Item("System.ItemPathDisplay").Value
              $itemType = [string]$rs.Fields.Item("System.ItemType").Value
              $itemSize = $rs.Fields.Item("System.Size").Value
              if ($itemName -and $itemPath) {
                $rows += @{
                  name = $itemName
                  path = $itemPath
                  itemType = $itemType
                  size = if ($null -ne $itemSize) { [long]$itemSize } else { 0 }
                }
              }
              $rs.MoveNext()
            }
          } catch { }
          finally {
            if ($rs) { try { $rs.Close() } catch { } }
            if ($conn) { try { $conn.Close() } catch { } }
          }
        }
        $data = $rows
      }
      default {
        $data = $null
      }
    }

    $resp = @{ id = $id; ok = $true; data = $data } | ConvertTo-Json -Compress -Depth 6
    [Console]::Out.WriteLine($resp)
    [Console]::Out.Flush()
  } catch {
    $errResp = @{ id = $id; ok = $false; error = $_.Exception.Message } | ConvertTo-Json -Compress
    [Console]::Out.WriteLine($errResp)
    [Console]::Out.Flush()
  }
}
