using System;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Threading;

public static class IntranetReleaseSmokeOpenCode
{
    private const string DriverPath = "__AIAUTOTEST_DRIVER_PATH__";
    private const string StagingRoot = "__AIAUTOTEST_STAGING_ROOT__";
    private const string StateRoot = "__AIAUTOTEST_STATE_ROOT__";

    public static int Main(string[] args)
    {
        string nodePath = Environment.GetEnvironmentVariable("AIAUTOTEST_NODE_PATH");
        if (String.IsNullOrWhiteSpace(nodePath) || !File.Exists(nodePath))
        {
            Console.Error.WriteLine("RELEASE_SMOKE_NODE_PATH_INVALID");
            return 70;
        }

        ProcessStartInfo start = new ProcessStartInfo();
        start.FileName = nodePath;
        StringBuilder arguments = new StringBuilder(Quote(DriverPath));
        foreach (string argument in args)
        {
            arguments.Append(' ');
            arguments.Append(Quote(argument));
        }
        start.Arguments = arguments.ToString();
        start.WorkingDirectory = Environment.CurrentDirectory;
        start.UseShellExecute = false;
        start.CreateNoWindow = true;
        start.RedirectStandardInput = true;
        start.RedirectStandardOutput = true;
        start.RedirectStandardError = true;
        start.EnvironmentVariables["AIAUTOTEST_RELEASE_SMOKE_STATE_ROOT"] = StateRoot;
        start.EnvironmentVariables["AIAUTOTEST_RELEASE_SMOKE_STAGING_ROOT"] = StagingRoot;
        start.EnvironmentVariables.Remove("AIAUTOTEST_RELEASE_SMOKE_DEBUG");
        start.EnvironmentVariables.Remove("AIAUTOTEST_RELEASE_SMOKE_SKIP_MCP");

        using (Process child = Process.Start(start))
        {
            Thread input = CopyThread(
                Console.OpenStandardInput(),
                child.StandardInput.BaseStream,
                true
            );
            Thread output = CopyThread(
                child.StandardOutput.BaseStream,
                Console.OpenStandardOutput(),
                false
            );
            Thread error = CopyThread(
                child.StandardError.BaseStream,
                Console.OpenStandardError(),
                false
            );
            child.WaitForExit();
            input.Join();
            output.Join();
            error.Join();
            return child.ExitCode;
        }
    }

    private static Thread CopyThread(Stream source, Stream target, bool closeTarget)
    {
        Thread thread = new Thread(() =>
        {
            try
            {
                source.CopyTo(target);
                target.Flush();
            }
            finally
            {
                if (closeTarget)
                {
                    target.Close();
                }
            }
        });
        thread.IsBackground = true;
        thread.Start();
        return thread;
    }

    private static string Quote(string value)
    {
        if (value.Length > 0 && value.IndexOfAny(new char[] { ' ', '\t', '\n', '\v', '"' }) < 0)
        {
            return value;
        }
        StringBuilder result = new StringBuilder();
        result.Append('"');
        int backslashes = 0;
        foreach (char character in value)
        {
            if (character == '\\')
            {
                backslashes += 1;
                continue;
            }
            if (character == '"')
            {
                result.Append('\\', backslashes * 2 + 1);
                result.Append('"');
                backslashes = 0;
                continue;
            }
            result.Append('\\', backslashes);
            backslashes = 0;
            result.Append(character);
        }
        result.Append('\\', backslashes * 2);
        result.Append('"');
        return result.ToString();
    }
}
