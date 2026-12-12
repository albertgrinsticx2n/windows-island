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
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;

public static class LiquidWinHostApp {
  // =========================================================================
  // Native Win32 / DWM / Shell P/Invoke Declarations
  // =========================================================================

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

  [StructLayout(LayoutKind.Sequential)]
  public struct MONITORINFO {
    public int cbSize;
    public RECT rcMonitor;
    public RECT rcWork;
    public uint dwFlags;
  }

  [StructLayout(LayoutKind.Sequential)]
  public struct DWM_THUMBNAIL_PROPERTIES {
    public int dwFlags;
    public RECT rcDestination;
    public RECT rcSource;
    public byte opacity;
    [MarshalAs(UnmanagedType.Bool)]
    public bool fVisible;
    [MarshalAs(UnmanagedType.Bool)]
    public bool fSourceClientAreaOnly;
  }

  private const int DWM_TNP_RECTDESTINATION = 0x00000001;
  private const int DWM_TNP_OPACITY = 0x00000004;
  private const int DWM_TNP_VISIBLE = 0x00000008;
  private const int DWM_TNP_SOURCECLIENTAREAONLY = 0x00000010;

  private const int DWMWA_TRANSITIONS_FORCEDISABLED = 3;
  private const int DWMWA_EXTENDED_FRAME_BOUNDS = 9;
  private const int DWMWA_CLOAKED = 14;
  private const int DWMWA_WINDOW_CORNER_PREFERENCE = 33;
  private const int DWMWCP_ROUND = 2;

  private const uint SWP_NOSIZE = 0x0001;
  private const uint SWP_NOMOVE = 0x0002;
  private const uint SWP_NOZORDER = 0x0004;
  private const uint SWP_NOACTIVATE = 0x0010;
  private const uint SWP_SHOWWINDOW = 0x0040;
  private const uint SWP_HIDEWINDOW = 0x0080;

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
  private static extern bool GetWindowPlacement(IntPtr hWnd, ref WINDOWPLACEMENT lpwndpl);

  [DllImport("user32.dll")]
  private static extern IntPtr MonitorFromWindow(IntPtr hwnd, uint dwFlags);

  [DllImport("user32.dll")]
  private static extern bool GetMonitorInfo(IntPtr hMonitor, ref MONITORINFO lpmi);

  [DllImport("user32.dll")]
  private static extern bool SetWindowDisplayAffinity(IntPtr hWnd, uint dwAffinity);

  [DllImport("user32.dll")]
  private static extern bool LockWorkStation();

  [DllImport("user32.dll")]
  private static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);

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

  // =========================================================================
  // Dedicated Native DWM Live-Thumbnail Animation Overlay Form (120-180Hz VSync)
  // =========================================================================

  private class DwmAnimForm : Form {
    public DwmAnimForm() {
      FormBorderStyle = FormBorderStyle.None;
      ShowInTaskbar = false;
      StartPosition = FormStartPosition.Manual;
      TopMost = true;
      BackColor = Color.FromArgb(18, 18, 22);
      Bounds = new Rectangle(-32000, -32000, 1, 1);
      SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.UserPaint, true);
    }

    protected override bool ShowWithoutActivation {
      get { return true; }
    }

    protected override CreateParams CreateParams {
      get {
        CreateParams cp = base.CreateParams;
        // WS_EX_TOOLWINDOW | WS_EX_TOPMOST | WS_EX_NOACTIVATE | WS_EX_TRANSPARENT
        cp.ExStyle |= 0x00000080 | 0x00000008 | 0x08000000 | 0x00000020;
        return cp;
      }
    }

    protected override void OnHandleCreated(EventArgs e) {
      base.OnHandleCreated(e);
      try {
        int corner = DWMWCP_ROUND;
        DwmSetWindowAttribute(Handle, DWMWA_WINDOW_CORNER_PREFERENCE, ref corner, sizeof(int));
        // Exclude animation overlay from WGC screen capture
        SetWindowDisplayAffinity(Handle, 0x00000011);
      } catch { }
    }
  }

  private static DwmAnimForm _animForm;
  private static readonly ManualResetEventSlim _uiReady = new ManualResetEventSlim(false);
  private static readonly object _animLock = new object();
  private static int _animGeneration = 0;

  private static void StartAnimUiThread() {
    var t = new Thread(() => {
      Application.EnableVisualStyles();
      _animForm = new DwmAnimForm();
      // Force handle creation without showing visibly
      var _h = _animForm.Handle;
      SetWindowPos(_h, HWND_TOPMOST, -32000, -32000, 1, 1, SWP_NOACTIVATE | SWP_HIDEWINDOW);
      _uiReady.Set();
      Application.Run();
    });
    t.SetApartmentState(ApartmentState.STA);
    t.IsBackground = true;
    t.Start();
    _uiReady.Wait(3000);
  }

  private static void SetTransitionsDisabled(IntPtr hwnd, bool disable) {
    try {
      int val = disable ? 1 : 0;
      DwmSetWindowAttribute(hwnd, DWMWA_TRANSITIONS_FORCEDISABLED, ref val, sizeof(int));
    } catch { }
  }

  private static RECT GetTargetVisibleRect(IntPtr hwnd) {
    RECT r;
    if (IsIconic(hwnd)) {
      WINDOWPLACEMENT wp = new WINDOWPLACEMENT();
      wp.length = Marshal.SizeOf(typeof(WINDOWPLACEMENT));
      if (GetWindowPlacement(hwnd, ref wp)) {
        // WPF_RESTORETOMAXIMIZED = 2, SW_MAXIMIZE = 3
        if ((wp.flags & 2) != 0 || wp.showCmd == 3) {
          IntPtr mon = MonitorFromWindow(hwnd, 2); // MONITOR_DEFAULTTONEAREST
          MONITORINFO mi = new MONITORINFO();
          mi.cbSize = Marshal.SizeOf(typeof(MONITORINFO));
          if (GetMonitorInfo(mon, ref mi)) {
            return mi.rcWork;
          }
        }
        if (wp.rcNormalPosition.Width > 80 && wp.rcNormalPosition.Height > 60) {
          return wp.rcNormalPosition;
        }
      }
    }
    if (DwmGetWindowAttribute(hwnd, DWMWA_EXTENDED_FRAME_BOUNDS, out r, Marshal.SizeOf(typeof(RECT))) == 0) {
      if (r.Width > 80 && r.Height > 60) return r;
    }
    if (GetWindowRect(hwnd, out r) && r.Width > 80 && r.Height > 60) {
      return r;
    }
    Rectangle wa = Screen.PrimaryScreen.WorkingArea;
    return new RECT { Left = wa.Left + 120, Top = wa.Top + 80, Right = wa.Right - 120, Bottom = wa.Bottom - 80 };
  }

  // Smooth Apple-style spring curve normalized [0..1] (crisp fast launch out of top icon, gentle cushion landing)
  private static double AppleSpringEase(double t) {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    // Critically-damped / slightly lush Apple spring response
    double raw = 1.0 - Math.Exp(-7.2 * t) * Math.Cos(3.2 * t);
    double end = 1.0 - Math.Exp(-7.2) * Math.Cos(3.2);
    return Math.Max(0.0, Math.Min(1.015, raw / end));
  }

  private static double EaseOutCubic(double t) {
    double inv = 1.0 - Math.Max(0.0, Math.Min(1.0, t));
    return 1.0 - inv * inv * inv;
  }

  private static double EaseInOutQuint(double t) {
    t = Math.Max(0.0, Math.Min(1.0, t));
    return t < 0.5 ? 16 * t * t * t * t * t : 1 - Math.Pow(-2 * t + 2, 5) / 2;
  }

  private static void HideAnimOverlay(IntPtr animHwnd, ref IntPtr hThumb) {
    if (hThumb != IntPtr.Zero) {
      try { DwmUnregisterThumbnail(hThumb); } catch { }
      hThumb = IntPtr.Zero;
    }
    try {
      SetWindowPos(animHwnd, HWND_TOPMOST, -32000, -32000, 1, 1, SWP_NOACTIVATE | SWP_HIDEWINDOW);
    } catch { }
  }

  /// <summary>
  /// Animates a real Windows application window smoothly expanding OUT FROM the exact
  /// top-island icon rectangle (originX, originY, originW, originH) into its full live UI!
  /// </summary>
  private static bool AnimateFocusFromOrigin(IntPtr targetHwnd, RECT originRect, int durationMs = 285) {
    if (targetHwnd == IntPtr.Zero || !IsWindow(targetHwnd)) return false;

    if (_animForm == null || _animForm.IsDisposed) {
      if (IsIconic(targetHwnd)) ShowWindow(targetHwnd, 9);
      BringWindowToTop(targetHwnd);
      SetForegroundWindow(targetHwnd);
      return true;
    }

    int gen = Interlocked.Increment(ref _animGeneration);
    IntPtr animHwnd = _animForm.Handle;

    ThreadPool.QueueUserWorkItem(_ => {
      lock (_animLock) {
        if (gen != _animGeneration || !IsWindow(targetHwnd)) return;
        IntPtr hThumb = IntPtr.Zero;
        bool transitionsSuppressed = false;
        try {
          RECT targetRect = GetTargetVisibleRect(targetHwnd);
          bool wasIconic = IsIconic(targetHwnd);

          int hr = DwmRegisterThumbnail(animHwnd, targetHwnd, out hThumb);
          if (hr != 0 || hThumb == IntPtr.Zero) {
            if (wasIconic) ShowWindow(targetHwnd, 9);
            BringWindowToTop(targetHwnd);
            SetForegroundWindow(targetHwnd);
            return;
          }

          int ox = originRect.Left;
          int oy = originRect.Top;
          int ow = Math.Max(28, originRect.Width);
          int oh = Math.Max(28, originRect.Height);

          int tx = targetRect.Left;
          int ty = targetRect.Top;
          int tw = Math.Max(120, targetRect.Width);
          int th = Math.Max(80, targetRect.Height);

          // Place topmost DWM thumbnail host right on the top-island icon first
          SetWindowPos(animHwnd, HWND_TOPMOST, ox, oy, ow, oh, SWP_NOACTIVATE | SWP_SHOWWINDOW);
          var props = new DWM_THUMBNAIL_PROPERTIES {
            dwFlags = DWM_TNP_RECTDESTINATION | DWM_TNP_OPACITY | DWM_TNP_VISIBLE | DWM_TNP_SOURCECLIENTAREAONLY,
            rcDestination = new RECT { Left = 0, Top = 0, Right = ow, Bottom = oh },
            opacity = 110,
            fVisible = true,
            fSourceClientAreaOnly = false,
          };
          DwmUpdateThumbnailProperties(hThumb, ref props);
          DwmFlush();

          bool handoffDone = false;
          Stopwatch sw = Stopwatch.StartNew();
          while (true) {
            if (gen != _animGeneration) break;
            double t = Math.Min(1.0, sw.Elapsed.TotalMilliseconds / durationMs);
            double easePos = AppleSpringEase(t);
            double easeAlpha = EaseOutCubic(Math.Min(1.0, t * 1.45));

            int curW = Math.Max(28, (int)Math.Round(ow + (tw - ow) * easePos));
            int curH = Math.Max(28, (int)Math.Round(oh + (th - oh) * easePos));
            // Center-anchored interpolation works seamlessly BOTH upward from bottom macOS Dock AND downward from top!
            double originCx = ox + ow * 0.5;
            double originCy = oy + oh * 0.5;
            double targetCx = tx + tw * 0.5;
            double targetCy = ty + th * 0.5;
            int curX = (int)Math.Round(originCx + (targetCx - originCx) * easePos - curW * 0.5);
            int curY = (int)Math.Round(originCy + (targetCy - originCy) * easePos - curH * 0.5);
            byte alpha = (byte)Math.Max(90, Math.Min(255, (int)Math.Round(95 + 160 * easeAlpha)));

            SetWindowPos(animHwnd, HWND_TOPMOST, curX, curY, curW, curH, SWP_NOACTIVATE);
            props.rcDestination = new RECT { Left = 0, Top = 0, Right = curW, Bottom = curH };
            props.opacity = alpha;
            DwmUpdateThumbnailProperties(hThumb, ref props);

            // At 88% completion, silently restore & focus the real window BEHIND our topmost thumbnail
            // with default Windows animation suppressed -> seamless zero-flicker handoff!
            if (!handoffDone && t >= 0.88) {
              handoffDone = true;
              SetTransitionsDisabled(targetHwnd, true);
              transitionsSuppressed = true;
              if (wasIconic) ShowWindow(targetHwnd, 9);
              BringWindowToTop(targetHwnd);
              SetForegroundWindow(targetHwnd);
              // Keep our animation frame strictly above targetHwnd for the last ~30ms
              SetWindowPos(animHwnd, HWND_TOPMOST, curX, curY, curW, curH, SWP_NOACTIVATE);
            }

            DwmFlush();
            if (t >= 1.0) break;
          }

          if (!handoffDone) {
            SetTransitionsDisabled(targetHwnd, true);
            transitionsSuppressed = true;
            if (wasIconic) ShowWindow(targetHwnd, 9);
            BringWindowToTop(targetHwnd);
            SetForegroundWindow(targetHwnd);
          }

          // One extra VSync so the real window's final frame is composited before revealing
          DwmFlush();
          HideAnimOverlay(animHwnd, ref hThumb);
        } catch {
          try {
            if (IsIconic(targetHwnd)) ShowWindow(targetHwnd, 9);
            BringWindowToTop(targetHwnd);
            SetForegroundWindow(targetHwnd);
          } catch { }
          HideAnimOverlay(animHwnd, ref hThumb);
        } finally {
          if (transitionsSuppressed) {
            SetTransitionsDisabled(targetHwnd, false);
          }
        }
      }
    });

    return true;
  }

  /// <summary>
  /// Smoothly retracts a live application window UPWARD back into the top-island icon,
  /// hiding Windows' clunky default minimize animation!
  /// </summary>
  private static bool AnimateMinimizeToOrigin(IntPtr targetHwnd, RECT originRect, int durationMs = 240) {
    if (targetHwnd == IntPtr.Zero || !IsWindow(targetHwnd)) return false;
    if (IsIconic(targetHwnd)) return true;

    if (_animForm == null || _animForm.IsDisposed) {
      return ShowWindow(targetHwnd, 6);
    }

    int gen = Interlocked.Increment(ref _animGeneration);
    IntPtr animHwnd = _animForm.Handle;

    ThreadPool.QueueUserWorkItem(_ => {
      lock (_animLock) {
        if (gen != _animGeneration || !IsWindow(targetHwnd)) return;
        IntPtr hThumb = IntPtr.Zero;
        bool transitionsSuppressed = false;
        try {
          RECT startRect = GetTargetVisibleRect(targetHwnd);
          int hr = DwmRegisterThumbnail(animHwnd, targetHwnd, out hThumb);
          if (hr != 0 || hThumb == IntPtr.Zero) {
            ShowWindow(targetHwnd, 6);
            return;
          }

          int sx = startRect.Left;
          int sy = startRect.Top;
          int sw0 = Math.Max(120, startRect.Width);
          int sh0 = Math.Max(80, startRect.Height);

          int ox = originRect.Left;
          int oy = originRect.Top;
          int ow = Math.Max(28, originRect.Width);
          int oh = Math.Max(28, originRect.Height);

          // Cover real window identically first
          SetWindowPos(animHwnd, HWND_TOPMOST, sx, sy, sw0, sh0, SWP_NOACTIVATE | SWP_SHOWWINDOW);
          var props = new DWM_THUMBNAIL_PROPERTIES {
            dwFlags = DWM_TNP_RECTDESTINATION | DWM_TNP_OPACITY | DWM_TNP_VISIBLE | DWM_TNP_SOURCECLIENTAREAONLY,
            rcDestination = new RECT { Left = 0, Top = 0, Right = sw0, Bottom = sh0 },
            opacity = 255,
            fVisible = true,
            fSourceClientAreaOnly = false,
          };
          DwmUpdateThumbnailProperties(hThumb, ref props);
          DwmFlush();

          // Minimize real window invisibly behind our live thumbnail
          SetTransitionsDisabled(targetHwnd, true);
          transitionsSuppressed = true;
          ShowWindow(targetHwnd, 6); // SW_MINIMIZE

          Stopwatch sw = Stopwatch.StartNew();
          while (true) {
            if (gen != _animGeneration) break;
            double t = Math.Min(1.0, sw.Elapsed.TotalMilliseconds / durationMs);
            double ease = EaseInOutQuint(t);

            int curW = Math.Max(24, (int)Math.Round(sw0 + (ow - sw0) * ease));
            int curH = Math.Max(24, (int)Math.Round(sh0 + (oh - sh0) * ease));
            double startCx = sx + sw0 * 0.5;
            double startCy = sy + sh0 * 0.5;
            double originCx = ox + ow * 0.5;
            double originCy = oy + oh * 0.5;
            int curX = (int)Math.Round(startCx + (originCx - startCx) * ease - curW * 0.5);
            int curY = (int)Math.Round(startCy + (originCy - startCy) * ease - curH * 0.5);
            byte alpha = (byte)Math.Max(40, Math.Min(255, (int)Math.Round(255 - 200 * ease)));

            SetWindowPos(animHwnd, HWND_TOPMOST, curX, curY, curW, curH, SWP_NOACTIVATE);
            props.rcDestination = new RECT { Left = 0, Top = 0, Right = curW, Bottom = curH };
            props.opacity = alpha;
            DwmUpdateThumbnailProperties(hThumb, ref props);
            DwmFlush();
            if (t >= 1.0) break;
          }

          HideAnimOverlay(animHwnd, ref hThumb);
        } catch {
          try { ShowWindow(targetHwnd, 6); } catch { }
          HideAnimOverlay(animHwnd, ref hThumb);
        } finally {
          if (transitionsSuppressed) {
            SetTransitionsDisabled(targetHwnd, false);
          }
        }
      }
    });

    return true;
  }

  private static HashSet<long> SnapshotVisibleWindowHandles(int excludePid) {
    var set = new HashSet<long>();
    EnumWindows((hWnd, lParam) => {
      if (!IsWindowVisible(hWnd)) return true;
      int len = GetWindowTextLength(hWnd);
      if (len <= 0) return true;
      uint pid = 0;
      GetWindowThreadProcessId(hWnd, out pid);
      if ((int)pid == excludePid) return true;
      set.Add(hWnd.ToInt64());
      return true;
    }, IntPtr.Zero);
    return set;
  }

  /// <summary>
  /// Launches an application from a top-island icon and watches for its newly created window,
  /// immediately playing the live DWM spring expansion from the exact top-island icon!
  /// </summary>
  private static bool AnimateLaunchFromOrigin(string targetPath, string appId, RECT originRect, int excludePid) {
    var before = SnapshotVisibleWindowHandles(excludePid);
    bool started = false;
    try {
      if (!string.IsNullOrWhiteSpace(appId)) {
        Process.Start(new ProcessStartInfo {
          FileName = "explorer.exe",
          Arguments = "shell:AppsFolder\\" + appId,
          UseShellExecute = false,
          CreateNoWindow = true,
        });
        started = true;
      } else if (!string.IsNullOrWhiteSpace(targetPath)) {
        if (targetPath.StartsWith("shell:", StringComparison.OrdinalIgnoreCase)) {
          Process.Start(new ProcessStartInfo {
            FileName = "explorer.exe",
            Arguments = targetPath,
            UseShellExecute = false,
            CreateNoWindow = true,
          });
          started = true;
        } else {
          Process.Start(new ProcessStartInfo {
            FileName = targetPath,
            UseShellExecute = true,
          });
          started = true;
        }
      }
    } catch {
      return false;
    }

    if (!started) return false;

    // Watch up to 2.2s in background for the new app window and animate it down from the top icon!
    ThreadPool.QueueUserWorkItem(_ => {
      try {
        Stopwatch watch = Stopwatch.StartNew();
        IntPtr foundHwnd = IntPtr.Zero;
        while (watch.ElapsedMilliseconds < 2200 && foundHwnd == IntPtr.Zero) {
          Thread.Sleep(25);
          EnumWindows((hWnd, lParam) => {
            if (!IsWindowVisible(hWnd)) return true;
            long id = hWnd.ToInt64();
            if (before.Contains(id)) return true;
            int exStyle = GetWindowLong(hWnd, -20);
            if ((exStyle & 0x00000080) != 0) return true; // WS_EX_TOOLWINDOW
            int cloaked = 0;
            if (DwmGetWindowAttribute(hWnd, DWMWA_CLOAKED, out cloaked, sizeof(int)) == 0 && cloaked != 0) return true;
            uint pid = 0;
            GetWindowThreadProcessId(hWnd, out pid);
            if ((int)pid == excludePid) return true;
            if (GetWindowTextLength(hWnd) <= 0) return true;
            RECT r;
            if (GetWindowRect(hWnd, out r) && r.Width >= 200 && r.Height >= 140) {
              foundHwnd = hWnd;
              return false;
            }
            return true;
          }, IntPtr.Zero);
        }

        if (foundHwnd != IntPtr.Zero) {
          AnimateFocusFromOrigin(foundHwnd, originRect, 295);
        }
      } catch { }
    });

    return true;
  }

  // =========================================================================
  // Fullscreen DirectX / Vulkan Game Protection Detector
  // =========================================================================

  private static bool IsFullscreenGameRunning(int excludePid) {
    try {
      int quns = 0;
      if (SHQueryUserNotificationState(out quns) == 0) {
        // 3 = QUNS_RUNNING_D3D_FULL_SCREEN (exclusive DirectX / Vulkan game)
        if (quns == 3) return true;
      }

      // Also detect borderless-fullscreen games occupying 100% of a monitor (not desktop/explorer)
      IntPtr fg = GetForegroundWindow();
      if (fg == IntPtr.Zero) return false;
      uint pid = 0;
      GetWindowThreadProcessId(fg, out pid);
      if ((int)pid == excludePid) return false;

      var clsSb = new StringBuilder(64);
      GetClassName(fg, clsSb, clsSb.Capacity);
      string cls = clsSb.ToString();
      if (cls == "Progman" || cls == "WorkerW" || cls == "Shell_TrayWnd" || cls == "Windows.UI.Core.CoreWindow") {
        return false;
      }

      // If QUNS_BUSY (2) AND foreground window covers entire monitor without border -> borderless game/fullscreen app
      if (quns == 2) {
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
              // Do not hide island over normal maximized browsers/editors — only true games / video players
              if (procName != "chrome" && procName != "msedge" && procName != "firefox" && procName != "code" && procName != "explorer") {
                return true;
              }
            }
          }
        }
      }
    } catch { }
    return false;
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
      if (AppMetaCache.Count >= 140) AppMetaCache.Clear();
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
        if (AppMetaCache.Count >= 140) AppMetaCache.Clear();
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
      return list.Count < 36;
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
    if (result.Count > 28) result.RemoveRange(28, result.Count - 28);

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

  private static RECT ParseOriginRect(Dictionary<string, object> req) {
    int x = GetInt(req, "originX", Screen.PrimaryScreen.Bounds.Width / 2 - 16);
    int y = GetInt(req, "originY", 14);
    int w = Math.Max(24, GetInt(req, "originW", 32));
    int h = Math.Max(24, GetInt(req, "originH", 32));
    return new RECT { Left = x, Top = y, Right = x + w, Bottom = y + h };
  }

  [STAThread]
  public static void Main(string[] args) {
    try {
      // DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 = -4
      SetProcessDpiAwarenessContext(new IntPtr(-4));
    } catch {
      try { SetProcessDPIAware(); } catch { }
    }

    // Fast synchronous exit path: restore Windows native taskbar with ZERO PowerShell!
    if (args != null && args.Length > 0 && args[0] == "--restore-taskbar") {
      SetTaskbarVisible(true);
      return;
    }

    StartAnimUiThread();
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
            data = AnimateFocusFromOrigin(new IntPtr(GetLong(req, "hwnd", 0)), ParseOriginRect(req), GetInt(req, "durationMs", 285));
            break;
          case "animate_minimize":
            data = AnimateMinimizeToOrigin(new IntPtr(GetLong(req, "hwnd", 0)), ParseOriginRect(req), GetInt(req, "durationMs", 240));
            break;
          case "animate_launch":
            data = AnimateLaunchFromOrigin(GetStr(req, "path", ""), GetStr(req, "appId", ""), ParseOriginRect(req), GetInt(req, "excludePid", 0));
            break;
          case "is_fullscreen_game":
            data = IsFullscreenGameRunning(GetInt(req, "excludePid", 0));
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
            // Window-title media detection is handled cleanly via cached windows in Node (zero WinRT overhead)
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
        if (cmdCount % 50 == 0) TrimWorkingSet();
      } catch (Exception ex) {
        writeLine(jss.Serialize(new Dictionary<string, object> {
          { "id", id },
          { "ok", false },
          { "error", ex.Message },
        }));
      }
    }

    try { Application.Exit(); } catch { }
  }
}
