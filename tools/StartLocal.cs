// Source for start-local.exe.
// Build from the project root with:
// C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe /nologo /target:winexe /out:start-local.exe tools\StartLocal.cs
//
// The launcher starts Electron with the same local data/log location as
// start-local.cmd and clears ELECTRON_RUN_AS_NODE, which some Electron-based
// terminals inject.
using System;
using System.Diagnostics;
using System.IO;

class StartLocal
{
    static void Main()
    {
        string directory = AppDomain.CurrentDomain.BaseDirectory.TrimEnd(Path.DirectorySeparatorChar);
        string electron = Path.Combine(directory, @"node_modules\electron\dist\electron.exe");
        string userData = Path.Combine(directory, @".runtime\userdata");
        string logDirectory = Path.Combine(directory, @".runtime\logs");
        string logFile = Path.Combine(logDirectory, "electron.log");

        Directory.CreateDirectory(userData);
        Directory.CreateDirectory(logDirectory);

        string arguments = string.Format(
            "\"{0}\" \"--user-data-dir={1}\" --enable-logging=file \"--log-file={2}\"",
            directory, userData, logFile
        );

        ProcessStartInfo startInfo = new ProcessStartInfo(electron, arguments);
        startInfo.WorkingDirectory = directory;
        startInfo.UseShellExecute = false;
        startInfo.EnvironmentVariables.Remove("ELECTRON_RUN_AS_NODE");
        Process.Start(startInfo);
    }
}
