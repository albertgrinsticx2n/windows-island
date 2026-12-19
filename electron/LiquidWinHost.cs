using System;
using System.Collections.Generic;
using System.Data.OleDb;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Web.Script.Serialization;
using System.Windows.Forms;

public static class LiquidWinHostApp {
  public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

  [StructLayout(LayoutKind.Sequential)]
  public struct RECT {
    public int Left;
    public int Top;
    public int Right;
    public int Bottom;
    public int Width { get { return Right - Left; } }
    public int Height { get { return Bottom - Top; } }
  }

  [StructLayout(LayoutKind.Sequential)]
  public struct MONITORINFO {
    public int cbSize;
    public RECT rcMonitor;
    public RECT rcWork;
    public uint dwFlags;
  }

  private const int DWMWA_CLOAKED = 14;
  private const uint SWP_NOSIZE = 0x0001;
  private const uint SWP_NOMOVE = 0x0002;
  private const uint SWP_NOACTIVATE = 0x0010;
  private static readonly IntPtr HWND_TOPMOST = new IntPtr(-1);
  private static readonly IntPtr HWND_NOTOPMOST = new IntPtr(-2);

  [DllImport("user32.dll")]
  private static extern bool SetProcessDPIAware();

  [DllImport("user32.dll")]
  private static extern bool SetProcessDpiAwarenessContext(IntPtr dpiContext);

  [DllImport("kernel32.dll", SetLastError = true)]
  private static extern IntPtr OpenProcess(uint dwDesiredAccess, bool bInheritHandle, int dwProcessId);

  [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
  private static extern bool QueryFullProcessImageName(IntPtr hProcess, int dwFlags, StringBuilder lpExeName, ref int lpdwSize);

  [DllImport("kernel32.dll", SetLastError = true)]
  private static extern bool CloseHandle(IntPtr hObject);

  [DllImport("kernel32.dll", SetLastError = true)]
  private static extern IntPtr GetCurrentProcess();

  [DllImport("kernel32.dll", SetLastError = true)]
  private static extern bool SetProcessWorkingSetSize(IntPtr hProcess, IntPtr minSize, IntPtr maxSize);

  [DllImport("user32.dll", CharSet = CharSet.Unicode)]
  private static extern IntPtr FindWindow(string lpClassName, string lpWindowName);

  [DllImport("user32.dll", CharSet = CharSet.Unicode)]
  private static extern IntPtr FindWindowEx(IntPtr hwndParent, IntPtr hwndChildAfter, string lpszClass, string lpszWindow);

  [DllImport("user32.dll")]
  private static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

  [DllImport("user32.dll")]
  private static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);

  [DllImport("user32.dll")]
  private static extern bool IsWindow(IntPtr hWnd);

  [DllImport("user32.dll")]
  private static extern bool IsWindowVisible(IntPtr hWnd);

  [DllImport("user32.dll")]
  private static extern bool IsIconic(IntPtr hWnd);

  [DllImport("user32.dll")]
  private static extern bool IsZoomed(IntPtr hWnd);

  [DllImport("user32.dll", CharSet = CharSet.Unicode)]
  private static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);

  [DllImport("user32.dll")]
  private static extern int GetWindowTextLength(IntPtr hWnd);

  [DllImport("user32.dll", CharSet = CharSet.Unicode)]
  private static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);

  [DllImport("user32.dll")]
  private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

  [DllImport("user32.dll")]
  private static extern int GetWindowLong(IntPtr hWnd, int nIndex);

  [DllImport("user32.dll")]
  private static extern IntPtr GetForegroundWindow();

  [DllImport("user32.dll")]
  private static extern bool SetForegroundWindow(IntPtr hWnd);

  [DllImport("user32.dll")]
  private static extern bool BringWindowToTop(IntPtr hWnd);

  [DllImport("user32.dll")]
  private static extern bool PostMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);

  [DllImport("user32.dll")]
  private static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);

  [DllImport("user32.dll")]
  private static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);

  [DllImport("user32.dll")]
  private static extern IntPtr MonitorFromWindow(IntPtr hwnd, uint dwFlags);

  [DllImport("user32.dll")]
  private static extern bool GetMonitorInfo(IntPtr hMonitor, ref MONITORINFO lpmi);

  [DllImport("user32.dll")]
  private static extern bool LockWorkStation();

  [DllImport("user32.dll")]
  private static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);

  [StructLayout(LayoutKind.Sequential)]
  public struct POINT {
    public int X;
    public int Y;
  }

  [StructLayout(LayoutKind.Sequential)]
  public struct WINDOWPLACEMENT {
    public int length;
    public int flags;
    public int showCmd;
    public POINT ptMinPosition;
    public POINT ptMaxPosition;
    public RECT rcNormalPosition;
  }

  // CRITICAL: dwmapi.h wraps DWM_THUMBNAIL_PROPERTIES in #include <pshpack1.h> (Pack = 1, 45 bytes!)
  [StructLayout(LayoutKind.Sequential, Pack = 1)]
  public struct DWM_THUMBNAIL_PROPERTIES {
    public uint dwFlags;
    public RECT rcDestination;
    public RECT rcSource;
    public byte opacity;
    [MarshalAs(UnmanagedType.Bool)]
    public bool fVisible;
    [MarshalAs(UnmanagedType.Bool)]
    public bool fSourceClientAreaOnly;
  }

  [DllImport("user32.dll")]
  private static extern bool GetWindowPlacement(IntPtr hWnd, ref WINDOWPLACEMENT lpwndpl);

  [DllImport("dwmapi.dll")]
  private static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out int pvAttribute, int cbAttribute);

  [DllImport("dwmapi.dll")]
  private static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out RECT pvAttribute, int cbAttribute);

  [DllImport("dwmapi.dll")]
  private static extern int DwmSetWindowAttribute(IntPtr hwnd, int dwAttribute, ref int pvAttribute, int cbAttribute);

  [DllImport("dwmapi.dll")]
  private static extern int DwmRegisterThumbnail(IntPtr hwndDestination, IntPtr hwndSource, out IntPtr phThumbnailId);

  [DllImport("dwmapi.dll")]
  private static extern int DwmUnregisterThumbnail(IntPtr hThumbnailId);

  [DllImport("dwmapi.dll")]
  private static extern int DwmUpdateThumbnailProperties(IntPtr hThumbnailId, ref DWM_THUMBNAIL_PROPERTIES ptnProperties);

  [DllImport("dwmapi.dll")]
  private static extern int DwmFlush();

  [DllImport("shell32.dll")]
  private static extern int SHQueryUserNotificationState(out int pquns);

  [DllImport("user32.dll", CharSet = CharSet.Unicode)]
  private static extern IntPtr CreateWindowEx(
    int dwExStyle, string lpClassName, string lpWindowName, int dwStyle,
    int x, int y, int nWidth, int nHeight,
    IntPtr hWndParent, IntPtr hMenu, IntPtr hInstance, IntPtr lpParam);

  [DllImport("user32.dll")]
  private static extern bool DestroyWindow(IntPtr hWnd);

  [DllImport("user32.dll")]
  private static extern bool SetLayeredWindowAttributes(IntPtr hwnd, uint crKey, byte bAlpha, uint dwFlags);

  [DllImport("Magnification.dll")]
  private static extern bool MagInitialize();

  [DllImport("Magnification.dll")]
  private static extern bool MagUninitialize();

  [DllImport("Magnification.dll")]
  private static extern bool MagSetWindowSource(IntPtr hwnd, RECT rect);

  [DllImport("Magnification.dll")]
  private static extern bool MagSetWindowFilterList(IntPtr hwnd, int dwFilterMode, int count, IntPtr[] pHWND);

  // =========================================================================
  // Zero-WDA 60 FPS Live Desktop Magnifier Feed (Windows Magnification API)
  // Excludes Liquid Island's HWND inside DWM's private magnifier filter list
  // WITHOUT ever setting WDA_EXCLUDEFROMCAPTURE on Liquid Island!
  // -> 100% visible in Win+Shift+S / QQ / WeChat / OBS screenshots FOREVER!
  // -> True 60 FPS GPU real-time refraction when dragging windows behind glass!
  // -> 0% mouse cursor ghosting (MS_SHOWMAGNIFIEDCURSOR is disabled)!
  // =========================================================================

  private static readonly object MagLock = new object();
  private static System.Threading.Thread MagThread = null;
  private static IntPtr MagHostHwnd = IntPtr.Zero;
  private static IntPtr MagChildHwnd = IntPtr.Zero;
  private static long MagExcludeHwndVal = 0;
  private static RECT MagTargetRect;
  private static volatile bool MagNeedsUpdate = false;
  private static volatile bool MagStopRequested = false;

  private static Dictionary<string, object> StartOrUpdateMagFeed(long excludeHwndVal, int x, int y, int w, int h) {
    if (w < 16 || h < 16) {
      return new Dictionary<string, object> { { "ok", false }, { "error", "invalid size" } };
    }

    System.Threading.ManualResetEvent readyEv = null;
    lock (MagLock) {
      MagExcludeHwndVal = excludeHwndVal;
      MagTargetRect = new RECT { Left = x, Top = y, Right = x + w, Bottom = y + h };
      MagStopRequested = false;

      if (MagThread != null && MagThread.IsAlive && MagHostHwnd != IntPtr.Zero) {
        MagNeedsUpdate = true;
        return new Dictionary<string, object> {
          { "ok", true },
          { "hostHwnd", MagHostHwnd.ToInt64().ToString() },
        };
      }

      MagHostHwnd = IntPtr.Zero;
      MagChildHwnd = IntPtr.Zero;
      readyEv = new System.Threading.ManualResetEvent(false);

      var t = new System.Threading.Thread(() => {
        IntPtr host = IntPtr.Zero;
        IntPtr child = IntPtr.Zero;
        bool magInited = false;
        try {
          magInited = MagInitialize();
          if (!magInited) {
            readyEv.Set();
            return;
          }

          RECT r;
          long exVal;
          lock (MagLock) {
            r = MagTargetRect;
            exVal = MagExcludeHwndVal;
          }
          int rw = Math.Max(16, r.Right - r.Left);
          int rh = Math.Max(16, r.Bottom - r.Top);

          const int WS_CHILD = 0x40000000;
          const int WS_VISIBLE = 0x10000000;
          const int WS_POPUP = unchecked((int)0x80000000);
          const int WS_EX_LAYERED = 0x00080000;
          const int WS_EX_TRANSPARENT = 0x00000020;
          const int WS_EX_TOOLWINDOW = 0x00000080;
          const int WS_EX_NOACTIVATE = 0x08000000;
          const int MW_FILTERMODE_EXCLUDE = 0;

          // Invisible-to-eye (alpha=1/255) click-through bottom-most host captured natively by WGC
          host = CreateWindowEx(
            WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE,
            "STATIC", "LIQUID_MAG_FEED_HOST", WS_POPUP | WS_VISIBLE,
            r.Left, r.Top, rw, rh, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero
          );
          if (host == IntPtr.Zero) {
            readyEv.Set();
            return;
          }
          SetLayeredWindowAttributes(host, 0, 1, 2); // LWA_ALPHA = 2
          SetWindowPos(host, new IntPtr(1), r.Left, r.Top, rw, rh, SWP_NOACTIVATE); // HWND_BOTTOM

          // Child Magnifier without MS_SHOWMAGNIFIEDCURSOR -> 0% cursor ghosting!
          child = CreateWindowEx(
            0, "Magnifier", "LiquidMagChild", WS_CHILD | WS_VISIBLE,
            0, 0, rw, rh, host, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero
          );
          if (child == IntPtr.Zero) {
            DestroyWindow(host);
            readyEv.Set();
            return;
          }

          var filterList = exVal != 0
            ? new IntPtr[] { new IntPtr(exVal), host }
            : new IntPtr[] { host };
          MagSetWindowFilterList(child, MW_FILTERMODE_EXCLUDE, filterList.Length, filterList);
          MagSetWindowSource(child, r);

          lock (MagLock) {
            MagHostHwnd = host;
            MagChildHwnd = child;
            MagNeedsUpdate = false;
          }
          readyEv.Set();

          var timer = new Timer { Interval = 16 }; // True 60 FPS DWM live surface refresh
          timer.Tick += (s, e) => {
            if (MagStopRequested) {
              timer.Stop();
              timer.Dispose();
              Application.ExitThread();
              return;
            }
            RECT curRect;
            long curEx;
            bool needUpd;
            lock (MagLock) {
              curRect = MagTargetRect;
              curEx = MagExcludeHwndVal;
              needUpd = MagNeedsUpdate;
              MagNeedsUpdate = false;
            }
            if (needUpd) {
              int nw = Math.Max(16, curRect.Right - curRect.Left);
              int nh = Math.Max(16, curRect.Bottom - curRect.Top);
              SetWindowPos(host, new IntPtr(1), curRect.Left, curRect.Top, nw, nh, SWP_NOACTIVATE);
              SetWindowPos(child, IntPtr.Zero, 0, 0, nw, nh, 0x0004 | SWP_NOACTIVATE); // SWP_NOZORDER
              var nextFilter = curEx != 0
                ? new IntPtr[] { new IntPtr(curEx), host }
                : new IntPtr[] { host };
              MagSetWindowFilterList(child, MW_FILTERMODE_EXCLUDE, nextFilter.Length, nextFilter);
            }
            MagSetWindowSource(child, curRect);
          };
          timer.Start();
          Application.Run();
        } catch {
          try { readyEv.Set(); } catch { }
        } finally {
          lock (MagLock) {
            if (MagHostHwnd == host) MagHostHwnd = IntPtr.Zero;
            if (MagChildHwnd == child) MagChildHwnd = IntPtr.Zero;
          }
          if (child != IntPtr.Zero) { try { DestroyWindow(child); } catch { } }
          if (host != IntPtr.Zero) { try { DestroyWindow(host); } catch { } }
          if (magInited) { try { MagUninitialize(); } catch { } }
        }
      });
      t.IsBackground = true;
      t.SetApartmentState(System.Threading.ApartmentState.STA);
      MagThread = t;
      t.Start();
    }

    readyEv.WaitOne(1800);
    readyEv.Dispose();
    long hVal;
    lock (MagLock) { hVal = MagHostHwnd.ToInt64(); }
    return new Dictionary<string, object> {
      { "ok", hVal != 0 },
      { "hostHwnd", hVal != 0 ? hVal.ToString() : "" },
    };
  }

  private static bool StopMagFeed() {
    MagStopRequested = true;
    return true;
  }

  // =========================================================================
  // Apple-Style Top-Down Window Unfold & Upward Collapse Transition Engine
  // Uses self-owned rounded-corner GPU DWM thumbnails + single-shot transition
  // suppression (guaranteed try/finally restore). STRICTLY skips all anti-cheat
  // and active game processes so League of Legends / Vanguard are NEVER touched!
  // =========================================================================

  private static int ActiveAnimToken = 0;

  private static bool IsSafeToAnimateWindow(IntPtr h) {
    if (h == IntPtr.Zero || !IsWindow(h)) return false;
    try {
      int quns = 0;
      if (SHQueryUserNotificationState(out quns) == 0 && quns == 3) return false;
      uint pid = 0;
      GetWindowThreadProcessId(h, out pid);
      if (pid <= 4) return false;
      string procName = "";
      try {
        using (var p = Process.GetProcessById((int)pid)) {
          procName = p.ProcessName ?? "";
        }
      } catch { return false; }
      if (AntiCheatProtectedProcs.Contains(procName) || ActiveGameMatchProcs.Contains(procName)) {
        return false;
      }
      return true;
    } catch {
      return false;
    }
  }

  private static RECT GetWindowVisualRect(IntPtr h) {
    RECT r = new RECT();
    if (!IsIconic(h)) {
      if (DwmGetWindowAttribute(h, 9, out r, Marshal.SizeOf(typeof(RECT))) == 0 && r.Width > 20 && r.Height > 20) {
        return r;
      }
      if (GetWindowRect(h, out r) && r.Width > 20 && r.Height > 20) {
        return r;
      }
    }

    // Window is minimized: compute its EXACT restored/maximized rect BEFORE restoring!
    IntPtr mon = MonitorFromWindow(h, 2);
    MONITORINFO mi = new MONITORINFO();
    mi.cbSize = Marshal.SizeOf(typeof(MONITORINFO));
    bool hasMon = GetMonitorInfo(mon, ref mi);
    RECT work = hasMon ? mi.rcWork : new RECT { Left = 0, Top = 0, Right = 1920, Bottom = 1040 };

    WINDOWPLACEMENT wp = new WINDOWPLACEMENT();
    wp.length = Marshal.SizeOf(typeof(WINDOWPLACEMENT));
    if (GetWindowPlacement(h, ref wp)) {
      const int WPF_RESTORETOMAXIMIZED = 0x0002;
      if ((wp.flags & WPF_RESTORETOMAXIMIZED) != 0 || wp.showCmd == 3) {
        return work;
      }
      RECT norm = wp.rcNormalPosition;
      int nw = norm.Right - norm.Left;
      int nh = norm.Bottom - norm.Top;
      if (nw > 40 && nh > 40) {
        return new RECT {
          Left = work.Left + norm.Left,
          Top = work.Top + norm.Top,
          Right = work.Left + norm.Right,
          Bottom = work.Top + norm.Bottom,
        };
      }
    }
    return new RECT {
      Left = work.Left + (work.Width - 1100) / 2,
      Top = work.Top + 96,
      Right = work.Left + (work.Width + 1100) / 2,
      Bottom = work.Top + Math.Min(work.Height - 40, 820),
    };
  }

  private static int LerpInt(int a, int b, double t) {
    return (int)Math.Round(a + (b - a) * t);
  }

  private static void SetDwmTransitionsDisabled(IntPtr h, bool disabled) {
    try {
      int val = disabled ? 1 : 0;
      DwmSetWindowAttribute(h, 3, ref val, sizeof(int)); // DWMWA_TRANSITIONS_FORCEDISABLED = 3
    } catch { }
  }

  private static bool AnimateWindowTopDown(long hwndVal, bool isUnfold, int ox, int oy, int ow, int oh) {
    IntPtr h = new IntPtr(hwndVal);
    if (h == IntPtr.Zero || !IsWindow(h)) return false;

    // Never touch anti-cheat or active game windows!
    if (!IsSafeToAnimateWindow(h)) {
      return WindowAction(hwndVal, isUnfold ? "focus" : "minimize");
    }

    // Already active foreground window? Nothing to unfold!
    if (isUnfold && !IsIconic(h) && GetForegroundWindow() == h) {
      return true;
    }

    RECT targetRect = GetWindowVisualRect(h);
    if (targetRect.Width < 40 || targetRect.Height < 40) {
      return WindowAction(hwndVal, isUnfold ? "focus" : "minimize");
    }

    // Default origin cleanly to top-center of target's monitor if caller didn't supply icon rect
    if (ow <= 0 || oh <= 0) {
      IntPtr mon = MonitorFromWindow(h, 2);
      MONITORINFO mi = new MONITORINFO();
      mi.cbSize = Marshal.SizeOf(typeof(MONITORINFO));
      int monCenterX = GetMonitorInfo(mon, ref mi) ? (mi.rcMonitor.Left + mi.rcMonitor.Right) / 2 : 960;
      int monTop = GetMonitorInfo(mon, ref mi) ? mi.rcMonitor.Top + 36 : 36;
      ox = monCenterX - 36;
      oy = monTop;
      ow = 72;
      oh = 48;
    }

    // Anchor pill-origin cleanly inside/beneath the clicked Top Dock icon
    int pillW = Math.Max(76, ow + 20);
    int pillH = Math.Max(50, oh + 8);
    int pillX = ox + (ow - pillW) / 2;
    int pillY = oy + Math.Max(4, oh / 4);
    RECT originRect = new RECT { Left = pillX, Top = pillY, Right = pillX + pillW, Bottom = pillY + pillH };

    int token = System.Threading.Interlocked.Increment(ref ActiveAnimToken);
    var t = new System.Threading.Thread(() => {
      IntPtr host = IntPtr.Zero;
      IntPtr thumb = IntPtr.Zero;
      try {
        const int WS_POPUP = unchecked((int)0x80000000);
        const int WS_VISIBLE = 0x10000000;
        const int WS_EX_LAYERED = 0x00080000;
        const int WS_EX_TRANSPARENT = 0x00000020;
        const int WS_EX_TOPMOST = 0x00000008;
        const int WS_EX_TOOLWINDOW = 0x00000080;
        const int WS_EX_NOACTIVATE = 0x08000000;
        const uint SWP_SHOWWINDOW = 0x0040;
        const uint DWM_TNP_RECTDESTINATION = 0x00000001;
        const uint DWM_TNP_OPACITY = 0x00000004;
        const uint DWM_TNP_VISIBLE = 0x00000008;
        const uint DWM_TNP_SOURCECLIENTAREAONLY = 0x00000010;

        RECT startR = isUnfold ? originRect : targetRect;
        RECT endR = isUnfold ? targetRect : originRect;

        host = CreateWindowEx(
          WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_TOPMOST | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE,
          "STATIC", "", WS_POPUP | WS_VISIBLE,
          startR.Left, startR.Top, Math.Max(32, startR.Width), Math.Max(32, startR.Height),
          IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero
        );
        if (host == IntPtr.Zero) {
          WindowAction(hwndVal, isUnfold ? "focus" : "minimize");
          return;
        }
        SetLayeredWindowAttributes(host, 0, 255, 2);
        int roundPref = 2; // DWMWCP_ROUND
        DwmSetWindowAttribute(host, 33, ref roundPref, sizeof(int));

        int hr = DwmRegisterThumbnail(host, h, out thumb);
        if (hr != 0 || thumb == IntPtr.Zero) {
          WindowAction(hwndVal, isUnfold ? "focus" : "minimize");
          return;
        }

        // For minimize: paint 100% opaque thumbnail over real window FIRST, then silently minimize real window (0 bottom-taskbar zoom!)
        if (!isUnfold) {
          var initProps = new DWM_THUMBNAIL_PROPERTIES {
            dwFlags = DWM_TNP_RECTDESTINATION | DWM_TNP_OPACITY | DWM_TNP_VISIBLE | DWM_TNP_SOURCECLIENTAREAONLY,
            rcDestination = new RECT { Left = 0, Top = 0, Right = startR.Width, Bottom = startR.Height },
            opacity = 255,
            fVisible = true,
            fSourceClientAreaOnly = false,
          };
          int hrInit = DwmUpdateThumbnailProperties(thumb, ref initProps);
          if (hrInit != 0) {
            WindowAction(hwndVal, "minimize");
            return;
          }
          DwmFlush();
          DwmFlush();

          try {
            SetDwmTransitionsDisabled(h, true);
            ShowWindow(h, 6); // SW_MINIMIZE (keep DWM transitions disabled across 2 composition frames!)
            DwmFlush();
            DwmFlush();
          } finally {
            SetDwmTransitionsDisabled(h, false);
          }
        }

        // Silky vsync-locked Apple top-down bloom / upward-tuck animation
        double durMs = isUnfold ? 285.0 : 245.0;
        var sw = Stopwatch.StartNew();
        bool firstFrame = true;
        while (ActiveAnimToken == token) {
          double p = Math.Min(1.0, sw.Elapsed.TotalMilliseconds / durMs);
          double ex, ey;
          byte op;
          if (isUnfold) {
            // Apple top-down cascade: horizontal blooms smoothly, vertical drops gracefully from top icon!
            ex = 1.0 - Math.Pow(1.0 - p, 3.0);
            ey = 1.0 - Math.Pow(1.0 - p, 3.35);
            op = (byte)Math.Min(255, Math.Max(48, (int)Math.Round(48 + 207 * Math.Min(1.0, p * 2.4))));
          } else {
            // Apple upward tuck: smoothly gathers and glides upward directly back into the top Dock icon!
            double ease = p < 0.5 ? 4.0 * p * p * p : 1.0 - Math.Pow(-2.0 * p + 2.0, 3.0) / 2.0;
            ex = ease;
            ey = Math.Pow(ease, 0.92);
            op = (byte)Math.Max(0, Math.Min(255, (int)Math.Round(255 * Math.Min(1.0, (1.0 - p) * 2.4))));
          }

          int cx = LerpInt(startR.Left, endR.Left, ex);
          int cy = LerpInt(startR.Top, endR.Top, ey);
          int cw = Math.Max(32, LerpInt(startR.Width, endR.Width, ex));
          int ch = Math.Max(24, LerpInt(startR.Height, endR.Height, ey));

          SetWindowPos(host, HWND_TOPMOST, cx, cy, cw, ch, SWP_NOACTIVATE | SWP_SHOWWINDOW);
          var props = new DWM_THUMBNAIL_PROPERTIES {
            dwFlags = DWM_TNP_RECTDESTINATION | DWM_TNP_OPACITY | DWM_TNP_VISIBLE | DWM_TNP_SOURCECLIENTAREAONLY,
            rcDestination = new RECT { Left = 0, Top = 0, Right = cw, Bottom = ch },
            opacity = op,
            fVisible = true,
            fSourceClientAreaOnly = false,
          };
          int hrUpd = DwmUpdateThumbnailProperties(thumb, ref props);
          if (firstFrame && hrUpd != 0) {
            WindowAction(hwndVal, isUnfold ? "focus" : "minimize");
            return;
          }
          firstFrame = false;
          if (p >= 1.0) break;
          DwmFlush();
        }

        // For unfold: silently restore & focus real window underneath our arrived thumbnail (0 bottom-up zoom!)
        if (isUnfold) {
          try {
            SetDwmTransitionsDisabled(h, true);
            WindowAction(hwndVal, "focus");
            DwmFlush();
            DwmFlush();
          } finally {
            SetDwmTransitionsDisabled(h, false);
          }
        }
      } catch {
        try { WindowAction(hwndVal, isUnfold ? "focus" : "minimize"); } catch { }
      } finally {
        if (thumb != IntPtr.Zero) { try { DwmUnregisterThumbnail(thumb); } catch { } }
        if (host != IntPtr.Zero) { try { DestroyWindow(host); } catch { } }
      }
    });
    t.IsBackground = true;
    t.SetApartmentState(System.Threading.ApartmentState.STA);
    t.Start();
    return true;
  }

  private static HashSet<long> SnapshotVisibleHwnds(int excludePid) {
    var set = new HashSet<long>();
    int selfPid = Process.GetCurrentProcess().Id;
    EnumWindows((h, lp) => {
      if (!IsWindowVisible(h)) return true;
      uint pid = 0;
      GetWindowThreadProcessId(h, out pid);
      if ((int)pid == excludePid || (int)pid == selfPid) return true;
      if (GetWindowTextLength(h) > 0) set.Add(h.ToInt64());
      return true;
    }, IntPtr.Zero);
    return set;
  }

  /// <summary>
  /// Watches briefly (up to 1.8s) for a newly launched app's top-level window and unfolds it
  /// smoothly downward from the clicked Top Dock icon! Strictly skips game/anti-cheat windows.
  /// </summary>
  private static bool WatchAndUnfoldNewWindow(int excludePid, int ox, int oy, int ow, int oh) {
    var before = SnapshotVisibleHwnds(excludePid);
    int selfPid = Process.GetCurrentProcess().Id;
    var t = new System.Threading.Thread(() => {
      try {
        var sw = Stopwatch.StartNew();
        IntPtr found = IntPtr.Zero;
        while (sw.ElapsedMilliseconds < 1800 && found == IntPtr.Zero) {
          System.Threading.Thread.Sleep(35);
          EnumWindows((h, lp) => {
            if (!IsWindowVisible(h) || IsIconic(h)) return true;
            long id = h.ToInt64();
            if (before.Contains(id)) return true;
            int exStyle = GetWindowLong(h, -20);
            if ((exStyle & 0x00000080) != 0) return true; // skip WS_EX_TOOLWINDOW
            int cloaked = 0;
            if (DwmGetWindowAttribute(h, DWMWA_CLOAKED, out cloaked, sizeof(int)) == 0 && cloaked != 0) return true;
            if (GetWindowTextLength(h) <= 0) return true;
            uint pid = 0;
            GetWindowThreadProcessId(h, out pid);
            if ((int)pid == excludePid || (int)pid == selfPid) return true;
            RECT r;
            if (!GetWindowRect(h, out r) || r.Width < 200 || r.Height < 140) return true;
            if (!IsSafeToAnimateWindow(h)) return true;
            found = h;
            return false;
          }, IntPtr.Zero);
        }
        if (found != IntPtr.Zero && IsWindow(found)) {
          // Only unfold standard minimizable app windows (never touch splash screens or modal dialogs!)
          int style = GetWindowLong(found, -16);
          if ((style & 0x00020000) != 0) { // WS_MINIMIZEBOX
            try {
              SetDwmTransitionsDisabled(found, true);
              ShowWindow(found, 6); // SW_MINIMIZE (instant, 0 native zoom)
              DwmFlush();
              DwmFlush();
            } finally {
              SetDwmTransitionsDisabled(found, false);
            }
            AnimateWindowTopDown(found.ToInt64(), true, ox, oy, ow, oh);
          }
        }
      } catch { }
    });
    t.IsBackground = true;
    t.Start();
    return true;
  }

  // =========================================================================
  // Anti-Cheat & Game Process Protection Lists
  // NEVER call OpenProcess / FileVersionInfo on anti-cheat protected processes!
  // =========================================================================

  private static readonly HashSet<string> AntiCheatProtectedProcs = new HashSet<string>(StringComparer.OrdinalIgnoreCase) {
    "League of Legends", "LeagueClient", "LeagueClientUx", "LeagueClientUxRender", "LeagueCrashHandler64",
    "RiotClientServices", "RiotClientUx", "RiotClientUxRender", "vgc", "vgtray",
    "VALORANT-Win64-Shipping", "VALORANT", "WeGame", "TenioDL", "SGuard64", "SGuardSvc64", "ACE-Tray",
    "cs2", "dota2", "TslGame", "BEService", "EasyAntiCheat", "EasyAntiCheat_EOS",
    "GenshinImpact", "YuanShen", "StarRail", "NarakaBladepoint", "DeltaForceClient-Win64-Shipping",
    "Overwatch", "r5apex", "GTA5", "Cyberpunk2077", "eldenring", "b1-Win64-Shipping"
  };

  // Active in-game match binaries ONLY: hide overlay & pause WGC strictly during actual matches!
  // NEVER include 24/7 background tray services like `vgc` or `RiotClientServices`, otherwise
  // real-time Liquid Glass capture would stay paused even on the normal desktop!
  private static readonly HashSet<string> ActiveGameMatchProcs = new HashSet<string>(StringComparer.OrdinalIgnoreCase) {
    "League of Legends", "VALORANT-Win64-Shipping", "cs2", "dota2", "TslGame",
    "GenshinImpact", "YuanShen", "StarRail", "NarakaBladepoint", "DeltaForceClient-Win64-Shipping",
    "Overwatch", "r5apex", "GTA5", "Cyberpunk2077", "eldenring", "b1-Win64-Shipping"
  };

  /// <summary>
  /// Returns:
  ///  - hideOverlay / pauseCapture: true ONLY when an active in-game match executable
  ///    (e.g. League of Legends.exe) or exclusive/borderless D3D fullscreen game is running.
  /// </summary>
  private static Dictionary<string, object> GetGameGuardState(int excludePid) {
    bool hideOverlay = false;
    bool pauseCapture = false;
    string detectedProc = "";

    try {
      // 1. Check OS exclusive D3D fullscreen state
      int quns = 0;
      if (SHQueryUserNotificationState(out quns) == 0 && quns == 3) {
        hideOverlay = true;
        pauseCapture = true;
        detectedProc = "D3D_FULLSCREEN";
      }

      // 2. Check active in-game match processes using ProcessName only (NO OpenProcess handle!)
      if (!hideOverlay) {
        foreach (var p in Process.GetProcesses()) {
          try {
            string name = p.ProcessName;
            if (ActiveGameMatchProcs.Contains(name)) {
              hideOverlay = true;
              pauseCapture = true;
              detectedProc = name;
              break;
            }
          } catch { }
          finally { p.Dispose(); }
        }
      }

      // 3. Check borderless fullscreen game covering 100% of a monitor
      if (!hideOverlay && quns == 2) {
        IntPtr fg = GetForegroundWindow();
        if (fg != IntPtr.Zero) {
          uint pid = 0;
          GetWindowThreadProcessId(fg, out pid);
          if ((int)pid != excludePid) {
            var clsSb = new StringBuilder(64);
            GetClassName(fg, clsSb, clsSb.Capacity);
            string cls = clsSb.ToString();
            if (cls != "Progman" && cls != "WorkerW" && cls != "Shell_TrayWnd" && cls != "Windows.UI.Core.CoreWindow") {
              RECT wr;
              if (GetWindowRect(fg, out wr)) {
                IntPtr mon = MonitorFromWindow(fg, 2);
                MONITORINFO mi = new MONITORINFO();
                mi.cbSize = Marshal.SizeOf(typeof(MONITORINFO));
                if (GetMonitorInfo(mon, ref mi)) {
                  bool coversFull =
                    wr.Left <= mi.rcMonitor.Left &&
                    wr.Top <= mi.rcMonitor.Top &&
                    wr.Right >= mi.rcMonitor.Right &&
                    wr.Bottom >= mi.rcMonitor.Bottom;
                  if (coversFull) {
                    string procName = "";
                    try {
                      using (var p = Process.GetProcessById((int)pid)) {
                        procName = (p.ProcessName ?? "").ToLowerInvariant();
                      }
                    } catch { }
                    if (procName != "chrome" && procName != "msedge" && procName != "firefox" && procName != "code" && procName != "explorer" && procName != "antigravity" && procName != "electron" && procName != "windowsterminal") {
                      hideOverlay = true;
                      pauseCapture = true;
                      detectedProc = procName;
                    }
                  }
                }
              }
            }
          }
        }
      }
    } catch { }

    return new Dictionary<string, object> {
      { "hideOverlay", hideOverlay },
      { "pauseCapture", pauseCapture },
      { "process", detectedProc },
    };
  }

  // =========================================================================
  // True CREATE_NO_WINDOW Hidden CLI Runner (zero Windows 11 Terminal flash!)
  // =========================================================================

  private static Dictionary<string, object> RunHiddenCli(string binPath, string[] args, int timeoutMs) {
    try {
      if (string.IsNullOrWhiteSpace(binPath)) {
        return new Dictionary<string, object> { { "ok", false }, { "error", "empty binary" } };
      }
      var sbArgs = new StringBuilder();
      if (args != null) {
        for (int i = 0; i < args.Length; i++) {
          if (i > 0) sbArgs.Append(' ');
          string a = args[i] ?? "";
          if (a.IndexOf(' ') >= 0 || a.IndexOf('"') >= 0 || a.Length == 0) {
            sbArgs.Append('"').Append(a.Replace("\"", "\\\"")).Append('"');
          } else {
            sbArgs.Append(a);
          }
        }
      }

      var psi = new ProcessStartInfo {
        FileName = binPath,
        Arguments = sbArgs.ToString(),
        UseShellExecute = false,
        CreateNoWindow = true,
        WindowStyle = ProcessWindowStyle.Hidden,
        RedirectStandardOutput = true,
        RedirectStandardError = true,
        StandardOutputEncoding = Encoding.UTF8,
        StandardErrorEncoding = Encoding.UTF8,
      };

      using (var p = Process.Start(psi)) {
        if (p == null) {
          return new Dictionary<string, object> { { "ok", false }, { "error", "spawn failed" } };
        }
        var outTask = p.StandardOutput.ReadToEndAsync();
        var errTask = p.StandardError.ReadToEndAsync();
        bool exited = p.WaitForExit(Math.Max(1000, Math.Min(25000, timeoutMs)));
        if (!exited) {
          try { p.Kill(); } catch { }
          return new Dictionary<string, object> { { "ok", false }, { "error", "timeout" } };
        }
        string stdout = outTask.Wait(1000) ? outTask.Result : "";
        string stderr = errTask.Wait(1000) ? errTask.Result : "";
        return new Dictionary<string, object> {
          { "ok", p.ExitCode == 0 },
          { "code", p.ExitCode },
          { "stdout", stdout },
          { "stderr", stderr },
        };
      }
    } catch (Exception ex) {
      return new Dictionary<string, object> { { "ok", false }, { "error", ex.Message } };
    }
  }

  // =========================================================================
  // Windows, Processes, Icons, Audio, Battery, StartApps, SystemIndex
  // =========================================================================

  private class CachedAppMeta {
    public string displayName;
    public string iconDataUrl;
    public string exePath;
  }

  private static readonly Dictionary<string, CachedAppMeta> AppMetaCache =
    new Dictionary<string, CachedAppMeta>(StringComparer.OrdinalIgnoreCase);
  private static readonly object MetaLock = new object();

  private static ImageCodecInfo CachedJpegCodec = null;
  private static EncoderParameters CachedJpegParams = null;

  private static ImageCodecInfo GetJpegCodec() {
    if (CachedJpegCodec != null) return CachedJpegCodec;
    foreach (var c in ImageCodecInfo.GetImageEncoders()) {
      if (c.MimeType == "image/jpeg") {
        CachedJpegCodec = c;
        break;
      }
    }
    if (CachedJpegParams == null) {
      CachedJpegParams = new EncoderParameters(1);
      CachedJpegParams.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, 88L);
    }
    return CachedJpegCodec;
  }

  private static string LastDirtySig = "";

  /// <summary>
  /// Zero-WDA desktop change detector (~1-2ms, NEVER hides Liquid Island from screenshots!).
  /// Checks foreground window handle/rect AND 2 thin transparent border strips on the outer
  /// left/bottom edges of the overlay region. Only when these change does main.cjs run a
  /// ~26ms pulse-excluded RGB backdrop capture!
  /// </summary>
  private static Dictionary<string, object> CheckBackdropDirty(int x, int y, int w, int h) {
    try {
      IntPtr fg = GetForegroundWindow();
      string fgRectPart = "0";
      if (fg != IntPtr.Zero) {
        uint fgPid = 0;
        GetWindowThreadProcessId(fg, out fgPid);
        if (fgPid > 4) {
          try {
            using (var p = Process.GetProcessById((int)fgPid)) {
              if (ScreenshotToolProcs.Contains(p.ProcessName)) {
                return new Dictionary<string, object> { { "dirty", false }, { "skipped", true } };
              }
            }
          } catch { }
        }
        RECT r;
        if (GetWindowRect(fg, out r)) {
          fgRectPart = fg.ToInt64().ToString() + ":" + r.Left + "," + r.Top + "," + r.Right + "," + r.Bottom;
        }
      }

      // Sample a tiny 16x16 strip near outer bottom-left & top-left margins (always outside the pill)
      ulong pixHash = 14695981039346656037UL;
      if (w >= 40 && h >= 40) {
        int stripW = Math.Min(w, 256);
        using (var strip = new Bitmap(stripW, 4, PixelFormat.Format32bppRgb)) {
          using (var g = Graphics.FromImage(strip)) {
            // Sample 4px row near bottom edge of overlay rect (transparent outside expanded panel)
            g.CopyFromScreen(x + Math.Max(0, (w - stripW) / 2), y + Math.Max(0, h - 8), 0, 0, new Size(stripW, 4), CopyPixelOperation.SourceCopy);
          }
          var bd = strip.LockBits(new Rectangle(0, 0, stripW, 4), ImageLockMode.ReadOnly, PixelFormat.Format32bppRgb);
          try {
            int stride = Math.Abs(bd.Stride);
            byte[] buf = new byte[stride];
            Marshal.Copy(bd.Scan0, buf, 0, stride);
            for (int i = 0; i < stripW * 4; i += 16) {
              pixHash ^= buf[i]; pixHash *= 1099511628211UL;
              pixHash ^= buf[i + 1]; pixHash *= 1099511628211UL;
              pixHash ^= buf[i + 2]; pixHash *= 1099511628211UL;
            }
          } finally {
            strip.UnlockBits(bd);
          }
        }
      }

      string sig = fgRectPart + "|" + pixHash.ToString("x16");
      bool dirty = (sig != LastDirtySig);
      LastDirtySig = sig;
      return new Dictionary<string, object> {
        { "dirty", dirty },
        { "skipped", false },
      };
    } catch {
      return new Dictionary<string, object> { { "dirty", false }, { "skipped", false } };
    }
  }

  private static readonly HashSet<string> ScreenshotToolProcs = new HashSet<string>(StringComparer.OrdinalIgnoreCase) {
    "ScreenClippingHost", "SnippingTool", "Snipaste", "PixPin", "ShareX", "FSCapture"
  };

  /// <summary>
  /// Captures ONLY the exact overlay rectangle (x, y, w, h in physical px) as pure 32-bit RGB
  /// (ZERO mouse cursor, ZERO YUV 4:2:0 color bleed, ZERO 16:10/16:9 distortion).
  /// Computes a fast pixel stride hash first so static desktops skip JPEG encode & IPC completely!
  /// </summary>
  private static Dictionary<string, object> CaptureScreenRegion(int x, int y, int w, int h, int outW, int outH, string prevHash) {
    try {
      // Never pulse-capture while a screenshot tool is actively foregrounded
      IntPtr fg = GetForegroundWindow();
      if (fg != IntPtr.Zero) {
        uint fgPid = 0;
        GetWindowThreadProcessId(fg, out fgPid);
        if (fgPid > 4) {
          try {
            using (var p = Process.GetProcessById((int)fgPid)) {
              if (ScreenshotToolProcs.Contains(p.ProcessName)) {
                return new Dictionary<string, object> { { "skipped", true } };
              }
            }
          } catch { }
        }
      }

      if (w < 16 || h < 16) return new Dictionary<string, object> { { "changed", false } };
      int tw = outW >= 16 ? Math.Min(w, outW) : w;
      int th = outH >= 16 ? Math.Min(h, outH) : h;

      using (var rawBmp = new Bitmap(w, h, PixelFormat.Format32bppRgb)) {
        using (var gRaw = Graphics.FromImage(rawBmp)) {
          gRaw.CopyFromScreen(x, y, 0, 0, new Size(w, h), CopyPixelOperation.SourceCopy);
        }

        Bitmap target = rawBmp;
        Bitmap scaledBmp = null;
        try {
          if (tw != w || th != h) {
            scaledBmp = new Bitmap(tw, th, PixelFormat.Format32bppRgb);
            using (var gScale = Graphics.FromImage(scaledBmp)) {
              gScale.InterpolationMode = InterpolationMode.Bilinear;
              gScale.PixelOffsetMode = PixelOffsetMode.Half;
              gScale.CompositingMode = CompositingMode.SourceCopy;
              gScale.DrawImage(rawBmp, new Rectangle(0, 0, tw, th), new Rectangle(0, 0, w, h), GraphicsUnit.Pixel);
            }
            target = scaledBmp;
          }

          // Ultra-fast FNV-1a hash over 24 evenly spaced scanlines (<0.3ms)
          ulong hashVal = 14695981039346656037UL;
          var bd = target.LockBits(new Rectangle(0, 0, tw, th), ImageLockMode.ReadOnly, PixelFormat.Format32bppRgb);
          try {
            int stride = Math.Abs(bd.Stride);
            byte[] rowBuf = new byte[stride];
            int rowStep = Math.Max(1, th / 24);
            for (int row = 0; row < th; row += rowStep) {
              Marshal.Copy(IntPtr.Add(bd.Scan0, row * bd.Stride), rowBuf, 0, stride);
              for (int col = 0; col < tw * 4; col += 32) {
                hashVal ^= rowBuf[col];
                hashVal *= 1099511628211UL;
                hashVal ^= rowBuf[col + 1];
                hashVal *= 1099511628211UL;
                hashVal ^= rowBuf[col + 2];
                hashVal *= 1099511628211UL;
              }
            }
          } finally {
            target.UnlockBits(bd);
          }

          string hashHex = hashVal.ToString("x16");
          if (!string.IsNullOrEmpty(prevHash) && hashHex == prevHash) {
            return new Dictionary<string, object> {
              { "changed", false },
              { "hash", hashHex },
            };
          }

          using (var ms = new MemoryStream(65536)) {
            var codec = GetJpegCodec();
            if (codec != null) {
              target.Save(ms, codec, CachedJpegParams);
            } else {
              target.Save(ms, ImageFormat.Jpeg);
            }
            string b64 = Convert.ToBase64String(ms.ToArray());
            return new Dictionary<string, object> {
              { "changed", true },
              { "hash", hashHex },
              { "width", tw },
              { "height", th },
              { "dataUrl", "data:image/jpeg;base64," + b64 },
            };
          }
        } finally {
          if (scaledBmp != null) scaledBmp.Dispose();
        }
      }
    } catch {
      return new Dictionary<string, object> { { "changed", false } };
    }
  }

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
      hProc = OpenProcess(0x1000, false, pid);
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
    // NEVER open process handles on anti-cheat / game processes (Riot Vanguard / Tencent ACE / BattlEye / EAC)!
    if (AntiCheatProtectedProcs.Contains(fallbackName)) {
      return new CachedAppMeta { displayName = fallbackName, iconDataUrl = "", exePath = "" };
    }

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
      if (!string.IsNullOrEmpty(desc) && desc.Length <= 36) display = CleanFriendlyName(desc, fallbackName);
      else if (!string.IsNullOrEmpty(prod) && prod.Length <= 36) display = CleanFriendlyName(prod, fallbackName);
      else if (!string.IsNullOrEmpty(desc)) display = CleanFriendlyName(desc, fallbackName);
    } catch { }

    string iconUrl = RenderIconToPngDataUrl(exePath, 28);
    var meta = new CachedAppMeta { displayName = display, iconDataUrl = iconUrl, exePath = exePath };
    lock (MetaLock) {
      if (AppMetaCache.Count >= 120) AppMetaCache.Clear();
      AppMetaCache[exePath] = meta;
    }
    return meta;
  }

  private static string ExtractIconForPath(string targetPath) {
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
        if (AppMetaCache.Count >= 120) AppMetaCache.Clear();
        AppMetaCache[targetPath] = new CachedAppMeta { displayName = "", iconDataUrl = iconUrl, exePath = targetPath };
      }
      return iconUrl;
    } catch {
      return "";
    }
  }

  private static void SetTaskbarVisible(bool visible) {
    int cmd = visible ? 5 : 0;
    IntPtr primary = FindWindow("Shell_TrayWnd", null);
    if (primary != IntPtr.Zero) ShowWindow(primary, cmd);
    IntPtr sec = FindWindowEx(IntPtr.Zero, IntPtr.Zero, "Shell_SecondaryTrayWnd", null);
    while (sec != IntPtr.Zero) {
      ShowWindow(sec, cmd);
      sec = FindWindowEx(IntPtr.Zero, sec, "Shell_SecondaryTrayWnd", null);
    }
  }

  private static bool WindowAction(long rawHwnd, string action) {
    IntPtr h = new IntPtr(rawHwnd);
    if (h == IntPtr.Zero || !IsWindow(h)) return false;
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
    if (action == "minimize") return ShowWindow(h, 6);
    if (action == "maximize") return ShowWindow(h, IsZoomed(h) ? 9 : 3);
    if (action == "close") return PostMessage(h, 0x0010, IntPtr.Zero, IntPtr.Zero);
    if (action == "toggle_topmost") {
      int exStyle = GetWindowLong(h, -20);
      bool isTop = (exStyle & 0x00000008) != 0;
      IntPtr insertAfter = isTop ? HWND_NOTOPMOST : HWND_TOPMOST;
      return SetWindowPos(h, insertAfter, 0, 0, 0, 0, SWP_NOSIZE | SWP_NOMOVE | SWP_NOACTIVATE);
    }
    return false;
  }

  private static readonly HashSet<string> ProtectedProcs = new HashSet<string>(StringComparer.OrdinalIgnoreCase) {
    "Idle", "System", "Registry", "smss", "csrss", "wininit", "services", "lsass",
    "svchost", "dwm", "winlogon", "fontdrvhost", "Memory Compression", "explorer", "ShellExperienceHost"
  };

  private static bool KillProcessById(int pid) {
    try {
      if (pid <= 4) return false;
      using (var p = Process.GetProcessById(pid)) {
        p.Kill();
      }
      return true;
    } catch { return false; }
  }

  private static bool KillProcessGroup(string procName, int excludePid) {
    try {
      if (string.IsNullOrWhiteSpace(procName) || ProtectedProcs.Contains(procName)) return false;
      int currentSession;
      using (var self = Process.GetCurrentProcess()) { currentSession = self.SessionId; }
      bool any = false;
      foreach (var p in Process.GetProcessesByName(procName)) {
        try {
          if (p.Id > 4 && p.Id != excludePid && p.SessionId == currentSession) {
            p.Kill();
            any = true;
          }
        } catch { }
        finally { p.Dispose(); }
      }
      return any;
    } catch { return false; }
  }

  private static void TapKey(byte vk) {
    keybd_event(vk, 0, 0, UIntPtr.Zero);
    keybd_event(vk, 0, 2, UIntPtr.Zero);
  }

  private static List<Dictionary<string, object>> ListVisibleWindows(int excludePid) {
    var list = new List<Dictionary<string, object>>();
    IntPtr fg = GetForegroundWindow();
    int selfPid = Process.GetCurrentProcess().Id;

    EnumWindows((hWnd, lParam) => {
      if (!IsWindowVisible(hWnd)) return true;
      int len = GetWindowTextLength(hWnd);
      if (len <= 0) return true;
      int exStyle = GetWindowLong(hWnd, -20);
      if ((exStyle & 0x00000080) != 0) return true;
      int cloaked = 0;
      if (DwmGetWindowAttribute(hWnd, DWMWA_CLOAKED, out cloaked, sizeof(int)) == 0 && cloaked != 0) return true;

      var sb = new StringBuilder(len + 1);
      GetWindowText(hWnd, sb, sb.Capacity);
      string title = sb.ToString().Trim();
      if (string.IsNullOrEmpty(title) || title == "Program Manager" || title == "Windows Input Experience") return true;

      uint pid = 0;
      GetWindowThreadProcessId(hWnd, out pid);
      if ((int)pid == excludePid || (int)pid == selfPid) return true;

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
      list.Add(new Dictionary<string, object> {
        { "id", hWnd.ToInt64() },
        { "pid", (int)pid },
        { "title", title },
        { "processName", procName },
        { "displayName", meta.displayName },
        { "exePath", meta.exePath },
        { "iconDataUrl", meta.iconDataUrl },
        { "isActive", hWnd == fg },
        { "isMinimized", IsIconic(hWnd) },
        { "isMaximized", IsZoomed(hWnd) },
        { "isTopMost", (exStyle & 0x00000008) != 0 },
        { "memoryMb", memMb },
      });
      return list.Count < 32;
    }, IntPtr.Zero);
    return list;
  }

  private static List<Dictionary<string, object>> ListTopUserProcesses(int excludePid) {
    var groups = new Dictionary<string, Dictionary<string, object>>(StringComparer.OrdinalIgnoreCase);
    try {
      int currentSession;
      int selfPid;
      using (var self = Process.GetCurrentProcess()) {
        currentSession = self.SessionId;
        selfPid = self.Id;
      }
      foreach (var p in Process.GetProcesses()) {
        try {
          if (p.Id == excludePid || p.Id == selfPid || p.SessionId != currentSession) continue;
          if (ProtectedProcs.Contains(p.ProcessName)) continue;
          int memMb = (int)Math.Round(p.WorkingSet64 / (1024.0 * 1024.0));
          string wt = "";
          try { wt = p.MainWindowTitle ?? ""; } catch { }
          bool hasWin = !string.IsNullOrWhiteSpace(wt);

          Dictionary<string, object> existing;
          if (!groups.TryGetValue(p.ProcessName, out existing)) {
            groups[p.ProcessName] = new Dictionary<string, object> {
              { "pid", p.Id },
              { "name", p.ProcessName },
              { "displayName", p.ProcessName },
              { "exePath", "" },
              { "iconDataUrl", "" },
              { "windowTitle", wt },
              { "memoryMb", memMb },
              { "instanceCount", 1 },
              { "hasWindow", hasWin },
            };
          } else {
            existing["memoryMb"] = (int)existing["memoryMb"] + memMb;
            existing["instanceCount"] = (int)existing["instanceCount"] + 1;
            if (!(bool)existing["hasWindow"] && hasWin) {
              existing["pid"] = p.Id;
              existing["windowTitle"] = wt;
              existing["hasWindow"] = true;
            }
          }
        } catch { }
        finally { p.Dispose(); }
      }
    } catch { }

    var result = new List<Dictionary<string, object>>(groups.Values);
    result.Sort((a, b) => ((int)b["memoryMb"]).CompareTo((int)a["memoryMb"]));
    if (result.Count > 24) result.RemoveRange(24, result.Count - 24);

    foreach (var item in result) {
      var meta = GetAppMeta((int)item["pid"], (string)item["name"]);
      item["displayName"] = meta.displayName;
      item["exePath"] = meta.exePath;
      item["iconDataUrl"] = meta.iconDataUrl;
    }
    return result;
  }

  private static List<Dictionary<string, object>> ListStartAppsNative() {
    var list = new List<Dictionary<string, object>>();
    object shellObj = null;
    object folderObj = null;
    object itemsObj = null;
    try {
      Type shellType = Type.GetTypeFromProgID("Shell.Application");
      if (shellType == null) return list;
      shellObj = Activator.CreateInstance(shellType);
      folderObj = shellType.InvokeMember("NameSpace", System.Reflection.BindingFlags.InvokeMethod, null, shellObj, new object[] { "shell:AppsFolder" });
      if (folderObj == null) return list;
      itemsObj = folderObj.GetType().InvokeMember("Items", System.Reflection.BindingFlags.InvokeMethod, null, folderObj, null);
      if (itemsObj == null) return list;
      int count = Convert.ToInt32(itemsObj.GetType().InvokeMember("Count", System.Reflection.BindingFlags.GetProperty, null, itemsObj, null));
      for (int i = 0; i < count; i++) {
        object item = null;
        try {
          item = itemsObj.GetType().InvokeMember("Item", System.Reflection.BindingFlags.InvokeMethod, null, itemsObj, new object[] { i });
          if (item == null) continue;
          string name = Convert.ToString(item.GetType().InvokeMember("Name", System.Reflection.BindingFlags.GetProperty, null, item, null) ?? "").Trim();
          string appId = Convert.ToString(item.GetType().InvokeMember("Path", System.Reflection.BindingFlags.GetProperty, null, item, null) ?? "").Trim();
          if (!string.IsNullOrEmpty(name) && !string.IsNullOrEmpty(appId)) {
            list.Add(new Dictionary<string, object> { { "name", name }, { "appId", appId } });
          }
        } catch { }
        finally {
          if (item != null) { try { Marshal.ReleaseComObject(item); } catch { } }
        }
      }
    } catch { }
    finally {
      if (itemsObj != null) { try { Marshal.ReleaseComObject(itemsObj); } catch { } }
      if (folderObj != null) { try { Marshal.ReleaseComObject(folderObj); } catch { } }
      if (shellObj != null) { try { Marshal.ReleaseComObject(shellObj); } catch { } }
    }
    return list;
  }

  private static List<Dictionary<string, object>> QuerySystemIndex(string rawQuery, int limit) {
    var rows = new List<Dictionary<string, object>>();
    string q = (rawQuery ?? "").Replace("'", "''").Replace("%", "").Replace("[", "").Trim();
    if (q.Length < 2) return rows;
    int cap = Math.Max(1, Math.Min(24, limit));
    try {
      using (var conn = new OleDbConnection("Provider=Search.CollatorDSO;Extended Properties='Application=Windows';")) {
        conn.Open();
        using (var cmd = conn.CreateCommand()) {
          cmd.CommandTimeout = 2;
          cmd.CommandText = "SELECT TOP " + cap + " System.ItemName, System.ItemPathDisplay, System.ItemType, System.Size FROM SystemIndex WHERE System.ItemName LIKE '%" + q + "%' AND System.ItemName <> 'desktop.ini'";
          using (var r = cmd.ExecuteReader()) {
            while (r != null && r.Read()) {
              string name = r.IsDBNull(0) ? "" : Convert.ToString(r.GetValue(0));
              string path = r.IsDBNull(1) ? "" : Convert.ToString(r.GetValue(1));
              string itemType = r.IsDBNull(2) ? "" : Convert.ToString(r.GetValue(2));
              long size = r.IsDBNull(3) ? 0L : Convert.ToInt64(r.GetValue(3));
              if (!string.IsNullOrEmpty(name) && !string.IsNullOrEmpty(path)) {
                rows.Add(new Dictionary<string, object> {
                  { "name", name },
                  { "path", path },
                  { "itemType", itemType },
                  { "size", size },
                });
              }
            }
          }
        }
      }
    } catch { }
    return rows;
  }

  // CoreAudio COM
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
    } catch { return fallback; }
    finally {
      if (ep != null) { try { Marshal.ReleaseComObject(ep); } catch { } }
      if (device != null) { try { Marshal.ReleaseComObject(device); } catch { } }
      if (enumerator != null) { try { Marshal.ReleaseComObject(enumerator); } catch { } }
    }
  }

  private static int GetVolumePercent() {
    return WithEndpointVolume(ep => {
      float scalar = 0f;
      ep.GetMasterVolumeLevelScalar(out scalar);
      return (int)Math.Round(scalar * 100f);
    }, 50);
  }

  private static bool GetMuted() {
    return WithEndpointVolume(ep => {
      bool muted = false;
      ep.GetMute(out muted);
      return muted;
    }, false);
  }

  private static void SetVolumePercent(int pct) {
    float clamped = Math.Max(0f, Math.Min(1f, pct / 100f));
    WithEndpointVolume(ep => {
      ep.SetMasterVolumeLevelScalar(clamped, Guid.Empty);
      if (pct > 0) ep.SetMute(false, Guid.Empty);
      return true;
    }, false);
  }

  private static bool ToggleMute() {
    return WithEndpointVolume(ep => {
      bool muted = false;
      ep.GetMute(out muted);
      ep.SetMute(!muted, Guid.Empty);
      return !muted;
    }, false);
  }

  private static void ShowDesktopNative() {
    object sh = null;
    try {
      Type t = Type.GetTypeFromProgID("Shell.Application");
      sh = Activator.CreateInstance(t);
      t.InvokeMember("ToggleDesktop", System.Reflection.BindingFlags.InvokeMethod, null, sh, null);
    } catch { }
    finally {
      if (sh != null) { try { Marshal.ReleaseComObject(sh); } catch { } }
    }
  }

  private static int GetInt(Dictionary<string, object> d, string key, int defVal = 0) {
    object v;
    if (d != null && d.TryGetValue(key, out v) && v != null) {
      try { return Convert.ToInt32(v); } catch { }
    }
    return defVal;
  }

  private static long GetLong(Dictionary<string, object> d, string key, long defVal = 0) {
    object v;
    if (d != null && d.TryGetValue(key, out v) && v != null) {
      try { return Convert.ToInt64(v); } catch { }
    }
    return defVal;
  }

  private static string GetStr(Dictionary<string, object> d, string key, string defVal = "") {
    object v;
    if (d != null && d.TryGetValue(key, out v) && v != null) {
      return Convert.ToString(v) ?? defVal;
    }
    return defVal;
  }

  private static bool GetBool(Dictionary<string, object> d, string key, bool defVal = false) {
    object v;
    if (d != null && d.TryGetValue(key, out v) && v != null) {
      try { return Convert.ToBoolean(v); } catch { }
    }
    return defVal;
  }

  [STAThread]
  public static void Main(string[] args) {
    try {
      SetProcessDpiAwarenessContext(new IntPtr(-4));
    } catch {
      try { SetProcessDPIAware(); } catch { }
    }

    if (args != null && args.Length > 0 && args[0] == "--restore-taskbar") {
      SetTaskbarVisible(true);
      return;
    }

    TrimWorkingSet();

    var jss = new JavaScriptSerializer { MaxJsonLength = 16 * 1024 * 1024 };
    var reader = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false));
    var writer = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false)) { AutoFlush = true };
    var stdoutLock = new object();
    Action<string> writeLine = (s) => {
      lock (stdoutLock) {
        writer.WriteLine(s);
      }
    };

    writeLine("{\"ready\":true}");

    int cmdCount = 0;
    string line;
    while ((line = reader.ReadLine()) != null) {
      if (string.IsNullOrWhiteSpace(line)) continue;
      int id = 0;
      try {
        var req = jss.Deserialize<Dictionary<string, object>>(line);
        id = GetInt(req, "id", 0);
        string cmd = GetStr(req, "cmd", "");
        object data = null;

        switch (cmd) {
          case "windows":
            data = ListVisibleWindows(GetInt(req, "excludePid", 0));
            break;
          case "processes":
            data = ListTopUserProcesses(GetInt(req, "excludePid", 0));
            break;
          case "window_action":
            data = WindowAction(GetLong(req, "hwnd", 0), GetStr(req, "action", ""));
            break;
          case "focus":
            data = WindowAction(GetLong(req, "hwnd", 0), "focus");
            break;
          case "animate_focus":
            data = AnimateWindowTopDown(
              GetLong(req, "hwnd", 0),
              true,
              GetInt(req, "ox", 0),
              GetInt(req, "oy", 0),
              GetInt(req, "ow", 0),
              GetInt(req, "oh", 0)
            );
            break;
          case "animate_minimize":
            data = AnimateWindowTopDown(
              GetLong(req, "hwnd", 0),
              false,
              GetInt(req, "ox", 0),
              GetInt(req, "oy", 0),
              GetInt(req, "ow", 0),
              GetInt(req, "oh", 0)
            );
            break;
          case "animate_launch_watch":
            data = WatchAndUnfoldNewWindow(
              GetInt(req, "excludePid", 0),
              GetInt(req, "ox", 0),
              GetInt(req, "oy", 0),
              GetInt(req, "ow", 0),
              GetInt(req, "oh", 0)
            );
            break;
          case "game_guard_state":
            data = GetGameGuardState(GetInt(req, "excludePid", 0));
            break;
          case "run_hidden_cli": {
            string bin = GetStr(req, "bin", "");
            int timeoutMs = GetInt(req, "timeoutMs", 15000);
            var argList = new List<string>();
            object rawArgs;
            if (req.TryGetValue("args", out rawArgs) && rawArgs is object[]) {
              foreach (var a in (object[])rawArgs) argList.Add(Convert.ToString(a) ?? "");
            } else if (rawArgs is System.Collections.ArrayList) {
              foreach (var a in (System.Collections.ArrayList)rawArgs) argList.Add(Convert.ToString(a) ?? "");
            }
            data = RunHiddenCli(bin, argList.ToArray(), timeoutMs);
            break;
          }
          case "kill_process":
            data = KillProcessById(GetInt(req, "pid", 0));
            break;
          case "kill_process_group":
            data = KillProcessGroup(GetStr(req, "name", ""), GetInt(req, "excludePid", 0));
            break;
          case "battery_audio": {
            var ps = SystemInformation.PowerStatus;
            bool hasBat = (ps.BatteryChargeStatus & BatteryChargeStatus.NoSystemBattery) == 0;
            object batPct = hasBat ? (object)(int)Math.Round(ps.BatteryLifePercent * 100f) : null;
            bool charging = ps.PowerLineStatus == PowerLineStatus.Online;
            data = new Dictionary<string, object> {
              { "batteryPercent", batPct },
              { "isCharging", charging },
              { "volumePercent", GetVolumePercent() },
              { "isMuted", GetMuted() },
            };
            break;
          }
          case "set_volume":
            SetVolumePercent(GetInt(req, "percent", 50));
            data = true;
            break;
          case "toggle_mute":
            data = ToggleMute();
            break;
          case "taskbar":
            SetTaskbarVisible(GetBool(req, "visible", true));
            data = true;
            break;
          case "show_desktop":
            ShowDesktopNative();
            data = true;
            break;
          case "power": {
            string act = GetStr(req, "action", "");
            if (act == "lock") LockWorkStation();
            else if (act == "sleep") Application.SetSuspendState(PowerState.Suspend, false, false);
            data = true;
            break;
          }
          case "media":
            data = null;
            break;
          case "media_control": {
            string act = GetStr(req, "action", "");
            byte vk = act == "next" ? (byte)0xB0 : act == "previous" ? (byte)0xB1 : (byte)0xB3;
            TapKey(vk);
            data = true;
            break;
          }
          case "start_apps":
            data = ListStartAppsNative();
            TrimWorkingSet();
            break;
          case "extract_icons": {
            var map = new Dictionary<string, string>();
            object rawPaths;
            if (req.TryGetValue("paths", out rawPaths) && rawPaths != null) {
              var enumerable = rawPaths as System.Collections.IEnumerable;
              if (enumerable != null) {
                foreach (var p in enumerable) {
                  string s = Convert.ToString(p) ?? "";
                  if (!string.IsNullOrEmpty(s)) {
                    string ico = ExtractIconForPath(s);
                    if (!string.IsNullOrEmpty(ico)) map[s] = ico;
                  }
                }
              }
            }
            data = map;
            break;
          }
          case "system_search":
            data = QuerySystemIndex(GetStr(req, "query", ""), GetInt(req, "limit", 18));
            break;
          case "start_mag_feed":
            data = StartOrUpdateMagFeed(
              GetLong(req, "excludeHwnd", 0),
              GetInt(req, "x", 0),
              GetInt(req, "y", 0),
              GetInt(req, "w", 0),
              GetInt(req, "h", 0)
            );
            break;
          case "stop_mag_feed":
            data = StopMagFeed();
            break;
          case "check_backdrop_dirty":
            data = CheckBackdropDirty(
              GetInt(req, "x", 0),
              GetInt(req, "y", 0),
              GetInt(req, "w", 0),
              GetInt(req, "h", 0)
            );
            break;
          case "capture_region":
            data = CaptureScreenRegion(
              GetInt(req, "x", 0),
              GetInt(req, "y", 0),
              GetInt(req, "w", 0),
              GetInt(req, "h", 0),
              GetInt(req, "outW", 0),
              GetInt(req, "outH", 0),
              GetStr(req, "prevHash", "")
            );
            break;
          default:
            data = null;
            break;
        }

        writeLine(jss.Serialize(new Dictionary<string, object> {
          { "id", id },
          { "ok", true },
          { "data", data },
        }));

        cmdCount++;
        if (cmdCount % 80 == 0) TrimWorkingSet();
      } catch (Exception ex) {
        writeLine(jss.Serialize(new Dictionary<string, object> {
          { "id", id },
          { "ok", false },
          { "error", ex.Message },
        }));
      }
    }
  }
}
