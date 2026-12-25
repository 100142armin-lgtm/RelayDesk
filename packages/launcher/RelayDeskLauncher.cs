using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Win32;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace RelayDeskLauncher {
  static class Program {
    private const string APP_VERSION = "0.9.8";
    private const string WINDOW_TITLE = "RelayDesk — AI总控指挥台";
    private const string APP_URL = "http://127.0.0.1:5178";
    private const string MUTEX_NAME = "Local\\RelayDesk_SingleInstance_Mutex_v1";
    private const string WAKEUP_EVENT_NAME = "Local\\RelayDesk_Wakeup_Event_v1";
    private const string SHUTDOWN_EVENT_NAME = "Local\\RelayDesk_Shutdown_Event_v1";
    private const string WV2_BOOTSTRAPPER_URL = "https://go.microsoft.com/fwlink/p/?LinkId=2124703";
    private const string WV2_DOWNLOAD_PAGE = "https://developer.microsoft.com/microsoft-edge/webview2/";
    private const long MAX_LOG_BYTES = 5L * 1024L * 1024L;
    private const int SW_RESTORE = 9;

    private delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

    [DllImport("user32.dll")]
    private static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);

    [DllImport("user32.dll")]
    private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

    [DllImport("user32.dll")]
    private static extern bool IsWindowVisible(IntPtr hWnd);

    [DllImport("user32.dll")]
    private static extern bool IsIconic(IntPtr hWnd);

    [DllImport("user32.dll")]
    private static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

    [DllImport("user32.dll")]
    private static extern bool SetForegroundWindow(IntPtr hWnd);

    [DllImport("user32.dll")]
    private static extern bool SetProcessDpiAwarenessContext(IntPtr dpiFlag);

    [DllImport("user32.dll")]
    private static extern bool SetProcessDPIAware();

    private static readonly IntPtr DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 = new IntPtr(-4);

    private static void EnableHighDpiAwareness() {
      try {
        if (SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2)) return;
      } catch {}
      try {
        SetProcessDPIAware();
      } catch {}
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct WINTRUST_FILE_INFO {
      public uint cbStruct;
      public string pcwszFilePath;
      public IntPtr hFile;
      public IntPtr pgKnownSubject;
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct WINTRUST_DATA {
      public uint cbStruct;
      public IntPtr pPolicyCallbackData;
      public IntPtr pSIPClientData;
      public uint dwUIChoice;
      public uint fdwRevocationChecks;
      public uint dwUnionChoice;
      public IntPtr pFile;
      public uint dwStateAction;
      public IntPtr hWVTStateData;
      public string pwszURLReference;
      public uint dwProvFlags;
      public uint dwUIContext;
    }

    [DllImport("wintrust.dll", ExactSpelling = true, SetLastError = false, CharSet = CharSet.Unicode)]
    private static extern int WinVerifyTrust(IntPtr hWnd, [MarshalAs(UnmanagedType.LPStruct)] Guid pgActionID, ref WINTRUST_DATA pWVTData);

    static Mutex singleInstanceMutex;
    static EventWaitHandle wakeupEvent;
    static EventWaitHandle shutdownEvent;
    static volatile bool isExiting = false;
    static bool useNativeWebView = false;
    static Control uiMarshaler;
    static MainDeskForm mainForm;
    static Process nodeProc;
    static NotifyIcon trayIcon;
    static string baseDir;
    static string logPath;
    static string icoPath;
    static string appVersionDisplay = APP_VERSION;
    static readonly object logLock = new object();
    static long logApproxBytes = 0;

    static string EscapeJsonString(string s) {
      if (string.IsNullOrEmpty(s)) return "";
      return s.Replace("\\", "\\\\").Replace("\"", "\\\"").Replace("\r", "\\r").Replace("\n", "\\n").Replace("\t", "\\t");
    }

    // ==================== 零黑框原生助手模式（供 server.js 调用，替代 powershell / cmd） ====================
    // RelayDesk.exe 是纯 Windows 图形子系统程序，不会创建任何控制台窗口
    static int RunHelperMode(string mode, string argPath) {
      try {
        string output = "";
        if (mode == "--gpu-info") {
          output = QueryGpuInfoJson();
        } else {
          string input = argPath;
          if (string.IsNullOrEmpty(input)) {
            using (Stream stdin = Console.OpenStandardInput())
            using (MemoryStream ms = new MemoryStream()) {
              stdin.CopyTo(ms);
              input = Encoding.UTF8.GetString(ms.ToArray());
            }
          }
          if (mode == "--dpapi-protect") {
            byte[] enc = ProtectedData.Protect(Encoding.UTF8.GetBytes(input), null, DataProtectionScope.CurrentUser);
            output = Convert.ToBase64String(enc);
          } else if (mode == "--dpapi-unprotect") {
            byte[] dec = ProtectedData.Unprotect(Convert.FromBase64String(input.Trim()), null, DataProtectionScope.CurrentUser);
            output = Encoding.UTF8.GetString(dec);
          } else if (mode == "--verify-signature") {
            string subj;
            bool valid = VerifyAuthenticodeSignature((input ?? "").Trim(), out subj);
            output = "{\"ok\":" + (valid ? "true" : "false") + ",\"subject\":\"" + EscapeJsonString(subj) + "\"}";
          } else {
            return 2;
          }
        }
        byte[] outBytes = new UTF8Encoding(false).GetBytes(output);
        using (Stream stdout = Console.OpenStandardOutput()) {
          stdout.Write(outBytes, 0, outBytes.Length);
          stdout.Flush();
        }
        return 0;
      } catch {
        return 1;
      }
    }

    static string QueryGpuInfoJson() {
      StringBuilder sb = new StringBuilder("[");
      bool first = true;
      using (System.Management.ManagementObjectSearcher searcher =
        new System.Management.ManagementObjectSearcher("SELECT Name, AdapterRAM FROM Win32_VideoController")) {
        foreach (System.Management.ManagementBaseObject obj in searcher.Get()) {
          string name = Convert.ToString(obj["Name"]) ?? "";
          string ram = obj["AdapterRAM"] != null ? Convert.ToString(obj["AdapterRAM"]) : "0";
          if (!first) sb.Append(",");
          first = false;
          sb.Append("{\"Name\":\"").Append(name.Replace("\\", "\\\\").Replace("\"", "\\\"")).Append("\",\"AdapterRAM\":").Append(ram).Append("}");
        }
      }
      sb.Append("]");
      return sb.ToString();
    }

    [STAThread]
    static int Main(string[] cliArgs) {
      if (cliArgs != null && cliArgs.Length >= 1) {
        if (cliArgs[0] == "--dpapi-protect" || cliArgs[0] == "--dpapi-unprotect" || cliArgs[0] == "--gpu-info" || cliArgs[0] == "--verify-signature") {
          return RunHelperMode(cliArgs[0], cliArgs.Length >= 2 ? cliArgs[1] : null);
        }
        if (cliArgs[0] == "--apply-update") {
          return RunApplyUpdate(cliArgs);
        }
      }
      RunMain();
      return 0;
    }

    // ==================== 原生零黑框热更新执行器（替代 powershell.exe detached 模式） ====================
    static int RunApplyUpdate(string[] cliArgs) {
      string logDir = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        "RelayDesk"
      );
      string updLog = Path.Combine(logDir, "hot-update.log");
      Action<string> writeLog = (msg) => {
        try {
          Directory.CreateDirectory(logDir);
          File.AppendAllText(
            updLog,
            "[" + DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss.fff") + "] " + msg + Environment.NewLine,
            new UTF8Encoding(false)
          );
        } catch {}
      };

      string stageDir = null;
      string zipPath = "";
      bool silentMode = false;
      try {
        try {
          Directory.CreateDirectory(logDir);
          File.WriteAllText(updLog, "", new UTF8Encoding(false));
        } catch {}

        if (cliArgs.Length < 4) {
          writeLog("ERROR: insufficient arguments count=" + cliArgs.Length);
          return 2;
        }
        zipPath = Path.GetFullPath(cliArgs[1]);
        string appDir = Path.GetFullPath(cliArgs[2]).TrimEnd('\\', '/');
        string targetExe = Path.GetFullPath(cliArgs[3]);
        int nodePid = 0;
        if (cliArgs.Length >= 5) int.TryParse(cliArgs[4], out nodePid);

        string shutdownEvtName = SHUTDOWN_EVENT_NAME;
        bool killWebViewProfile = true;
        for (int i = 5; i < cliArgs.Length; i++) {
          if (cliArgs[i].StartsWith("--shutdown-event=", StringComparison.Ordinal)) {
            shutdownEvtName = cliArgs[i].Substring("--shutdown-event=".Length);
            killWebViewProfile = false;
          } else if (cliArgs[i] == "--silent") {
            silentMode = true;
          }
        }

        int myPid = Process.GetCurrentProcess().Id;
        writeLog("START pid=" + myPid + " zip=" + zipPath + " appDir=" + appDir + " targetExe=" + targetExe + " nodePid=" + nodePid);

        if (!File.Exists(zipPath)) {
          throw new FileNotFoundException("更新包文件不存在：" + zipPath);
        }

        // 1. 等待后端完成最后一次 HTTP 响应，然后发送优雅退出事件给旧版 RelayDesk.exe
        Thread.Sleep(500);
        try {
          using (EventWaitHandle evt = EventWaitHandle.OpenExisting(shutdownEvtName)) {
            evt.Set();
            writeLog("Signaled shutdown event: " + shutdownEvtName);
          }
        } catch (Exception evEx) {
          writeLog("Shutdown event not open (already closed or standalone): " + evEx.Message);
        }

        // 2. 等待旧进程优雅退出（最长 4.5 秒），超时则按目录精确强杀（绝不误杀其他软件或自身）
        string appDirPrefix = appDir + "\\";
        DateTime waitDeadline = DateTime.UtcNow.AddMilliseconds(4500);
        while (DateTime.UtcNow < waitDeadline) {
          if (!HasLockedAppProcesses(appDirPrefix, targetExe, nodePid, myPid)) {
            writeLog("All old app processes exited gracefully.");
            break;
          }
          Thread.Sleep(250);
        }

        if (HasLockedAppProcesses(appDirPrefix, targetExe, nodePid, myPid)) {
          writeLog("Force-stopping remaining app processes in " + appDir);
          ForceKillAppProcesses(appDirPrefix, targetExe, nodePid, myPid, killWebViewProfile, writeLog);
          Thread.Sleep(1200);
        } else {
          // 额外等待 Windows 内核释放 exe / dll 文件句柄
          Thread.Sleep(400);
        }

        // 3. 安全预检并解压到独立临时中转目录（防 Zip Slip 越界）
        stageDir = Path.Combine(Path.GetTempPath(), "RelayDesk-Stage-" + DateTime.UtcNow.Ticks);
        Directory.CreateDirectory(stageDir);
        string stageRootPrefix = Path.GetFullPath(stageDir).TrimEnd('\\', '/') + "\\";
        int extractedCount = 0;

        using (ZipArchive archive = ZipFile.OpenRead(zipPath)) {
          foreach (ZipArchiveEntry entry in archive.Entries) {
            if (string.IsNullOrEmpty(entry.Name)) continue;
            string rel = entry.FullName.Replace('/', '\\');
            if (rel.StartsWith("\\") ||
                Regex.IsMatch(rel, @"^[A-Za-z]:") ||
                Regex.IsMatch(rel, @"(^|\\)\.\.(\\|$)")) {
              throw new InvalidOperationException("安全拦截：更新包内存在非法路径 " + entry.FullName);
            }
            string destFile = Path.GetFullPath(Path.Combine(stageDir, rel));
            if (!destFile.StartsWith(stageRootPrefix, StringComparison.OrdinalIgnoreCase)) {
              throw new InvalidOperationException("安全拦截：更新包路径越界 " + entry.FullName);
            }
            string destParent = Path.GetDirectoryName(destFile);
            if (!string.IsNullOrEmpty(destParent)) Directory.CreateDirectory(destParent);
            entry.ExtractToFile(destFile, true);
            extractedCount++;
          }
        }
        writeLog("Extracted " + extractedCount + " files to staging dir.");

        // 4. 智能映射覆盖目录（兼容用户自定义重命名文件夹，且 100% 保留所有本地数据与 Key）
        string stagedAppSub = Path.Combine(stageDir, "1-主软件工作台");
        string stagedExtSub = Path.Combine(stageDir, "2-浏览器插件");
        string stagedReadme = Path.Combine(stageDir, "使用说明.txt");
        DirectoryInfo parentInfo = Directory.GetParent(appDir);
        string parentDir = parentInfo != null ? parentInfo.FullName : null;

        int copiedCount = 0;
        if (Directory.Exists(stagedAppSub)) {
          copiedCount += CopyDirectoryWithRetry(stagedAppSub, appDir, writeLog);
          if (Directory.Exists(stagedExtSub) && !string.IsNullOrEmpty(parentDir)) {
            copiedCount += CopyDirectoryWithRetry(stagedExtSub, Path.Combine(parentDir, "2-浏览器插件"), writeLog);
          }
          if (File.Exists(stagedReadme) && !string.IsNullOrEmpty(parentDir)) {
            try {
              CopyFileWithRetry(stagedReadme, Path.Combine(parentDir, "使用说明.txt"), writeLog);
              copiedCount++;
            } catch {}
          }
        } else {
          copiedCount += CopyDirectoryWithRetry(stageDir, appDir, writeLog);
        }
        writeLog("Copied " + copiedCount + " updated files into target directory.");

        // 5. 清理中转目录和临时更新包
        try { Directory.Delete(stageDir, true); } catch {}
        try { File.Delete(zipPath); } catch {}

        // 6. 自动启动全新版 RelayDesk.exe
        Thread.Sleep(400);
        if (File.Exists(targetExe)) {
          writeLog("Launching updated executable: " + targetExe);
          Process.Start(new ProcessStartInfo {
            FileName = targetExe,
            WorkingDirectory = appDir,
            UseShellExecute = true
          });
        } else {
          writeLog("WARNING: targetExe not found after update: " + targetExe);
        }
        writeLog("HOT_UPDATE_SUCCESS");
        return 0;
      } catch (Exception ex) {
        writeLog("HOT_UPDATE_FAILED: " + ex.ToString());
        try { if (!string.IsNullOrEmpty(stageDir) && Directory.Exists(stageDir)) Directory.Delete(stageDir, true); } catch {}
        if (!silentMode) {
          try {
            MessageBox.Show(
              "RelayDesk 自动热更新未能完成：" + ex.Message +
              "\n\n请先完全退出旧版软件，然后重新点击更新或使用新版安装包覆盖解压（所有数据与 AI Key 不会丢失）。" +
              "\n详细日志：" + updLog,
              "RelayDesk 热更新提示",
              MessageBoxButtons.OK,
              MessageBoxIcon.Warning
            );
          } catch {}
        }
        return 1;
      }
    }

    static bool HasLockedAppProcesses(string appDirPrefix, string targetExe, int nodePid, int myPid) {
      if (nodePid > 0 && nodePid != myPid) {
        try {
          using (Process p = Process.GetProcessById(nodePid)) {
            if (!p.HasExited) return true;
          }
        } catch {}
      }
      try {
        using (System.Management.ManagementObjectSearcher searcher =
          new System.Management.ManagementObjectSearcher("SELECT ProcessId, ExecutablePath FROM Win32_Process WHERE Name = 'RelayDesk.exe' OR Name = 'node.exe'")) {
          foreach (System.Management.ManagementBaseObject obj in searcher.Get()) {
            int pid = 0;
            try { pid = Convert.ToInt32(obj["ProcessId"]); } catch { continue; }
            if (pid == myPid) continue;
            string exePath = Convert.ToString(obj["ExecutablePath"]) ?? "";
            if (string.IsNullOrEmpty(exePath)) continue;
            if (exePath.Equals(targetExe, StringComparison.OrdinalIgnoreCase) ||
                exePath.StartsWith(appDirPrefix, StringComparison.OrdinalIgnoreCase)) {
              return true;
            }
          }
        }
      } catch {}
      return false;
    }

    static void ForceKillAppProcesses(string appDirPrefix, string targetExe, int nodePid, int myPid, bool killWebViewProfile, Action<string> writeLog) {
      if (nodePid > 0 && nodePid != myPid) {
        try {
          using (Process p = Process.GetProcessById(nodePid)) {
            if (!p.HasExited) {
              p.Kill();
              writeLog("Force-killed nodePid=" + nodePid);
            }
          }
        } catch {}
      }
      try {
        using (System.Management.ManagementObjectSearcher searcher =
          new System.Management.ManagementObjectSearcher("SELECT ProcessId, Name, ExecutablePath, CommandLine FROM Win32_Process WHERE Name = 'RelayDesk.exe' OR Name = 'node.exe' OR Name = 'msedgewebview2.exe'")) {
          foreach (System.Management.ManagementBaseObject obj in searcher.Get()) {
            int pid = 0;
            try { pid = Convert.ToInt32(obj["ProcessId"]); } catch { continue; }
            if (pid == myPid) continue;
            string name = Convert.ToString(obj["Name"]) ?? "";
            string exePath = Convert.ToString(obj["ExecutablePath"]) ?? "";
            string cmdLine = Convert.ToString(obj["CommandLine"]) ?? "";
            bool match = false;
            if (name.Equals("msedgewebview2.exe", StringComparison.OrdinalIgnoreCase)) {
              if (killWebViewProfile && cmdLine.IndexOf("RelayDesk\\WebView2Profile", StringComparison.OrdinalIgnoreCase) >= 0) {
                match = true;
              }
            } else if (!string.IsNullOrEmpty(exePath) &&
                       (exePath.Equals(targetExe, StringComparison.OrdinalIgnoreCase) ||
                        exePath.StartsWith(appDirPrefix, StringComparison.OrdinalIgnoreCase))) {
              match = true;
            }
            if (match) {
              try {
                using (Process p = Process.GetProcessById(pid)) {
                  if (!p.HasExited) {
                    p.Kill();
                    writeLog("Force-killed " + name + " pid=" + pid);
                  }
                }
              } catch {}
            }
          }
        }
      } catch (Exception ex) {
        writeLog("WMI process scan warning: " + ex.Message);
      }
    }

    static int CopyDirectoryWithRetry(string sourceDir, string destDir, Action<string> writeLog) {
      int count = 0;
      Directory.CreateDirectory(destDir);
      foreach (string file in Directory.GetFiles(sourceDir)) {
        string dst = Path.Combine(destDir, Path.GetFileName(file));
        CopyFileWithRetry(file, dst, writeLog);
        count++;
      }
      foreach (string sub in Directory.GetDirectories(sourceDir)) {
        string dstSub = Path.Combine(destDir, Path.GetFileName(sub));
        count += CopyDirectoryWithRetry(sub, dstSub, writeLog);
      }
      return count;
    }

    static void CopyFileWithRetry(string src, string dst, Action<string> writeLog) {
      Exception lastErr = null;
      for (int attempt = 1; attempt <= 20; attempt++) {
        try {
          if (File.Exists(dst)) {
            try {
              FileAttributes attrs = File.GetAttributes(dst);
              if ((attrs & FileAttributes.ReadOnly) != 0) {
                File.SetAttributes(dst, attrs & ~FileAttributes.ReadOnly);
              }
            } catch {}
          }
          File.Copy(src, dst, true);
          return;
        } catch (Exception ex) {
          lastErr = ex;
          if (attempt == 1 || attempt % 5 == 0) {
            writeLog("Retry " + attempt + "/20 copying " + Path.GetFileName(dst) + ": " + ex.Message);
          }
          Thread.Sleep(400);
        }
      }
      throw new IOException("文件被占用无法覆盖：" + dst + "（" + (lastErr != null ? lastErr.Message : "unknown") + "）", lastErr);
    }

    static void CleanupTempUpdaters() {
      try {
        string tmpDir = Path.GetTempPath();
        DateTime cutoff = DateTime.UtcNow.AddMinutes(-5);
        foreach (string f in Directory.GetFiles(tmpDir, "RelayDesk-Updater-*.exe")) {
          try {
            if (File.GetLastWriteTimeUtc(f) < cutoff) {
              File.Delete(f);
            }
          } catch {}
        }
      } catch {}
    }

    static void RunMain() {
      bool createdNew = false;
      singleInstanceMutex = new Mutex(true, MUTEX_NAME, out createdNew);

      if (!createdNew) {
        try {
          using (EventWaitHandle evt = EventWaitHandle.OpenExisting(WAKEUP_EVENT_NAME)) {
            evt.Set();
          }
        } catch {
          // 极端情况下唤醒事件尚未创建，忽略以避免多开实例
        }
        return;
      }

      EnableHighDpiAwareness();
      Application.EnableVisualStyles();
      Application.SetCompatibleTextRenderingDefault(false);

      CleanupLegacyLauncherProcesses();
      CleanupTempUpdaters();

      baseDir = AppDomain.CurrentDomain.BaseDirectory;
      logPath = Path.Combine(baseDir, "relaydesk-backend.log");
      icoPath = Path.Combine(baseDir, "relaydesk.ico");
      string bundledNode = Path.Combine(baseDir, "runtime", "node.exe");
      string nodeExe = File.Exists(bundledNode) ? bundledNode : "node";
      string serverJs = Path.Combine(baseDir, "server.js");

      if (!File.Exists(serverJs)) {
        MessageBox.Show(
          "未找到 server.js，请确认软件已完整解压后再打开。",
          "RelayDesk",
          MessageBoxButtons.OK,
          MessageBoxIcon.Error
        );
        ReleaseSingleInstance();
        return;
      }

      appVersionDisplay = ReadVersionFromServerJs(serverJs) ?? APP_VERSION;

      if (IsPortOpen("127.0.0.1", 5178, 60)) {
        KillPortProcess(5178);
        KillPortProcess(23333);
        Thread.Sleep(250);
      }

      if (!IsPortOpen("127.0.0.1", 5178, 60)) {
        if (!StartBackendProcess(nodeExe, serverJs)) {
          ReleaseSingleInstance();
          return;
        }
      }

      // 探测或引导安装微软官方 WebView2 运行时（缺组件时绝不阻断工作，可一键装或临时回退）
      useNativeWebView = EnsureWebView2OrFallback();

      // 无原生 WebView2 时需走外部浏览器回退，先等待后台端口就绪以免出现短暂连接拒绝页
      if (!useNativeWebView) {
        if (!WaitForBackendReadySync(25000)) {
          ShowBackendStartupFailureAndExit();
          return;
        }
      }

      uiMarshaler = new Control();
      IntPtr marshalHandle = uiMarshaler.Handle;
      wakeupEvent = new EventWaitHandle(false, EventResetMode.AutoReset, WAKEUP_EVENT_NAME);
      shutdownEvent = new EventWaitHandle(false, EventResetMode.AutoReset, SHUTDOWN_EVENT_NAME);

      ContextMenuStrip menu = new ContextMenuStrip();
      menu.Items.Add("打开 " + WINDOW_TITLE, null, (s, e) => FocusOrOpenClientWindow());
      menu.Items.Add("强制刷新界面 (Ctrl+F5)", null, (s, e) => HardReloadClientWindow());
      menu.Items.Add(new ToolStripSeparator());
      menu.Items.Add("退出 RelayDesk", null, (s, e) => ExitApp());

      string trayTip = "RelayDesk v" + appVersionDisplay + " — AI总控指挥台（运行中）";
      if (trayTip.Length > 63) trayTip = trayTip.Substring(0, 63);

      trayIcon = new NotifyIcon {
        Text = trayTip,
        Icon = File.Exists(icoPath) ? new Icon(icoPath) : SystemIcons.Application,
        ContextMenuStrip = menu,
        Visible = true
      };
      // 微信式交互：左键单击或双击均立即弹出主窗口，右键打开托盘菜单
      trayIcon.MouseClick += (s, e) => {
        if (e.Button == MouseButtons.Left) {
          FocusOrOpenClientWindow();
        }
      };
      trayIcon.DoubleClick += (s, e) => FocusOrOpenClientWindow();

      if (useNativeWebView) {
        mainForm = new MainDeskForm(APP_URL, baseDir, icoPath, WINDOW_TITLE, appVersionDisplay);
      }

      Thread wakeThread = new Thread(() => {
        WaitHandle[] handles = new WaitHandle[] { wakeupEvent, shutdownEvent };
        while (!isExiting) {
          try {
            int idx = WaitHandle.WaitAny(handles, 1000);
            if (isExiting) break;
            if (idx == 0) {
              try {
                uiMarshaler.BeginInvoke((MethodInvoker)delegate {
                  FocusOrOpenClientWindow();
                });
              } catch {
                FocusOrOpenClientWindow();
              }
            } else if (idx == 1) {
              try {
                uiMarshaler.BeginInvoke((MethodInvoker)delegate {
                  ExitApp();
                });
              } catch {
                ExitApp();
              }
              break;
            }
          } catch {
            break;
          }
        }
      });
      wakeThread.IsBackground = true;
      wakeThread.Start();

      FocusOrOpenClientWindow();
      Application.Run();
      GC.KeepAlive(singleInstanceMutex);
    }

    static bool StartBackendProcess(string nodeExe, string serverJs) {
      try {
        try {
          File.WriteAllText(logPath, "", Encoding.UTF8);
          logApproxBytes = 0;
        } catch {}
        ProcessStartInfo psi = new ProcessStartInfo {
          FileName = nodeExe,
          Arguments = "\"" + serverJs + "\"",
          WorkingDirectory = baseDir,
          UseShellExecute = false,
          CreateNoWindow = true,
          RedirectStandardOutput = true,
          RedirectStandardError = true,
          StandardOutputEncoding = Encoding.UTF8,
          StandardErrorEncoding = Encoding.UTF8,
          WindowStyle = ProcessWindowStyle.Hidden
        };
        // 告知 server.js：本进程为 RelayDesk.exe 启动，可调用其零黑框原生助手模式
        psi.EnvironmentVariables["RELAYDESK_LAUNCHER_HELPER"] = "1";
        nodeProc = new Process { StartInfo = psi };
        nodeProc.OutputDataReceived += (s, e) => AppendLog(e.Data);
        nodeProc.ErrorDataReceived += (s, e) => AppendLog("[ERR] " + e.Data);
        nodeProc.Start();
        nodeProc.BeginOutputReadLine();
        nodeProc.BeginErrorReadLine();
        return true;
      } catch (Exception ex) {
        MessageBox.Show(
          "启动 RelayDesk 后台引擎失败: " + ex.Message,
          "RelayDesk",
          MessageBoxButtons.OK,
          MessageBoxIcon.Error
        );
        return false;
      }
    }

    public static bool WaitForBackendReadySync(int maxWaitMs) {
      Stopwatch sw = Stopwatch.StartNew();
      while (!isExiting && sw.ElapsedMilliseconds < maxWaitMs) {
        if (IsPortOpen("127.0.0.1", 5178, 60)) {
          return true;
        }
        try {
          if (nodeProc != null && nodeProc.HasExited && !IsPortOpen("127.0.0.1", 5178, 60)) {
            return false;
          }
        } catch {}
        Thread.Sleep(50);
      }
      return IsPortOpen("127.0.0.1", 5178, 60);
    }

    public static Task<bool> WaitForBackendReadyAsync(int maxWaitMs) {
      return Task.Run(() => WaitForBackendReadySync(maxWaitMs));
    }

    public static void ShowBackendStartupFailureAndExit() {
      string errDetail = "";
      try {
        if (File.Exists(logPath)) errDetail = File.ReadAllText(logPath, Encoding.UTF8);
      } catch {}
      if (errDetail.Length > 600) errDetail = errDetail.Substring(errDetail.Length - 600);
      MessageBox.Show(
        "RelayDesk 后台服务未能启动成功（5178 端口未就绪）。\n\n诊断信息：\n" +
        (string.IsNullOrWhiteSpace(errDetail) ? "可能是端口被占用或被安全软件拦截，请尝试放行后重试。" : errDetail),
        "RelayDesk 启动异常",
        MessageBoxButtons.OK,
        MessageBoxIcon.Warning
      );
      ExitApp();
    }

    static string ReadVersionFromServerJs(string serverJsPath) {
      try {
        using (StreamReader sr = new StreamReader(serverJsPath, Encoding.UTF8)) {
          for (int i = 0; i < 40; i++) {
            string line = sr.ReadLine();
            if (line == null) break;
            Match m = Regex.Match(line, @"APP_VERSION\s*=\s*['""]([0-9]+\.[0-9]+\.[0-9]+)['""]");
            if (m.Success) return m.Groups[1].Value;
          }
        }
      } catch {}
      return null;
    }

    static bool IsWebView2RuntimeAvailable() {
      try {
        string ver = CoreWebView2Environment.GetAvailableBrowserVersionString();
        return !string.IsNullOrWhiteSpace(ver);
      } catch {
        return false;
      }
    }

    static bool EnsureWebView2OrFallback() {
      if (IsWebView2RuntimeAvailable()) {
        return true;
      }
      DialogResult ans = MessageBox.Show(
        "未检测到微软 WebView2 独立窗口运行组件。\n" +
        "安装后，RelayDesk 将以独立原生桌面软件运行，完全不牵动也不干扰 Chrome / Edge 浏览器。\n\n" +
        "• 点击【是】：立即自动下载并安装微软官方组件（仅约 1.8 MB，推荐）\n" +
        "• 点击【否】：暂不安装，先以独立隔离窗口临时打开工作台",
        "RelayDesk — 建议安装独立窗口组件",
        MessageBoxButtons.YesNo,
        MessageBoxIcon.Information
      );
      if (ans != DialogResult.Yes) {
        return false;
      }

      bool installed = DownloadAndInstallWebView2WithProgress();
      if (installed && IsWebView2RuntimeAvailable()) {
        return true;
      }

      DialogResult openPage = MessageBox.Show(
        "自动安装微软 WebView2 组件未能完成（可能是网络受限或权限不足）。\n\n" +
        "点击【是】打开微软官方下载页手动安装，同时先为您临时打开工作台；\n" +
        "点击【否】直接临时打开工作台。",
        "RelayDesk 组件安装提示",
        MessageBoxButtons.YesNo,
        MessageBoxIcon.Warning
      );
      if (openPage == DialogResult.Yes) {
        OpenSafeExternalUrl(WV2_DOWNLOAD_PAGE);
      }
      return false;
    }

    static bool DownloadAndInstallWebView2WithProgress() {
      bool ok = false;
      using (Form progressForm = new Form()) {
        progressForm.Text = "正在安装微软 WebView2 运行组件";
        progressForm.Width = 440;
        progressForm.Height = 150;
        progressForm.FormBorderStyle = FormBorderStyle.FixedDialog;
        progressForm.StartPosition = FormStartPosition.CenterScreen;
        progressForm.MaximizeBox = false;
        progressForm.MinimizeBox = false;
        progressForm.ControlBox = false;
        progressForm.BackColor = Color.FromArgb(11, 19, 43);
        progressForm.ForeColor = Color.White;
        if (File.Exists(icoPath)) {
          try { progressForm.Icon = new Icon(icoPath); } catch {}
        }

        Label lbl = new Label {
          Text = "正在从微软官网下载独立窗口运行组件（约 1.8 MB），请稍候...",
          AutoSize = false,
          Left = 20,
          Top = 22,
          Width = 390,
          Height = 40,
          ForeColor = Color.FromArgb(226, 232, 240)
        };
        ProgressBar bar = new ProgressBar {
          Left = 20,
          Top = 72,
          Width = 390,
          Height = 20,
          Style = ProgressBarStyle.Marquee,
          MarqueeAnimationSpeed = 25
        };
        progressForm.Controls.Add(lbl);
        progressForm.Controls.Add(bar);

        progressForm.Shown += (s, e) => {
          ThreadPool.QueueUserWorkItem(_ => {
            string tmpExe = Path.Combine(
              Path.GetTempPath(),
              "RelayDesk-WebView2Setup-" + Process.GetCurrentProcess().Id + ".exe"
            );
            try {
              ServicePointManager.SecurityProtocol = (SecurityProtocolType)3072 | SecurityProtocolType.Tls12;
              using (WebClient wc = new WebClient()) {
                wc.Headers.Add("User-Agent", "RelayDesk/" + appVersionDisplay);
                wc.DownloadFile(WV2_BOOTSTRAPPER_URL, tmpExe);
              }
              if (!VerifyMicrosoftSignature(tmpExe)) {
                throw new Exception("微软组件数字签名校验未通过");
              }
              progressForm.BeginInvoke((MethodInvoker)delegate {
                lbl.Text = "下载完成，正在静默安装微软 WebView2 组件（约 30～60 秒）...";
              });
              ProcessStartInfo psi = new ProcessStartInfo {
                FileName = tmpExe,
                Arguments = "/silent /install",
                UseShellExecute = false,
                CreateNoWindow = true,
                WindowStyle = ProcessWindowStyle.Hidden
              };
              using (Process p = Process.Start(psi)) {
                if (p != null) {
                  p.WaitForExit(180000);
                  ok = p.HasExited && p.ExitCode == 0;
                }
              }
            } catch (Exception ex) {
              AppendLog("[WV2-Install] 自动安装失败: " + ex.Message);
              ok = false;
            } finally {
              try { if (File.Exists(tmpExe)) File.Delete(tmpExe); } catch {}
              try {
                progressForm.BeginInvoke((MethodInvoker)delegate { progressForm.Close(); });
              } catch {}
            }
          });
        };

        progressForm.ShowDialog();
      }
      return ok;
    }

    // 使用 Win32 WinVerifyTrust 完整校验 PE 文件哈希与受信任代码签名证书链
    public static bool VerifyAuthenticodeSignature(string exePath, out string subject) {
      subject = "";
      IntPtr fileInfoPtr = IntPtr.Zero;
      try {
        if (string.IsNullOrWhiteSpace(exePath) || !File.Exists(exePath)) return false;
        Guid actionGenericVerifyV2 = new Guid("00AAC56B-CD44-11d0-8CC2-00C04FC295EE");
        WINTRUST_FILE_INFO fileInfo = new WINTRUST_FILE_INFO {
          cbStruct = (uint)Marshal.SizeOf(typeof(WINTRUST_FILE_INFO)),
          pcwszFilePath = exePath,
          hFile = IntPtr.Zero,
          pgKnownSubject = IntPtr.Zero
        };
        fileInfoPtr = Marshal.AllocHGlobal(Marshal.SizeOf(typeof(WINTRUST_FILE_INFO)));
        Marshal.StructureToPtr(fileInfo, fileInfoPtr, false);

        WINTRUST_DATA wvtData = new WINTRUST_DATA {
          cbStruct = (uint)Marshal.SizeOf(typeof(WINTRUST_DATA)),
          dwUIChoice = 2,          // WTD_UI_NONE
          fdwRevocationChecks = 0, // WTD_REVOKE_NONE (avoid offline false failure)
          dwUnionChoice = 1,       // WTD_CHOICE_FILE
          pFile = fileInfoPtr,
          dwStateAction = 0,       // WTD_STATEACTION_IGNORE
          dwProvFlags = 0x00000080 // WTD_CACHE_ONLY_URL_RETRIEVAL
        };
        int trustResult = WinVerifyTrust(IntPtr.Zero, actionGenericVerifyV2, ref wvtData);
        if (trustResult != 0) return false;

        X509Certificate cert = X509Certificate.CreateFromSignedFile(exePath);
        X509Certificate2 cert2 = new X509Certificate2(cert);
        subject = cert2.Subject ?? "";
        return !string.IsNullOrWhiteSpace(subject);
      } catch {
        return false;
      } finally {
        if (fileInfoPtr != IntPtr.Zero) {
          Marshal.DestroyStructure(fileInfoPtr, typeof(WINTRUST_FILE_INFO));
          Marshal.FreeHGlobal(fileInfoPtr);
        }
      }
    }

    // 校验微软官方组件数字签名（WinVerifyTrust + Subject 为 Microsoft Corporation）
    public static bool VerifyMicrosoftSignature(string exePath) {
      string subject;
      if (!VerifyAuthenticodeSignature(exePath, out subject)) return false;
      return subject.IndexOf("Microsoft Corporation", StringComparison.OrdinalIgnoreCase) >= 0;
    }

    static void CleanupLegacyLauncherProcesses() {
      try {
        int myPid = Process.GetCurrentProcess().Id;
        foreach (Process p in Process.GetProcessesByName("RelayDesk")) {
          if (p.Id != myPid) {
            try { p.Kill(); } catch {}
          }
        }
      } catch {}
    }

    static void FocusOrOpenClientWindow() {
      if (useNativeWebView && mainForm != null && !mainForm.IsDisposed) {
        mainForm.RestoreAndFocus();
        return;
      }
      if (TryFocusFallbackWindow()) {
        return;
      }
      OpenFallbackClientWindow();
    }

    static void HardReloadClientWindow() {
      if (useNativeWebView && mainForm != null && !mainForm.IsDisposed) {
        mainForm.RestoreAndFocus();
        mainForm.HardReload();
        return;
      }
      FocusOrOpenClientWindow();
    }

    // 仅在缺失 WebView2 且用户选择跳过安装时使用：精准核验进程属于 ClientWindowProfile，绝不误唤醒日常浏览器
    static bool TryFocusFallbackWindow() {
      IntPtr foundHwnd = IntPtr.Zero;
      try {
        EnumWindows((hWnd, lParam) => {
          if (!IsWindowVisible(hWnd)) return true;
          StringBuilder sb = new StringBuilder(256);
          if (GetWindowText(hWnd, sb, sb.Capacity) > 0) {
            string title = sb.ToString();
            if (title.IndexOf("AI总控指挥台", StringComparison.OrdinalIgnoreCase) >= 0 ||
                title.IndexOf("RelayDesk — ", StringComparison.OrdinalIgnoreCase) >= 0) {
              uint pid = 0;
              GetWindowThreadProcessId(hWnd, out pid);
              if (pid > 0 && IsClientWindowProfileProcess((int)pid)) {
                foundHwnd = hWnd;
                return false;
              }
            }
          }
          return true;
        }, IntPtr.Zero);

        if (foundHwnd != IntPtr.Zero) {
          if (IsIconic(foundHwnd)) {
            ShowWindow(foundHwnd, SW_RESTORE);
          }
          SetForegroundWindow(foundHwnd);
          return true;
        }
      } catch {}
      return false;
    }

    static bool IsClientWindowProfileProcess(int pid) {
      try {
        ProcessStartInfo psi = new ProcessStartInfo {
          FileName = "powershell.exe",
          Arguments = "-NoProfile -NonInteractive -WindowStyle Hidden -Command \"(Get-CimInstance Win32_Process -Filter 'ProcessId=" + pid + "' -ErrorAction SilentlyContinue).CommandLine\"",
          UseShellExecute = false,
          CreateNoWindow = true,
          RedirectStandardOutput = true,
          WindowStyle = ProcessWindowStyle.Hidden
        };
        using (Process p = Process.Start(psi)) {
          if (p == null) return false;
          string cmd = p.StandardOutput.ReadToEnd();
          p.WaitForExit(1500);
          return cmd != null && cmd.IndexOf("ClientWindowProfile", StringComparison.OrdinalIgnoreCase) >= 0;
        }
      } catch {
        return false;
      }
    }

    static string FindAppPathFromRegistry(string exeName) {
      string[] roots = new string[] {
        @"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\" + exeName,
        @"SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\App Paths\" + exeName
      };
      foreach (RegistryKey hive in new RegistryKey[] { Registry.LocalMachine, Registry.CurrentUser }) {
        foreach (string sub in roots) {
          try {
            using (RegistryKey key = hive.OpenSubKey(sub)) {
              if (key != null) {
                string val = key.GetValue(null) as string;
                if (!string.IsNullOrWhiteSpace(val)) {
                  val = val.Trim().Trim('"');
                  if (File.Exists(val)) return val;
                }
              }
            }
          } catch {}
        }
      }
      return null;
    }

    static string FindAppHostBrowser() {
      string regEdge = FindAppPathFromRegistry("msedge.exe");
      if (regEdge != null) return regEdge;
      string regChrome = FindAppPathFromRegistry("chrome.exe");
      if (regChrome != null) return regChrome;

      string pf = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
      string pf86 = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86);
      string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
      string[] candidates = new string[] {
        Path.Combine(pf86, "Microsoft", "Edge", "Application", "msedge.exe"),
        Path.Combine(pf, "Microsoft", "Edge", "Application", "msedge.exe"),
        Path.Combine(pf, "Google", "Chrome", "Application", "chrome.exe"),
        Path.Combine(pf86, "Google", "Chrome", "Application", "chrome.exe"),
        Path.Combine(local, "Google", "Chrome", "Application", "chrome.exe")
      };
      foreach (string p in candidates) {
        if (File.Exists(p)) return p;
      }
      return null;
    }

    public static void OpenFallbackClientWindow() {
      try {
        string browserExe = FindAppHostBrowser();
        if (browserExe != null) {
          string profileDir = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "RelayDesk",
            "ClientWindowProfile"
          );
          Directory.CreateDirectory(profileDir);
          ProcessStartInfo psi = new ProcessStartInfo {
            FileName = browserExe,
            Arguments = "--new-window --app=" + APP_URL + " --user-data-dir=\"" + profileDir + "\" --no-first-run --no-default-browser-check --disable-features=msEdgeCompose,msEdgeRewrite,msEdgeMiniMenu --window-size=1440,900",
            UseShellExecute = false
          };
          Process.Start(psi);
          return;
        }
        OpenSafeExternalUrl(APP_URL);
      } catch {}
    }

    public static bool IsLocalAppUri(string uriStr) {
      if (string.IsNullOrWhiteSpace(uriStr)) return false;
      if (uriStr.Equals("about:blank", StringComparison.OrdinalIgnoreCase) ||
          uriStr.StartsWith("blob:", StringComparison.OrdinalIgnoreCase) ||
          uriStr.StartsWith("data:", StringComparison.OrdinalIgnoreCase)) {
        return true;
      }
      Uri u;
      if (!Uri.TryCreate(uriStr, UriKind.Absolute, out u)) return false;
      if (!u.Scheme.Equals("http", StringComparison.OrdinalIgnoreCase)) return false;
      return (u.Host.Equals("127.0.0.1", StringComparison.OrdinalIgnoreCase) ||
              u.Host.Equals("localhost", StringComparison.OrdinalIgnoreCase)) &&
             u.Port == 5178;
    }

    public static void OpenSafeExternalUrl(string uriStr) {
      Uri u;
      if (!Uri.TryCreate(uriStr, UriKind.Absolute, out u)) return;
      if (!u.Scheme.Equals("https", StringComparison.OrdinalIgnoreCase) &&
          !u.Scheme.Equals("http", StringComparison.OrdinalIgnoreCase)) {
        return;
      }
      try {
        Process.Start(new ProcessStartInfo(u.AbsoluteUri) { UseShellExecute = true });
      } catch {}
    }

    // 5 MB 日志自动轮转，防止长挂机写满硬盘
    public static void AppendLog(string line) {
      if (string.IsNullOrEmpty(line)) return;
      lock (logLock) {
        try {
          string entry = line + Environment.NewLine;
          logApproxBytes += Encoding.UTF8.GetByteCount(entry);
          if (logApproxBytes > MAX_LOG_BYTES) {
            try {
              string prevLog = logPath + ".prev";
              if (File.Exists(prevLog)) File.Delete(prevLog);
              if (File.Exists(logPath)) File.Move(logPath, prevLog);
            } catch {
              try { File.WriteAllText(logPath, "", Encoding.UTF8); } catch {}
            }
            logApproxBytes = Encoding.UTF8.GetByteCount(entry);
          }
          File.AppendAllText(logPath, entry, Encoding.UTF8);
        } catch {}
      }
    }

    static void KillPortProcess(int port) {
      try {
        ProcessStartInfo psi = new ProcessStartInfo {
          FileName = Path.Combine(Environment.SystemDirectory, "netstat.exe"),
          Arguments = "-aon",
          UseShellExecute = false,
          CreateNoWindow = true,
          RedirectStandardOutput = true,
          WindowStyle = ProcessWindowStyle.Hidden
        };
        using (Process p = Process.Start(psi)) {
          if (p == null) return;
          string output = p.StandardOutput.ReadToEnd();
          p.WaitForExit(2000);
          string needle = ":" + port + " ";
          foreach (string rawLine in output.Split(new char[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries)) {
            if (rawLine.IndexOf(needle, StringComparison.Ordinal) >= 0 &&
                rawLine.IndexOf("LISTENING", StringComparison.OrdinalIgnoreCase) >= 0) {
              string[] parts = rawLine.Trim().Split(new char[] { ' ', '\t' }, StringSplitOptions.RemoveEmptyEntries);
              int pid;
              if (parts.Length >= 5 && int.TryParse(parts[parts.Length - 1], out pid) && pid > 0 && pid != Process.GetCurrentProcess().Id) {
                try { Process.GetProcessById(pid).Kill(); } catch {}
              }
            }
          }
        }
      } catch {}
    }

    public static bool IsPortOpen(string host, int port) {
      return IsPortOpen(host, port, 60);
    }

    public static bool IsPortOpen(string host, int port, int timeoutMs) {
      try {
        using (TcpClient c = new TcpClient()) {
          IAsyncResult ar = c.BeginConnect(host, port, null, null);
          bool ok = ar.AsyncWaitHandle.WaitOne(timeoutMs);
          if (!ok) return false;
          c.EndConnect(ar);
          return true;
        }
      } catch {
        return false;
      }
    }

    static void ReleaseSingleInstance() {
      isExiting = true;
      try { if (wakeupEvent != null) { wakeupEvent.Set(); wakeupEvent.Close(); } } catch {}
      try { if (shutdownEvent != null) { shutdownEvent.Set(); shutdownEvent.Close(); } } catch {}
      try { if (singleInstanceMutex != null) { singleInstanceMutex.ReleaseMutex(); singleInstanceMutex.Close(); } } catch {}
    }

    public static void ExitApp() {
      if (isExiting) return;
      isExiting = true;
      try {
        if (mainForm != null && !mainForm.IsDisposed) {
          mainForm.ForceCloseAndDispose();
        }
      } catch {}
      try {
        if (trayIcon != null) {
          trayIcon.Visible = false;
          trayIcon.Dispose();
        }
        if (nodeProc != null && !nodeProc.HasExited) nodeProc.Kill();
      } catch {}
      ReleaseSingleInstance();
      try {
        Application.Exit();
      } catch {}
    }

    public static bool IsExiting {
      get { return isExiting; }
    }
  }

  // ==================== 品牌加载条（双缓冲无闪烁，#2DD4BF mint-400） ====================
  sealed class SmoothLoadingBar : Control {
    private readonly System.Windows.Forms.Timer animTimer;
    private int pos = -80;

    public SmoothLoadingBar() {
      SetStyle(
        ControlStyles.AllPaintingInWmPaint |
        ControlStyles.UserPaint |
        ControlStyles.OptimizedDoubleBuffer,
        true
      );
      BackColor = Color.FromArgb(30, 41, 59);
      animTimer = new System.Windows.Forms.Timer { Interval = 24 };
      animTimer.Tick += (s, e) => {
        int barW = Math.Max(60, Width / 3);
        pos += 8;
        if (pos > Width + 12) {
          pos = -barW;
        }
        Invalidate();
      };
      animTimer.Start();
    }

    public void StopAnimation() {
      try {
        if (animTimer != null) {
          animTimer.Stop();
          animTimer.Dispose();
        }
      } catch {}
    }

    protected override void OnPaint(PaintEventArgs e) {
      using (SolidBrush trackBrush = new SolidBrush(Color.FromArgb(30, 41, 59))) {
        e.Graphics.FillRectangle(trackBrush, ClientRectangle);
      }
      int barW = Math.Max(60, Width / 3);
      using (SolidBrush barBrush = new SolidBrush(Color.FromArgb(45, 212, 191))) {
        e.Graphics.FillRectangle(barBrush, pos, 0, barW, Height);
      }
    }

    protected override void Dispose(bool disposing) {
      if (disposing) {
        StopAnimation();
      }
      base.Dispose(disposing);
    }
  }

  // ==================== 原生 WebView2 独立桌面窗口 ====================
  sealed class MainDeskForm : Form {
    private readonly string appUrl;
    private readonly string stateFile;
    private readonly WebView2 webView;
    private Panel loadingOverlay;
    private Panel loadingCard;
    private Label loadingStatusLabel;
    private SmoothLoadingBar loadingBar;
    private Bitmap brandBitmap;
    private System.Windows.Forms.Timer revealDelayTimer;
    private System.Windows.Forms.Timer fallbackRevealTimer;
    private bool allowRealClose = false;
    private bool webViewInitialized = false;
    private bool initialLoadRevealed = false;
    private FormWindowState lastActiveState = FormWindowState.Normal;

    public MainDeskForm(string url, string baseDirPath, string iconPath, string title, string versionText) {
      appUrl = url;
      stateFile = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        "RelayDesk",
        "window-state.json"
      );

      Text = title;
      BackColor = Color.FromArgb(7, 12, 28);
      Rectangle wa = Screen.FromPoint(Cursor.Position).WorkingArea;
      int defW = Math.Min(1520, Math.Max(1040, wa.Width - 60));
      int defH = Math.Min(940, Math.Max(660, wa.Height - 60));
      MinimumSize = new Size(Math.Min(960, wa.Width), Math.Min(620, wa.Height));
      Width = defW;
      Height = defH;
      StartPosition = FormStartPosition.CenterScreen;
      if (File.Exists(iconPath)) {
        try { Icon = new Icon(iconPath); } catch {}
      }

      LoadWindowGeometry();

      // 保持 WebView2 始终 Visible=true（置于 loadingOverlay 下方）以便 Chromium 后台正常光栅化首帧
      webView = new WebView2 {
        Dock = DockStyle.Fill,
        DefaultBackgroundColor = Color.FromArgb(7, 12, 28)
      };

      loadingOverlay = new Panel {
        Dock = DockStyle.Fill,
        BackColor = Color.FromArgb(7, 12, 28)
      };
      loadingCard = new Panel {
        Width = 460,
        Height = 240,
        BackColor = Color.FromArgb(7, 12, 28)
      };

      brandBitmap = LoadSharpBrandBitmap(baseDirPath, iconPath, 64);
      PictureBox logoBox = new PictureBox {
        Size = new Size(64, 64),
        Left = (460 - 64) / 2,
        Top = 10,
        SizeMode = PictureBoxSizeMode.CenterImage,
        BackColor = Color.Transparent,
        Image = brandBitmap
      };

      Label titleLabel = new Label {
        Text = "RelayDesk — AI总控指挥台",
        AutoSize = false,
        Width = 460,
        Height = 38,
        Left = 0,
        Top = 88,
        TextAlign = ContentAlignment.MiddleCenter,
        ForeColor = Color.FromArgb(241, 245, 249),
        Font = new Font("Microsoft YaHei UI", 15f, FontStyle.Bold)
      };

      loadingStatusLabel = new Label {
        Text = "正在启动工作台，请稍候...",
        AutoSize = false,
        Width = 460,
        Height = 28,
        Left = 0,
        Top = 130,
        TextAlign = ContentAlignment.MiddleCenter,
        ForeColor = Color.FromArgb(148, 163, 184),
        Font = new Font("Microsoft YaHei UI", 9.5f, FontStyle.Regular)
      };

      loadingBar = new SmoothLoadingBar {
        Width = 260,
        Height = 4,
        Left = (460 - 260) / 2,
        Top = 172
      };

      Label verLabel = new Label {
        Text = "v" + versionText + " · 本地隐私安全引擎",
        AutoSize = false,
        Width = 460,
        Height = 22,
        Left = 0,
        Top = 190,
        TextAlign = ContentAlignment.MiddleCenter,
        ForeColor = Color.FromArgb(71, 85, 105),
        Font = new Font("Microsoft YaHei UI", 8.5f, FontStyle.Regular)
      };

      loadingCard.Controls.Add(logoBox);
      loadingCard.Controls.Add(titleLabel);
      loadingCard.Controls.Add(loadingStatusLabel);
      loadingCard.Controls.Add(loadingBar);
      loadingCard.Controls.Add(verLabel);
      loadingOverlay.Controls.Add(loadingCard);
      loadingOverlay.Resize += (s, e) => CenterLoadingCard();

      Controls.Add(webView);
      Controls.Add(loadingOverlay);
      loadingOverlay.BringToFront();
      CenterLoadingCard();

      Load += async (s, e) => {
        await InitWebViewAsync();
      };

      Resize += (s, e) => {
        if (WindowState == FormWindowState.Normal || WindowState == FormWindowState.Maximized) {
          lastActiveState = WindowState;
        }
      };

      FormClosing += (s, e) => {
        SaveWindowGeometry();
        if (!allowRealClose && !Program.IsExiting && e.CloseReason == CloseReason.UserClosing) {
          e.Cancel = true;
          Hide();
          return;
        }
        CleanupWebView();
      };
    }

    private void CenterLoadingCard() {
      if (loadingOverlay == null || loadingCard == null) return;
      loadingCard.Left = Math.Max(0, (loadingOverlay.ClientSize.Width - loadingCard.Width) / 2);
      loadingCard.Top = Math.Max(0, (loadingOverlay.ClientSize.Height - loadingCard.Height) / 2 - 12);
    }

    private static Bitmap LoadSharpBrandBitmap(string baseDirPath, string iconFilePath, int targetSize) {
      try {
        if (!string.IsNullOrEmpty(baseDirPath)) {
          string pngPath = Path.Combine(baseDirPath, "app", "icon.png");
          if (File.Exists(pngPath)) {
            // 读取字节到内存流，避免锁定磁盘上的 app\icon.png
            byte[] bytes = File.ReadAllBytes(pngPath);
            using (MemoryStream ms = new MemoryStream(bytes))
            using (Image src = Image.FromStream(ms)) {
              Bitmap bmp = new Bitmap(targetSize, targetSize);
              using (Graphics g = Graphics.FromImage(bmp)) {
                g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                g.SmoothingMode = SmoothingMode.HighQuality;
                g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                g.Clear(Color.Transparent);
                g.DrawImage(src, 0, 0, targetSize, targetSize);
              }
              return bmp;
            }
          }
        }
      } catch {}
      try {
        if (!string.IsNullOrEmpty(iconFilePath) && File.Exists(iconFilePath)) {
          using (Icon ic = new Icon(iconFilePath, targetSize, targetSize)) {
            return ic.ToBitmap();
          }
        }
      } catch {}
      return null;
    }

    private void HideLoadingOverlay() {
      initialLoadRevealed = true;
      try {
        if (revealDelayTimer != null) {
          revealDelayTimer.Stop();
          revealDelayTimer.Dispose();
          revealDelayTimer = null;
        }
      } catch {}
      try {
        if (fallbackRevealTimer != null) {
          fallbackRevealTimer.Stop();
          fallbackRevealTimer.Dispose();
          fallbackRevealTimer = null;
        }
      } catch {}
      try {
        if (loadingBar != null) {
          loadingBar.StopAnimation();
        }
      } catch {}
      try {
        if (loadingOverlay != null && !loadingOverlay.IsDisposed) {
          loadingOverlay.Visible = false;
          Controls.Remove(loadingOverlay);
          loadingOverlay.Dispose();
        }
        loadingOverlay = null;
        loadingCard = null;
        loadingStatusLabel = null;
        loadingBar = null;
      } catch {}
      try {
        if (brandBitmap != null) {
          brandBitmap.Dispose();
          brandBitmap = null;
        }
      } catch {}
      try {
        if (webView != null && !webView.IsDisposed) {
          webView.Focus();
        }
      } catch {}
    }

    private async Task InitWebViewAsync() {
      if (webViewInitialized) return;
      webViewInitialized = true;

      // 并行等待 Node.js 后台端口就绪，同时初始化 WebView2 运行环境
      Task<bool> backendTask = Program.WaitForBackendReadyAsync(25000);
      string webViewInitError = null;

      try {
        string userDataDir = Path.Combine(
          Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
          "RelayDesk",
          "WebView2Profile"
        );
        Directory.CreateDirectory(userDataDir);
        CoreWebView2Environment env = await CoreWebView2Environment.CreateAsync(null, userDataDir);
        await webView.EnsureCoreWebView2Async(env);

        // EnsureCoreWebView2Async 创建原生子窗口后，确保品牌加载遮罩仍覆盖在最顶层
        if (loadingOverlay != null && !loadingOverlay.IsDisposed && !initialLoadRevealed) {
          loadingOverlay.BringToFront();
        }

        CoreWebView2 core = webView.CoreWebView2;
        // 安全最小权限配置：关闭宿主 COM 桥接与非必要 WebMessage 通道
        core.Settings.AreHostObjectsAllowed = false;
        core.Settings.IsWebMessageEnabled = false;
        core.Settings.IsStatusBarEnabled = false;
        core.Settings.AreDefaultScriptDialogsEnabled = true;
        core.Settings.AreBrowserAcceleratorKeysEnabled = true;
        core.Settings.IsBuiltInErrorPageEnabled = true;

        core.NavigationStarting += (sender, args) => {
          string uri = args.Uri ?? "";
          if (!Program.IsLocalAppUri(uri)) {
            args.Cancel = true;
            Program.OpenSafeExternalUrl(uri);
          }
        };

        core.NewWindowRequested += (sender, args) => {
          args.Handled = true;
          string uri = args.Uri ?? "";
          if (Program.IsLocalAppUri(uri)) {
            core.Navigate(uri);
          } else {
            Program.OpenSafeExternalUrl(uri);
          }
        };

        core.NavigationCompleted += (sender, args) => {
          if (initialLoadRevealed || IsDisposed) return;
          if (revealDelayTimer == null) {
            revealDelayTimer = new System.Windows.Forms.Timer { Interval = 80 };
            revealDelayTimer.Tick += (ts, te) => {
              HideLoadingOverlay();
            };
            revealDelayTimer.Start();
          }
        };

        if (!backendTask.IsCompleted && loadingStatusLabel != null && !loadingStatusLabel.IsDisposed) {
          loadingStatusLabel.Text = "正在连接本地后台服务，请稍候...";
        }

        bool ready = await backendTask;
        if (!ready) {
          HideLoadingOverlay();
          if (!Program.IsExiting) {
            Program.ShowBackendStartupFailureAndExit();
          }
          return;
        }

        if (!initialLoadRevealed && !IsDisposed) {
          fallbackRevealTimer = new System.Windows.Forms.Timer { Interval = 6000 };
          fallbackRevealTimer.Tick += (ts, te) => {
            HideLoadingOverlay();
          };
          fallbackRevealTimer.Start();
        }

        core.Navigate(appUrl);
      } catch (Exception ex) {
        webViewInitError = ex.Message;
      }

      if (webViewInitError != null) {
        HideLoadingOverlay();
        Program.AppendLog("[WV2] 初始化原生窗口异常: " + webViewInitError);
        bool ready = false;
        try {
          ready = await backendTask;
        } catch {
          ready = false;
        }
        if (!ready) {
          if (!Program.IsExiting) {
            Program.ShowBackendStartupFailureAndExit();
          }
          return;
        }
        MessageBox.Show(
          "初始化独立窗口失败（" + webViewInitError + "），将自动切换至临时隔离窗口打开。",
          "RelayDesk",
          MessageBoxButtons.OK,
          MessageBoxIcon.Warning
        );
        allowRealClose = true;
        Close();
        Program.OpenFallbackClientWindow();
      }
    }

    public void RestoreAndFocus() {
      if (!Visible) {
        Show();
      }
      if (WindowState == FormWindowState.Minimized) {
        WindowState = lastActiveState == FormWindowState.Maximized
          ? FormWindowState.Maximized
          : FormWindowState.Normal;
      }
      BringToFront();
      Activate();
      TopMost = true;
      TopMost = false;
      Focus();
    }

    public void HardReload() {
      try {
        if (webView != null && webView.CoreWebView2 != null) {
          webView.CoreWebView2.CallDevToolsProtocolMethodAsync("Page.reload", "{\"ignoreCache\":true}");
        }
      } catch {
        try { webView.Reload(); } catch {}
      }
    }

    public void ForceCloseAndDispose() {
      allowRealClose = true;
      SaveWindowGeometry();
      CleanupWebView();
      try { Close(); } catch {}
      try { Dispose(); } catch {}
    }

    private void CleanupWebView() {
      HideLoadingOverlay();
      try {
        if (webView != null && !webView.IsDisposed) {
          Controls.Remove(webView);
          webView.Dispose();
        }
      } catch {}
    }

    private void LoadWindowGeometry() {
      try {
        if (!File.Exists(stateFile)) return;
        string raw = File.ReadAllText(stateFile, Encoding.UTF8);
        int x = ParseIntField(raw, "x", int.MinValue);
        int y = ParseIntField(raw, "y", int.MinValue);
        int w = ParseIntField(raw, "w", 1440);
        int h = ParseIntField(raw, "h", 900);
        bool max = raw.IndexOf("\"max\":true", StringComparison.OrdinalIgnoreCase) >= 0;

        if (w >= 960 && w <= 3840 && h >= 620 && h <= 2160) {
          Width = w;
          Height = h;
        }
        if (x != int.MinValue && y != int.MinValue) {
          Rectangle candidate = new Rectangle(x, y, Math.Min(Width, 200), Math.Min(Height, 120));
          bool onScreen = false;
          foreach (Screen scr in Screen.AllScreens) {
            if (scr.WorkingArea.IntersectsWith(candidate)) {
              onScreen = true;
              break;
            }
          }
          if (onScreen) {
            StartPosition = FormStartPosition.Manual;
            Left = x;
            Top = y;
          }
        }
        if (max) {
          WindowState = FormWindowState.Maximized;
          lastActiveState = FormWindowState.Maximized;
        }
      } catch {}
    }

    private void SaveWindowGeometry() {
      try {
        string dir = Path.GetDirectoryName(stateFile);
        if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
        Rectangle b = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
        bool isMax = WindowState == FormWindowState.Maximized;
        string json = string.Format(
          "{{\"x\":{0},\"y\":{1},\"w\":{2},\"h\":{3},\"max\":{4}}}",
          b.X, b.Y, b.Width, b.Height, isMax ? "true" : "false"
        );
        File.WriteAllText(stateFile, json, Encoding.UTF8);
      } catch {}
    }

    private static int ParseIntField(string json, string key, int fallback) {
      Match m = Regex.Match(json ?? "", "\"" + key + "\"\\s*:\\s*(-?\\d+)");
      int v;
      return m.Success && int.TryParse(m.Groups[1].Value, out v) ? v : fallback;
    }
  }
}
