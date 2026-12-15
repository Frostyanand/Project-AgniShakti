using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

namespace AgniShaktiLauncher
{
    internal static class Win32Job
    {
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
        private static extern IntPtr CreateJobObject(IntPtr lpJobAttributes, string name);

        [DllImport("kernel32.dll")]
        private static extern bool SetInformationJobObject(
            IntPtr job,
            int infoType,
            IntPtr lpJobObjectInfo,
            uint cbJobObjectInfoLength);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);

        private const int JobObjectExtendedLimitInformation = 9;
        private const uint JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE = 0x2000;

        [StructLayout(LayoutKind.Sequential)]
        private struct IO_COUNTERS
        {
            public ulong ReadOperationCount, WriteOperationCount, OtherOperationCount;
            public ulong ReadTransferCount, WriteTransferCount, OtherTransferCount;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct JOBOBJECT_BASIC_LIMIT_INFORMATION
        {
            public long PerProcessUserTimeLimit;
            public long PerJobUserTimeLimit;
            public uint LimitFlags;
            public UIntPtr MinimumWorkingSetSize;
            public UIntPtr MaximumWorkingSetSize;
            public uint ActiveProcessLimit;
            public UIntPtr Affinity;
            public uint PriorityClass;
            public uint SchedulingClass;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct JOBOBJECT_EXTENDED_LIMIT_INFORMATION
        {
            public JOBOBJECT_BASIC_LIMIT_INFORMATION BasicLimitInformation;
            public IO_COUNTERS IoInfo;
            public UIntPtr ProcessMemoryLimit;
            public UIntPtr JobMemoryLimit;
            public UIntPtr PeakProcessMemoryUsed;
            public UIntPtr PeakJobMemoryUsed;
        }

        public static IntPtr CreateKillOnCloseJob()
        {
            IntPtr job = CreateJobObject(IntPtr.Zero, null);
            if (job == IntPtr.Zero) return IntPtr.Zero;

            var info = new JOBOBJECT_EXTENDED_LIMIT_INFORMATION();
            info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;

            int length = Marshal.SizeOf(typeof(JOBOBJECT_EXTENDED_LIMIT_INFORMATION));
            IntPtr ptr = Marshal.AllocHGlobal(length);
            try
            {
                Marshal.StructureToPtr(info, ptr, false);
                SetInformationJobObject(job, JobObjectExtendedLimitInformation, ptr, (uint)length);
            }
            finally
            {
                Marshal.FreeHGlobal(ptr);
            }
            return job;
        }

        public static void Attach(IntPtr job, Process proc)
        {
            if (job == IntPtr.Zero || proc == null) return;
            try { AssignProcessToJobObject(job, proc.Handle); } catch { }
        }
    }

    internal static class Program
    {
        private static readonly object ConsoleLock = new object();
        private static readonly List<Process> RunningProcesses = new List<Process>();
        private static volatile bool IsShuttingDown = false;
        private static IntPtr JobHandle = IntPtr.Zero;

        private static int Main(string[] args)
        {
            Console.OutputEncoding = Encoding.UTF8;
            Console.Title = "AgniShakti - Visual Fire Protection Runtime";

            string rootDir = FindRepoRoot(AppDomain.CurrentDomain.BaseDirectory);
            if (rootDir == null)
            {
                LogSys("ERROR: Could not locate package.json / src\\ai_backend\\ai_service.py.", ConsoleColor.Red);
                PauseExit();
                return 1;
            }

            bool useProd = Array.Exists(args, a => string.Equals(a, "--prod", StringComparison.OrdinalIgnoreCase));

            PrintHeader(rootDir, useProd);

            if (!EnsurePrerequisites(rootDir))
            {
                PauseExit();
                return 1;
            }

            JobHandle = Win32Job.CreateKillOnCloseJob();

            Console.CancelKeyPress += (s, e) =>
            {
                e.Cancel = true;
                ShutdownAll();
                Environment.Exit(0);
            };
            AppDomain.CurrentDomain.ProcessExit += (s, e) => ShutdownAll();

            string aiDir = Path.Combine(rootDir, "src", "ai_backend");
            string pyExe = Path.Combine(aiDir, "venv", "Scripts", "python.exe");

            LogSys("Starting Python AI Inference Service (http://127.0.0.1:8000)...", ConsoleColor.Cyan);
            Process aiProc = StartLoggedProcess(
                pyExe,
                "-m uvicorn ai_service:app --host 127.0.0.1 --port 8000",
                aiDir,
                "AI ",
                ConsoleColor.Cyan
            );

            string webCmd = useProd ? "npm run start" : "npm run dev:next";
            LogSys("Starting Next.js Web Application (http://localhost:3000) [" + (useProd ? "prod" : "dev") + "]...", ConsoleColor.Green);
            Process webProc = StartLoggedProcess(
                "cmd.exe",
                "/c " + webCmd,
                rootDir,
                "WEB",
                ConsoleColor.Gray
            );

            if (aiProc == null || webProc == null)
            {
                LogSys("ERROR: Failed to launch one or more services.", ConsoleColor.Red);
                ShutdownAll();
                PauseExit();
                return 1;
            }

            // Wait asynchronously for both services to bind ports before opening Chrome
            Task.Run(() => WaitAndOpenBrowser());

            LogSys("Capturing combined logs below. Press Ctrl+C or close this window to stop all servers.", ConsoleColor.Yellow);
            Console.WriteLine(new string('-', 76));

            while (!IsShuttingDown)
            {
                if (aiProc.HasExited && !IsShuttingDown)
                {
                    LogSys("AI Backend exited unexpectedly with code " + aiProc.ExitCode, ConsoleColor.Red);
                    break;
                }
                if (webProc.HasExited && !IsShuttingDown)
                {
                    LogSys("Next.js Web App exited unexpectedly with code " + webProc.ExitCode, ConsoleColor.Red);
                    break;
                }
                Thread.Sleep(500);
            }

            ShutdownAll();
            if (!IsShuttingDown) PauseExit();
            return 0;
        }

        private static string FindRepoRoot(string startDir)
        {
            var dir = new DirectoryInfo(startDir);
            while (dir != null)
            {
                bool hasPkg = File.Exists(Path.Combine(dir.FullName, "package.json"));
                bool hasAi = File.Exists(Path.Combine(dir.FullName, "src", "ai_backend", "ai_service.py"));
                if (hasPkg && hasAi) return dir.FullName;
                dir = dir.Parent;
            }
            return null;
        }

        private static bool EnsurePrerequisites(string rootDir)
        {
            string envLocal = Path.Combine(rootDir, ".env.local");
            string envExample = Path.Combine(rootDir, ".env.example");
            if (!File.Exists(envLocal))
            {
                if (File.Exists(envExample))
                {
                    File.Copy(envExample, envLocal);
                    LogSys("Created .env.local from .env.example. Add your Firebase Web & Admin keys, save, then relaunch.", ConsoleColor.Yellow);
                    try { Process.Start("notepad.exe", envLocal); } catch { }
                    return false;
                }
                LogSys("WARNING: .env.local not found.", ConsoleColor.Yellow);
            }

            string nodeModules = Path.Combine(rootDir, "node_modules");
            if (!Directory.Exists(nodeModules))
            {
                LogSys("node_modules not found. Running npm install...", ConsoleColor.Yellow);
                if (RunBlocking("cmd.exe", "/c npm install", rootDir) != 0)
                {
                    LogSys("ERROR: npm install failed. Check Node.js installation.", ConsoleColor.Red);
                    return false;
                }
            }

            string pyExe = Path.Combine(rootDir, "src", "ai_backend", "venv", "Scripts", "python.exe");
            if (!File.Exists(pyExe))
            {
                LogSys("Python venv missing. Creating venv and installing AI dependencies (first time may take a few minutes)...", ConsoleColor.Yellow);
                if (RunBlocking("python", "-m venv src\\ai_backend\\venv", rootDir) != 0 ||
                    RunBlocking(pyExe, "-m pip install -r src\\ai_backend\\requirements.txt", rootDir) != 0)
                {
                    LogSys("ERROR: Python setup failed. Ensure Python 3.10+ is on PATH.", ConsoleColor.Red);
                    return false;
                }
            }

            // Ensure model weights exist if neither local models/active nor fire-smoke_Training has them
            string localModel = Path.Combine(rootDir, "src", "ai_backend", "models", "active", "detector_fp32.pt");
            string trainedModel = Path.Combine(rootDir, "fire-smoke_Training", "deliverables", "active", "detector_fp32.pt");
            if (!File.Exists(localModel) && !File.Exists(trainedModel))
            {
                string dlScript = Path.Combine(rootDir, "scripts", "download_models.py");
                if (File.Exists(dlScript))
                {
                    LogSys("Downloading/preparing AgniShakti fire & smoke weights...", ConsoleColor.Yellow);
                    if (RunBlocking(pyExe, "\"" + dlScript + "\"", rootDir) != 0)
                    {
                        LogSys("ERROR: Model weight download failed. Check AGNI_MODELS_GDRIVE_URL in .env.local.", ConsoleColor.Red);
                        return false;
                    }
                }
            }

            return true;
        }

        private static Process StartLoggedProcess(string fileName, string arguments, string workDir, string tag, ConsoleColor tagColor)
        {
            var psi = new ProcessStartInfo
            {
                FileName = fileName,
                Arguments = arguments,
                WorkingDirectory = workDir,
                UseShellExecute = false,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                CreateNoWindow = true,
            };

            var proc = new Process { StartInfo = psi, EnableRaisingEvents = true };
            proc.OutputDataReceived += (s, e) =>
            {
                if (!string.IsNullOrEmpty(e.Data)) WritePrefixed(tag, tagColor, e.Data, ConsoleColor.White);
            };
            proc.ErrorDataReceived += (s, e) =>
            {
                if (!string.IsNullOrEmpty(e.Data)) WritePrefixed(tag, tagColor, e.Data, ConsoleColor.Gray);
            };

            if (!proc.Start()) return null;

            lock (RunningProcesses) { RunningProcesses.Add(proc); }
            Win32Job.Attach(JobHandle, proc);
            proc.BeginOutputReadLine();
            proc.BeginErrorReadLine();
            return proc;
        }

        private static int RunBlocking(string fileName, string arguments, string workDir)
        {
            var psi = new ProcessStartInfo
            {
                FileName = fileName,
                Arguments = arguments,
                WorkingDirectory = workDir,
                UseShellExecute = false,
            };
            using (var proc = Process.Start(psi))
            {
                if (proc == null) return 1;
                proc.WaitForExit();
                return proc.ExitCode;
            }
        }

        private static void WaitAndOpenBrowser()
        {
            bool webReady = false;
            for (int i = 0; i < 90 && !IsShuttingDown; i++)
            {
                webReady = IsPortOpen("127.0.0.1", 3000);
                if (webReady) break;
                Thread.Sleep(500);
            }

            if (webReady && !IsShuttingDown)
            {
                Thread.Sleep(600);
                LogSys("Opening Chrome at http://localhost:3000 ...", ConsoleColor.Green);
                try
                {
                    Process.Start(new ProcessStartInfo("chrome.exe", "http://localhost:3000") { UseShellExecute = true });
                }
                catch
                {
                    try
                    {
                        Process.Start(new ProcessStartInfo("http://localhost:3000") { UseShellExecute = true });
                    }
                    catch { }
                }
            }
        }

        private static bool IsPortOpen(string host, int port)
        {
            try
            {
                using (var client = new TcpClient())
                {
                    var res = client.BeginConnect(host, port, null, null);
                    bool ok = res.AsyncWaitHandle.WaitOne(TimeSpan.FromMilliseconds(250));
                    if (!ok) return false;
                    client.EndConnect(res);
                    return true;
                }
            }
            catch
            {
                return false;
            }
        }

        private static void ShutdownAll()
        {
            if (IsShuttingDown) return;
            IsShuttingDown = true;
            LogSys("Shutting down AgniShakti services...", ConsoleColor.Yellow);

            lock (RunningProcesses)
            {
                foreach (var p in RunningProcesses)
                {
                    try
                    {
                        if (!p.HasExited)
                        {
                            var killer = Process.Start(new ProcessStartInfo("taskkill", "/PID " + p.Id + " /T /F")
                            {
                                CreateNoWindow = true,
                                UseShellExecute = false,
                            });
                            if (killer != null) killer.WaitForExit(3000);
                        }
                    }
                    catch { }
                }
            }
        }

        private static void PrintHeader(string rootDir, bool useProd)
        {
            Console.WriteLine(new string('=', 76));
            Console.WriteLine("  AGNISHAKTI // VISUAL FIRE PROTECTION RUNTIME");
            Console.WriteLine("  Workspace : " + rootDir);
            Console.WriteLine("  Web Mode  : " + (useProd ? "Production (npm run start)" : "Local Dev (npm run dev)"));
            Console.WriteLine(new string('=', 76));
        }

        private static void LogSys(string msg, ConsoleColor color)
        {
            WritePrefixed("SYS", color, msg, color);
        }

        private static void WritePrefixed(string tag, ConsoleColor tagColor, string message, ConsoleColor msgColor)
        {
            string ts = DateTime.Now.ToString("HH:mm:ss");
            lock (ConsoleLock)
            {
                Console.ForegroundColor = ConsoleColor.DarkGray;
                Console.Write("[" + ts + "] ");
                Console.ForegroundColor = tagColor;
                Console.Write("[" + tag + "] ");
                Console.ForegroundColor = msgColor;
                Console.WriteLine(message);
                Console.ResetColor();
            }
        }

        private static void PauseExit()
        {
            Console.WriteLine("\nPress any key to exit...");
            try { Console.ReadKey(true); } catch { }
        }
    }
}
