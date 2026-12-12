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

  [DllImport("kernel32.dll", SetLastError = true)]
  public static extern IntPtr GetCurrentProcess();

  [DllImport("kernel32.dll", SetLastError = true)]
  public static extern bool SetProcessWorkingSetSize(IntPtr hProcess, IntPtr dwMinimumWorkingSetSize, IntPtr dwMaximumWorkingSetSize);

  private class CachedAppMeta {
    public string displayName;
    public string iconDataUrl;
    public string exePath;
  }

  private static readonly Dictionary<string, CachedAppMeta> AppMetaCache =
    new Dictionary<string, CachedAppMeta>(StringComparer.OrdinalIgnoreCase);

  private static readonly object MetaLock = new object();

  public static void TrimWorkingSet() {
    try {
      GC.Collect(GC.MaxGeneration, GCCollectionMode.Optimized, false);
      GC.WaitForPendingFinalizers();
      SetProcessWorkingSetSize(GetCurrentProcess(), new IntPtr(-1), new IntPtr(-1));
    } catch { }
  }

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
    if (s.Length > 28) {
      int dash = s.IndexOf(" - ");
      if (dash > 2 && dash <= 28) s = s.Substring(0, dash).Trim();
    }
    return string.IsNullOrEmpty(s) ? fallback : s;
  }

  private static string RenderIconToPngDataUrl(string targetPath, int sizePx) {
    try {
      if (!File.Exists(targetPath) && !Directory.Exists(targetPath)) return "";
      using (Icon ico = Icon.ExtractAssociatedIcon(targetPath)) {
        if (ico == null) return "";
        using (Bitmap src = ico.ToBitmap())
        using (Bitmap dst = new Bitmap(sizePx, sizePx, PixelFormat.Format32bppArgb))
        using (Graphics g = Graphics.FromImage(dst))
        using (MemoryStream ms = new MemoryStream()) {
          g.InterpolationMode = InterpolationMode.HighQualityBicubic;
          g.SmoothingMode = SmoothingMode.HighQuality;
          g.PixelOffsetMode = PixelOffsetMode.HighQuality;
          g.Clear(Color.Transparent);
          g.DrawImage(src, 0, 0, sizePx, sizePx);
          dst.Save(ms, ImageFormat.Png);
          return "data:image/png;base64," + Convert.ToBase64String(ms.ToArray());
        }
      }
    } catch {
      return "";
    }
  }

  private static CachedAppMeta GetAppMeta(int pid, string fallbackName) {
    string exePath = TryGetProcessExePath(pid);
    if (string.IsNullOrEmpty(exePath)) {
      return new CachedAppMeta { displayName = fallbackName, iconDataUrl = "", exePath = "" };
    }

    lock (MetaLock) {
      CachedAppMeta cached;
      if (AppMetaCache.TryGetValue(exePath, out cached)) {
        return cached;
      }
    }

    string display = fallbackName;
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

    string iconUrl = RenderIconToPngDataUrl(exePath, 28);
    var meta = new CachedAppMeta { displayName = display, iconDataUrl = iconUrl, exePath = exePath };

    lock (MetaLock) {
      if (AppMetaCache.Count >= 140) {
        AppMetaCache.Clear();
      }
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
      lock (MetaLock) {
        CachedAppMeta cached;
        if (AppMetaCache.TryGetValue(targetPath, out cached)) {
          return cached.iconDataUrl ?? "";
        }
      }
      string iconUrl = RenderIconToPngDataUrl(targetPath, 32);
      lock (MetaLock) {
        if (AppMetaCache.Count >= 140) {
          AppMetaCache.Clear();
        }
        AppMetaCache[targetPath] = new CachedAppMeta { displayName = "", iconDataUrl = iconUrl, exePath = targetPath };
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
        ShowWindow(h, 6);
      } else {
        if (IsIconic(h)) ShowWindow(h, 9);
        BringWindowToTop(h);
        SetForegroundWindow(h);
      }
      return true;
    }
    if (action == "minimize") {
      return ShowWindow(h, 6);
    }
    if (action == "maximize") {
      return ShowWindow(h, IsZoomed(h) ? 9 : 3);
    }
    if (action == "close") {
      return PostMessage(h, 0x0010, IntPtr.Zero, IntPtr.Zero);
    }
    if (action == "toggle_topmost") {
      int exStyle = GetWindowLong(h, -20);
      bool isTop = (exStyle & 0x00000008) != 0;
      IntPtr insertAfter = isTop ? new IntPtr(-2) : new IntPtr(-1);
      return SetWindowPos(h, insertAfter, 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010);
    }
    return false;
  }

  public static bool KillProcessById(int pid) {
    try {
      if (pid <= 4) return false;
      using (var p = Process.GetProcessById(pid)) {
        p.Kill();
      }
      return true;
    } catch {
      return false;
    }
  }

  public static bool KillProcessGroup(string procName, int excludePid) {
    try {
      if (string.IsNullOrWhiteSpace(procName) || ProtectedProcs.Contains(procName)) return false;
      int currentSession;
      using (var self = Process.GetCurrentProcess()) {
        currentSession = self.SessionId;
      }
      bool any = false;
      var list = Process.GetProcessesByName(procName);
      foreach (var p in list) {
        try {
          if (p.Id > 4 && p.Id != excludePid && p.SessionId == currentSession) {
            p.Kill();
            any = true;
          }
        } catch { }
        finally {
          p.Dispose();
        }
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
    public string exePath;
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
        using (var proc = Process.GetProcessById((int)pid)) {
          procName = proc.ProcessName;
          memMb = (int)Math.Round(proc.WorkingSet64 / (1024.0 * 1024.0));
        }
      } catch { }
      if (procName == "TextInputHost") return true;

      var meta = GetAppMeta((int)pid, procName);

      list.Add(new WinItem {
        id = hWnd.ToInt64(),
        pid = (int)pid,
        title = title,
        processName = procName,
        displayName = meta.displayName,
        exePath = meta.exePath,
        iconDataUrl = meta.iconDataUrl,
        isActive = hWnd == fg,
        isMinimized = IsIconic(hWnd),
        isMaximized = IsZoomed(hWnd),
        isTopMost = (exStyle & 0x00000008) != 0,
        memoryMb = memMb
      });
      return list.Count < 36;
    }, IntPtr.Zero);
    return list;
  }

  public class ProcItem {
    public int pid;
    public string name;
    public string displayName;
    public string exePath;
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
      int currentSession;
      using (var self = Process.GetCurrentProcess()) {
        currentSession = self.SessionId;
      }
      var allProcs = Process.GetProcesses();
      foreach (var p in allProcs) {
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
              exePath = "",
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
        finally {
          p.Dispose();
        }
      }
    } catch { }

    var result = new List<ProcItem>(groups.Values);
    result.Sort((a, b) => b.memoryMb.CompareTo(a.memoryMb));
    if (result.Count > 28) result.RemoveRange(28, result.Count - 28);

    foreach (var item in result) {
      var meta = GetAppMeta(item.pid, item.name);
      item.displayName = meta.displayName;
      item.exePath = meta.exePath;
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

  private static T WithEndpointVolume<T>(Func<IAudioEndpointVolume, T> fn, T fallback) {
    IMMDeviceEnumerator enumerator = null;
    IMMDevice device = null;
    IAudioEndpointVolume ep = null;
    try {
      Type t = Type.GetTypeFromCLSID(new Guid("BCDE0395-E52F-467C-8E3D-C4579291692E"));
      enumerator = (IMMDeviceEnumerator)Activator.CreateInstance(t);
      enumerator.GetDefaultAudioEndpoint(0, 1, out device);
      if (device == null) return fallback;
      Guid iid = typeof(IAudioEndpointVolume).GUID;
      object epObj;
      device.Activate(ref iid, 23, IntPtr.Zero, out epObj);
      ep = (IAudioEndpointVolume)epObj;
      if (ep == null) return fallback;
      return fn(ep);
    } catch {
      return fallback;
    } finally {
      if (ep != null) { try { Marshal.ReleaseComObject(ep); } catch { } }
      if (device != null) { try { Marshal.ReleaseComObject(device); } catch { } }
      if (enumerator != null) { try { Marshal.ReleaseComObject(enumerator); } catch { } }
    }
  }

  public static int GetVolumePercent() {
    return WithEndpointVolume(ep => {
      float scalar = 0f;
      ep.GetMasterVolumeLevelScalar(out scalar);
      return (int)Math.Round(scalar * 100f);
    }, 50);
  }

  public static bool GetMuted() {
    return WithEndpointVolume(ep => {
      bool muted = false;
      ep.GetMute(out muted);
      return muted;
    }, false);
  }

  public static void SetVolumePercent(int pct) {
    float clamped = Math.Max(0f, Math.Min(1f, pct / 100f));
    WithEndpointVolume(ep => {
      ep.SetMasterVolumeLevelScalar(clamped, Guid.Empty);
      if (pct > 0) ep.SetMute(false, Guid.Empty);
      return true;
    }, false);
  }

  public static bool ToggleMute() {
    return WithEndpointVolume(ep => {
      bool muted = false;
      ep.GetMute(out muted);
      ep.SetMute(!muted, Guid.Empty);
      return !muted;
    }, false);
  }
}
