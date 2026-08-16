using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading;

namespace IntranetScriptCore
{
    internal static class WindowsJobRunner
    {
        private const int ExitArgumentsInvalid = 240;
        private const int ExitPreludeInvalid = 241;
        private const int ExitParentInvalid = 242;
        private const int ExitReadyWriteFailed = 243;
        private const int ExitCommitInvalid = 244;
        private const int ExitJobSetupFailed = 245;
        private const int ExitTargetCreateFailed = 246;
        private const int ExitTargetResumeFailed = 247;
        private const int ExitTargetWaitFailed = 248;
        private const int ExitJobDrainFailed = 249;
        private const int ExitInternalFailure = 250;

        private const uint CreateSuspended = 0x00000004;
        private const uint CreateNoWindow = 0x08000000;
        private const uint CreateUnicodeEnvironment = 0x00000400;
        private const uint ExtendedStartupInfoPresent = 0x00080000;
        private const uint HandleFlagInherit = 0x00000001;
        private const uint JobObjectLimitKillOnJobClose = 0x00002000;
        private const int JobObjectBasicAccountingInformationClass = 1;
        private const int JobObjectExtendedLimitInformationClass = 9;
        private const int MaxArguments = 1024;
        private const int MaxEnvironmentEntries = 1024;
        private const int MaxPayloadBytes = 1024 * 1024;
        private const int MaxStringBytes = 256 * 1024;
        private const int MaxWindowsCommandLineChars = 32767;
        private const int MaxWindowsEnvironmentChars = 32767;
        private const uint ProcessQueryLimitedInformation = 0x1000;
        private const uint ProcessSynchronize = 0x00100000;
        private const uint ProcThreadAttributeHandleList = 0x00020002;
        private const uint ProcThreadAttributeJobList = 0x0002000D;
        private const uint ResumeThreadFailure = 0xFFFFFFFF;
        private const int StdErrorHandle = -12;
        private const int StdInputHandle = -10;
        private const int StdOutputHandle = -11;
        private const uint StillActive = 259;
        private const uint Th32csSnapProcess = 0x00000002;
        private const uint WaitFailed = 0xFFFFFFFF;
        private const uint WaitObject0 = 0x00000000;
        private const uint WaitTimeout = 0x00000102;
        private const int JobDrainTimeoutMilliseconds = 5000;

        private static readonly byte[] PreludeMagic = Encoding.ASCII.GetBytes("INTRAJOBPRELUDE1");
        private static readonly UTF8Encoding StrictUtf8 = new UTF8Encoding(false, true);

        public static int Main(string[] args)
        {
            if (args == null || args.Length != 0)
            {
                return ExitArgumentsInvalid;
            }

            IntPtr parentHandle = IntPtr.Zero;
            IntPtr jobHandle = IntPtr.Zero;
            IntPtr processHandle = IntPtr.Zero;
            IntPtr threadHandle = IntPtr.Zero;
            IntPtr attributeList = IntPtr.Zero;
            IntPtr jobAttribute = IntPtr.Zero;
            IntPtr handleAttribute = IntPtr.Zero;
            IntPtr environmentBlock = IntPtr.Zero;
            StandardHandleState standardHandles = null;
            bool targetCreated = false;
            bool targetResumed = false;
            bool jobDrained = false;

            try
            {
                Prelude prelude;
                try
                {
                    prelude = ReadPrelude(GetStdHandle(StdInputHandle));
                }
                catch
                {
                    return ExitPreludeInvalid;
                }

                try
                {
                    parentHandle = OpenValidatedParentHandle();
                }
                catch
                {
                    return ExitParentInvalid;
                }

                try
                {
                    jobHandle = CreateKillOnCloseJob();
                }
                catch
                {
                    return ExitJobSetupFailed;
                }

                if (!WriteExact(
                    GetStdHandle(StdErrorHandle),
                    Encoding.ASCII.GetBytes("INTRAJOBREADY1 " + prelude.PreludeDigestHex + "\n")))
                {
                    return ExitReadyWriteFailed;
                }

                byte[] expectedCommit = Encoding.ASCII.GetBytes(
                    "INTRAJOBCOMMIT1 " + prelude.PreludeDigestHex + "\n");
                byte[] observedCommit;
                try
                {
                    observedCommit = ReadExact(GetStdHandle(StdInputHandle), expectedCommit.Length);
                }
                catch
                {
                    return ExitCommitInvalid;
                }
                if (!FixedTimeEquals(expectedCommit, observedCommit) || !ParentIsAlive(parentHandle))
                {
                    return ExitCommitInvalid;
                }

                try
                {
                    standardHandles = PrepareStandardHandles();
                    environmentBlock = BuildEnvironmentBlock(prelude.Environment);
                    attributeList = CreateAttributeList(
                        jobHandle,
                        standardHandles,
                        out jobAttribute,
                        out handleAttribute);
                    ProcessInformation processInformation;
                    StartupInfoEx startupInfo = new StartupInfoEx();
                    startupInfo.StartupInfo.cb = Marshal.SizeOf(typeof(StartupInfoEx));
                    startupInfo.StartupInfo.dwFlags = 0x00000100;
                    startupInfo.StartupInfo.hStdInput = standardHandles.Input;
                    startupInfo.StartupInfo.hStdOutput = standardHandles.Output;
                    startupInfo.StartupInfo.hStdError = standardHandles.Error;
                    startupInfo.lpAttributeList = attributeList;
                    string commandLine = BuildCommandLine(prelude.Command, prelude.Arguments);
                    if (!CreateProcessW(
                        prelude.Command,
                        new StringBuilder(commandLine),
                        IntPtr.Zero,
                        IntPtr.Zero,
                        true,
                        CreateSuspended | CreateNoWindow | CreateUnicodeEnvironment | ExtendedStartupInfoPresent,
                        environmentBlock,
                        prelude.WorkingDirectory,
                        ref startupInfo,
                        out processInformation))
                    {
                        return ExitTargetCreateFailed;
                    }
                    targetCreated = true;
                    processHandle = processInformation.hProcess;
                    threadHandle = processInformation.hThread;
                }
                catch
                {
                    return ExitTargetCreateFailed;
                }
                finally
                {
                    if (standardHandles != null)
                    {
                        standardHandles.ClearInheritanceRequired();
                    }
                    if (environmentBlock != IntPtr.Zero)
                    {
                        Marshal.FreeHGlobal(environmentBlock);
                        environmentBlock = IntPtr.Zero;
                    }
                    DestroyAttributeList(ref attributeList, ref jobAttribute, ref handleAttribute);
                }

                bool inExpectedJob;
                JobObjectBasicAccountingInformation accounting;
                if (
                    !IsProcessInJob(processHandle, jobHandle, out inExpectedJob)
                    || !inExpectedJob
                    || !TryReadJobAccounting(jobHandle, out accounting)
                    || accounting.ActiveProcesses != 1
                    || !ParentIsAlive(parentHandle)
                )
                {
                    return ExitTargetCreateFailed;
                }

                if (ResumeThread(threadHandle) == ResumeThreadFailure)
                {
                    return ExitTargetResumeFailed;
                }
                targetResumed = true;
                if (!CloseHandle(threadHandle))
                {
                    return ExitTargetResumeFailed;
                }
                threadHandle = IntPtr.Zero;

                IntPtr[] waitHandles = new IntPtr[] { parentHandle, processHandle };
                uint waitResult = WaitForMultipleObjects(2, waitHandles, false, 0xFFFFFFFF);
                if (waitResult == WaitObject0)
                {
                    return ExitParentInvalid;
                }
                if (waitResult != WaitObject0 + 1)
                {
                    return ExitTargetWaitFailed;
                }

                uint targetExitCode;
                if (!GetExitCodeProcess(processHandle, out targetExitCode) || targetExitCode == StillActive)
                {
                    return ExitTargetWaitFailed;
                }
                if (!CloseHandle(processHandle))
                {
                    return ExitTargetWaitFailed;
                }
                processHandle = IntPtr.Zero;

                if (!TerminateJobObject(jobHandle, ExitJobDrainFailed) || !WaitForJobDrain(jobHandle))
                {
                    return ExitJobDrainFailed;
                }
                jobDrained = true;
                if (!CloseHandle(jobHandle))
                {
                    return ExitJobDrainFailed;
                }
                jobHandle = IntPtr.Zero;
                return unchecked((int)targetExitCode);
            }
            catch
            {
                return ExitInternalFailure;
            }
            finally
            {
                DestroyAttributeList(ref attributeList, ref jobAttribute, ref handleAttribute);
                if (environmentBlock != IntPtr.Zero)
                {
                    Marshal.FreeHGlobal(environmentBlock);
                }
                if (threadHandle != IntPtr.Zero)
                {
                    CloseHandle(threadHandle);
                }
                if (processHandle != IntPtr.Zero)
                {
                    if (targetCreated && !targetResumed)
                    {
                        TerminateProcess(processHandle, ExitInternalFailure);
                    }
                    CloseHandle(processHandle);
                }
                if (jobHandle != IntPtr.Zero)
                {
                    if (!jobDrained)
                    {
                        TerminateJobObject(jobHandle, ExitInternalFailure);
                        WaitForJobDrain(jobHandle);
                    }
                    CloseHandle(jobHandle);
                }
                if (parentHandle != IntPtr.Zero)
                {
                    CloseHandle(parentHandle);
                }
                if (standardHandles != null)
                {
                    standardHandles.ClearInheritanceBestEffort();
                }
            }
        }

        private static Prelude ReadPrelude(IntPtr inputHandle)
        {
            if (!IsUsableHandle(inputHandle))
            {
                throw new InvalidDataException();
            }
            byte[] header = ReadExact(inputHandle, 56);
            for (int index = 0; index < PreludeMagic.Length; index++)
            {
                if (header[index] != PreludeMagic[index])
                {
                    throw new InvalidDataException();
                }
            }
            uint version = ReadUInt32(header, 16);
            uint payloadLength = ReadUInt32(header, 20);
            if (version != 1 || payloadLength > MaxPayloadBytes)
            {
                throw new InvalidDataException();
            }
            byte[] payload = ReadExact(inputHandle, checked((int)payloadLength));
            byte[] expectedPayloadDigest = new byte[32];
            Buffer.BlockCopy(header, 24, expectedPayloadDigest, 0, 32);
            byte[] actualPayloadDigest;
            using (SHA256 sha256 = SHA256.Create())
            {
                actualPayloadDigest = sha256.ComputeHash(payload);
            }
            if (!FixedTimeEquals(expectedPayloadDigest, actualPayloadDigest))
            {
                throw new InvalidDataException();
            }

            byte[] completePrelude = new byte[header.Length + payload.Length];
            Buffer.BlockCopy(header, 0, completePrelude, 0, header.Length);
            Buffer.BlockCopy(payload, 0, completePrelude, header.Length, payload.Length);
            string preludeDigestHex;
            using (SHA256 sha256 = SHA256.Create())
            {
                preludeDigestHex = ToLowerHex(sha256.ComputeHash(completePrelude));
            }

            PayloadReader reader = new PayloadReader(payload);
            string command = reader.ReadString();
            string workingDirectory = reader.ReadString();
            if (!IsCanonicalAbsolutePath(command) || !IsCanonicalAbsolutePath(workingDirectory))
            {
                throw new InvalidDataException();
            }
            uint argumentCount = reader.ReadUInt32();
            if (argumentCount > MaxArguments)
            {
                throw new InvalidDataException();
            }
            List<string> arguments = new List<string>();
            for (uint index = 0; index < argumentCount; index++)
            {
                arguments.Add(reader.ReadString());
            }
            uint environmentCount = reader.ReadUInt32();
            if (environmentCount > MaxEnvironmentEntries)
            {
                throw new InvalidDataException();
            }
            List<EnvironmentEntry> environment = new List<EnvironmentEntry>();
            string previousSortKey = null;
            for (uint index = 0; index < environmentCount; index++)
            {
                string key = reader.ReadString();
                string value = reader.ReadString();
                if (!IsCanonicalEnvironmentKey(key))
                {
                    throw new InvalidDataException();
                }
                string sortKey = key.ToUpperInvariant();
                if (previousSortKey != null && String.CompareOrdinal(previousSortKey, sortKey) >= 0)
                {
                    throw new InvalidDataException();
                }
                previousSortKey = sortKey;
                environment.Add(new EnvironmentEntry(key, value));
            }
            if (!reader.AtEnd)
            {
                throw new InvalidDataException();
            }
            return new Prelude(
                command,
                workingDirectory,
                arguments.ToArray(),
                environment.ToArray(),
                preludeDigestHex);
        }

        private static IntPtr OpenValidatedParentHandle()
        {
            uint currentProcessId = GetCurrentProcessId();
            uint parentProcessId = FindParentProcessId(currentProcessId);
            if (parentProcessId == 0 || parentProcessId == currentProcessId)
            {
                throw new InvalidOperationException();
            }
            IntPtr parentHandle = OpenProcess(
                ProcessSynchronize | ProcessQueryLimitedInformation,
                false,
                parentProcessId);
            if (!IsUsableHandle(parentHandle))
            {
                throw new InvalidOperationException();
            }
            try
            {
                FileTime parentCreation;
                FileTime parentExit;
                FileTime parentKernel;
                FileTime parentUser;
                FileTime currentCreation;
                FileTime currentExit;
                FileTime currentKernel;
                FileTime currentUser;
                uint parentExitCode;
                if (
                    !GetProcessTimes(parentHandle, out parentCreation, out parentExit, out parentKernel, out parentUser)
                    || !GetProcessTimes(GetCurrentProcess(), out currentCreation, out currentExit, out currentKernel, out currentUser)
                    || ToUInt64(parentCreation) >= ToUInt64(currentCreation)
                    || WaitForSingleObject(parentHandle, 0) != WaitTimeout
                    || !GetExitCodeProcess(parentHandle, out parentExitCode)
                    || parentExitCode != StillActive
                )
                {
                    throw new InvalidOperationException();
                }
                return parentHandle;
            }
            catch
            {
                CloseHandle(parentHandle);
                throw;
            }
        }

        private static uint FindParentProcessId(uint currentProcessId)
        {
            IntPtr snapshot = CreateToolhelp32Snapshot(Th32csSnapProcess, 0);
            if (snapshot == new IntPtr(-1))
            {
                throw new InvalidOperationException();
            }
            try
            {
                ProcessEntry32 entry = new ProcessEntry32();
                entry.dwSize = (uint)Marshal.SizeOf(typeof(ProcessEntry32));
                if (!Process32First(snapshot, ref entry))
                {
                    throw new InvalidOperationException();
                }
                do
                {
                    if (entry.th32ProcessID == currentProcessId)
                    {
                        return entry.th32ParentProcessID;
                    }
                    entry.dwSize = (uint)Marshal.SizeOf(typeof(ProcessEntry32));
                }
                while (Process32Next(snapshot, ref entry));
                throw new InvalidOperationException();
            }
            finally
            {
                CloseHandle(snapshot);
            }
        }

        private static IntPtr CreateKillOnCloseJob()
        {
            IntPtr jobHandle = CreateJobObject(IntPtr.Zero, null);
            if (!IsUsableHandle(jobHandle))
            {
                throw new InvalidOperationException();
            }
            JobObjectExtendedLimitInformation limits = new JobObjectExtendedLimitInformation();
            limits.BasicLimitInformation.LimitFlags = JobObjectLimitKillOnJobClose;
            int size = Marshal.SizeOf(typeof(JobObjectExtendedLimitInformation));
            IntPtr pointer = Marshal.AllocHGlobal(size);
            try
            {
                Marshal.StructureToPtr(limits, pointer, false);
                if (!SetInformationJobObject(jobHandle, JobObjectExtendedLimitInformationClass, pointer, (uint)size))
                {
                    throw new InvalidOperationException();
                }
                return jobHandle;
            }
            catch
            {
                CloseHandle(jobHandle);
                throw;
            }
            finally
            {
                Marshal.FreeHGlobal(pointer);
            }
        }

        private static StandardHandleState PrepareStandardHandles()
        {
            IntPtr input = GetStdHandle(StdInputHandle);
            IntPtr output = GetStdHandle(StdOutputHandle);
            IntPtr error = GetStdHandle(StdErrorHandle);
            if (!IsUsableHandle(input) || !IsUsableHandle(output) || !IsUsableHandle(error))
            {
                throw new InvalidOperationException();
            }
            StandardHandleState state = new StandardHandleState(input, output, error);
            state.EnableInheritance();
            return state;
        }

        private static IntPtr CreateAttributeList(
            IntPtr jobHandle,
            StandardHandleState standardHandles,
            out IntPtr jobAttribute,
            out IntPtr handleAttribute)
        {
            jobAttribute = IntPtr.Zero;
            handleAttribute = IntPtr.Zero;
            IntPtr size = IntPtr.Zero;
            InitializeProcThreadAttributeList(IntPtr.Zero, 2, 0, ref size);
            if (size == IntPtr.Zero)
            {
                throw new InvalidOperationException();
            }
            IntPtr attributeList = Marshal.AllocHGlobal(size);
            if (!InitializeProcThreadAttributeList(attributeList, 2, 0, ref size))
            {
                Marshal.FreeHGlobal(attributeList);
                throw new InvalidOperationException();
            }
            try
            {
                jobAttribute = Marshal.AllocHGlobal(IntPtr.Size);
                Marshal.WriteIntPtr(jobAttribute, jobHandle);
                if (!UpdateProcThreadAttribute(
                    attributeList,
                    0,
                    new IntPtr(ProcThreadAttributeJobList),
                    jobAttribute,
                    new IntPtr(IntPtr.Size),
                    IntPtr.Zero,
                    IntPtr.Zero))
                {
                    throw new InvalidOperationException();
                }

                IntPtr[] handles = new IntPtr[]
                {
                    standardHandles.Input,
                    standardHandles.Output,
                    standardHandles.Error
                };
                handleAttribute = Marshal.AllocHGlobal(IntPtr.Size * handles.Length);
                for (int index = 0; index < handles.Length; index++)
                {
                    Marshal.WriteIntPtr(handleAttribute, index * IntPtr.Size, handles[index]);
                }
                if (!UpdateProcThreadAttribute(
                    attributeList,
                    0,
                    new IntPtr(ProcThreadAttributeHandleList),
                    handleAttribute,
                    new IntPtr(IntPtr.Size * handles.Length),
                    IntPtr.Zero,
                    IntPtr.Zero))
                {
                    throw new InvalidOperationException();
                }
                return attributeList;
            }
            catch
            {
                DestroyAttributeList(ref attributeList, ref jobAttribute, ref handleAttribute);
                throw;
            }
        }

        private static void DestroyAttributeList(
            ref IntPtr attributeList,
            ref IntPtr jobAttribute,
            ref IntPtr handleAttribute)
        {
            if (attributeList != IntPtr.Zero)
            {
                DeleteProcThreadAttributeList(attributeList);
                Marshal.FreeHGlobal(attributeList);
                attributeList = IntPtr.Zero;
            }
            if (jobAttribute != IntPtr.Zero)
            {
                Marshal.FreeHGlobal(jobAttribute);
                jobAttribute = IntPtr.Zero;
            }
            if (handleAttribute != IntPtr.Zero)
            {
                Marshal.FreeHGlobal(handleAttribute);
                handleAttribute = IntPtr.Zero;
            }
        }

        private static IntPtr BuildEnvironmentBlock(EnvironmentEntry[] entries)
        {
            StringBuilder block = new StringBuilder();
            for (int index = 0; index < entries.Length; index++)
            {
                block.Append(entries[index].Key);
                block.Append('=');
                block.Append(entries[index].Value);
                block.Append('\0');
            }
            block.Append('\0');
            if (block.Length > MaxWindowsEnvironmentChars)
            {
                throw new InvalidDataException();
            }
            return Marshal.StringToHGlobalUni(block.ToString());
        }

        private static string BuildCommandLine(string command, string[] arguments)
        {
            StringBuilder result = new StringBuilder();
            AppendQuotedArgument(result, command);
            for (int index = 0; index < arguments.Length; index++)
            {
                result.Append(' ');
                AppendQuotedArgument(result, arguments[index]);
            }
            if (result.Length + 1 > MaxWindowsCommandLineChars)
            {
                throw new InvalidDataException();
            }
            return result.ToString();
        }

        private static void AppendQuotedArgument(StringBuilder target, string value)
        {
            bool needsQuotes = value.Length == 0;
            for (int index = 0; index < value.Length && !needsQuotes; index++)
            {
                char character = value[index];
                needsQuotes = character == ' ' || character == '\t' || character == '"';
            }
            if (!needsQuotes)
            {
                target.Append(value);
                return;
            }

            target.Append('"');
            int backslashes = 0;
            for (int index = 0; index < value.Length; index++)
            {
                char character = value[index];
                if (character == '\\')
                {
                    backslashes++;
                    continue;
                }
                if (character == '"')
                {
                    target.Append('\\', (backslashes * 2) + 1);
                    target.Append('"');
                    backslashes = 0;
                    continue;
                }
                if (backslashes > 0)
                {
                    target.Append('\\', backslashes);
                    backslashes = 0;
                }
                target.Append(character);
            }
            if (backslashes > 0)
            {
                target.Append('\\', backslashes * 2);
            }
            target.Append('"');
        }

        private static bool ParentIsAlive(IntPtr parentHandle)
        {
            uint exitCode;
            return WaitForSingleObject(parentHandle, 0) == WaitTimeout
                && GetExitCodeProcess(parentHandle, out exitCode)
                && exitCode == StillActive;
        }

        private static bool WaitForJobDrain(IntPtr jobHandle)
        {
            Stopwatch timer = Stopwatch.StartNew();
            while (timer.ElapsedMilliseconds <= JobDrainTimeoutMilliseconds)
            {
                JobObjectBasicAccountingInformation accounting;
                if (!TryReadJobAccounting(jobHandle, out accounting))
                {
                    return false;
                }
                if (accounting.ActiveProcesses == 0)
                {
                    return true;
                }
                Thread.Sleep(10);
            }
            return false;
        }

        private static bool TryReadJobAccounting(
            IntPtr jobHandle,
            out JobObjectBasicAccountingInformation accounting)
        {
            int size = Marshal.SizeOf(typeof(JobObjectBasicAccountingInformation));
            IntPtr pointer = Marshal.AllocHGlobal(size);
            try
            {
                uint returnedLength;
                if (!QueryInformationJobObject(
                    jobHandle,
                    JobObjectBasicAccountingInformationClass,
                    pointer,
                    (uint)size,
                    out returnedLength)
                    || returnedLength < size)
                {
                    accounting = new JobObjectBasicAccountingInformation();
                    return false;
                }
                accounting = (JobObjectBasicAccountingInformation)Marshal.PtrToStructure(
                    pointer,
                    typeof(JobObjectBasicAccountingInformation));
                return true;
            }
            finally
            {
                Marshal.FreeHGlobal(pointer);
            }
        }

        private static byte[] ReadExact(IntPtr handle, int size)
        {
            byte[] buffer = new byte[size];
            byte[] segment = new byte[Math.Min(Math.Max(size, 1), 4096)];
            int offset = 0;
            while (offset < size)
            {
                int requested = Math.Min(segment.Length, size - offset);
                uint bytesRead;
                if (!ReadFile(handle, segment, (uint)requested, out bytesRead, IntPtr.Zero))
                {
                    throw new EndOfStreamException();
                }
                if (bytesRead == 0)
                {
                    throw new EndOfStreamException();
                }
                Buffer.BlockCopy(segment, 0, buffer, offset, checked((int)bytesRead));
                offset += checked((int)bytesRead);
            }
            return buffer;
        }

        private static bool WriteExact(IntPtr handle, byte[] bytes)
        {
            int offset = 0;
            while (offset < bytes.Length)
            {
                byte[] segment;
                if (offset == 0)
                {
                    segment = bytes;
                }
                else
                {
                    segment = new byte[bytes.Length - offset];
                    Buffer.BlockCopy(bytes, offset, segment, 0, segment.Length);
                }
                uint written;
                if (!WriteFile(handle, segment, (uint)segment.Length, out written, IntPtr.Zero) || written == 0)
                {
                    return false;
                }
                offset += checked((int)written);
            }
            return true;
        }

        private static uint ReadUInt32(byte[] bytes, int offset)
        {
            if (offset < 0 || offset + 4 > bytes.Length)
            {
                throw new InvalidDataException();
            }
            return (uint)(bytes[offset]
                | (bytes[offset + 1] << 8)
                | (bytes[offset + 2] << 16)
                | (bytes[offset + 3] << 24));
        }

        private static bool FixedTimeEquals(byte[] left, byte[] right)
        {
            if (left == null || right == null || left.Length != right.Length)
            {
                return false;
            }
            int difference = 0;
            for (int index = 0; index < left.Length; index++)
            {
                difference |= left[index] ^ right[index];
            }
            return difference == 0;
        }

        private static string ToLowerHex(byte[] bytes)
        {
            StringBuilder result = new StringBuilder(bytes.Length * 2);
            for (int index = 0; index < bytes.Length; index++)
            {
                result.Append(bytes[index].ToString("x2"));
            }
            return result.ToString();
        }

        private static bool IsCanonicalEnvironmentKey(string value)
        {
            if (String.IsNullOrEmpty(value))
            {
                return false;
            }
            for (int index = 0; index < value.Length; index++)
            {
                char character = value[index];
                bool allowed = (character >= 'A' && character <= 'Z')
                    || (character >= 'a' && character <= 'z')
                    || (index > 0 && character >= '0' && character <= '9')
                    || character == '_'
                    || (index > 0 && (character == '(' || character == ')' || character == '-' || character == '.'));
                if (!allowed)
                {
                    return false;
                }
            }
            return true;
        }

        private static bool IsCanonicalAbsolutePath(string value)
        {
            if (String.IsNullOrEmpty(value) || !Path.IsPathRooted(value))
            {
                return false;
            }
            try
            {
                return String.Equals(Path.GetFullPath(value), value, StringComparison.OrdinalIgnoreCase);
            }
            catch
            {
                return false;
            }
        }

        private static bool IsUsableHandle(IntPtr handle)
        {
            return handle != IntPtr.Zero && handle != new IntPtr(-1);
        }

        private static ulong ToUInt64(FileTime value)
        {
            return ((ulong)value.dwHighDateTime << 32) | value.dwLowDateTime;
        }

        private sealed class Prelude
        {
            public Prelude(
                string command,
                string workingDirectory,
                string[] arguments,
                EnvironmentEntry[] environment,
                string preludeDigestHex)
            {
                Command = command;
                WorkingDirectory = workingDirectory;
                Arguments = arguments;
                Environment = environment;
                PreludeDigestHex = preludeDigestHex;
            }

            public string Command { get; private set; }
            public string WorkingDirectory { get; private set; }
            public string[] Arguments { get; private set; }
            public EnvironmentEntry[] Environment { get; private set; }
            public string PreludeDigestHex { get; private set; }
        }

        private sealed class EnvironmentEntry
        {
            public EnvironmentEntry(string key, string value)
            {
                Key = key;
                Value = value;
            }

            public string Key { get; private set; }
            public string Value { get; private set; }
        }

        private sealed class PayloadReader
        {
            private readonly byte[] bytes;
            private int offset;

            public PayloadReader(byte[] bytes)
            {
                this.bytes = bytes;
            }

            public bool AtEnd
            {
                get { return offset == bytes.Length; }
            }

            public uint ReadUInt32()
            {
                uint result = WindowsJobRunner.ReadUInt32(bytes, offset);
                offset += 4;
                return result;
            }

            public string ReadString()
            {
                uint length = ReadUInt32();
                if (length > MaxStringBytes || length > bytes.Length - offset)
                {
                    throw new InvalidDataException();
                }
                string result = StrictUtf8.GetString(bytes, offset, checked((int)length));
                offset += checked((int)length);
                if (result.IndexOf('\0') >= 0)
                {
                    throw new InvalidDataException();
                }
                return result;
            }
        }

        private sealed class StandardHandleState
        {
            public StandardHandleState(IntPtr input, IntPtr output, IntPtr error)
            {
                Input = input;
                Output = output;
                Error = error;
            }

            public IntPtr Input { get; private set; }
            public IntPtr Output { get; private set; }
            public IntPtr Error { get; private set; }

            public void EnableInheritance()
            {
                if (
                    !SetHandleInformation(Input, HandleFlagInherit, HandleFlagInherit)
                    || !SetHandleInformation(Output, HandleFlagInherit, HandleFlagInherit)
                    || !SetHandleInformation(Error, HandleFlagInherit, HandleFlagInherit)
                )
                {
                    ClearInheritanceBestEffort();
                    throw new InvalidOperationException();
                }
            }

            public void ClearInheritanceRequired()
            {
                if (
                    !SetHandleInformation(Input, HandleFlagInherit, 0)
                    || !SetHandleInformation(Output, HandleFlagInherit, 0)
                    || !SetHandleInformation(Error, HandleFlagInherit, 0)
                )
                {
                    ClearInheritanceBestEffort();
                    throw new InvalidOperationException();
                }
            }

            public void ClearInheritanceBestEffort()
            {
                SetHandleInformation(Input, HandleFlagInherit, 0);
                SetHandleInformation(Output, HandleFlagInherit, 0);
                SetHandleInformation(Error, HandleFlagInherit, 0);
            }
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct FileTime
        {
            public uint dwLowDateTime;
            public uint dwHighDateTime;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct IoCounters
        {
            public ulong ReadOperationCount;
            public ulong WriteOperationCount;
            public ulong OtherOperationCount;
            public ulong ReadTransferCount;
            public ulong WriteTransferCount;
            public ulong OtherTransferCount;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct JobObjectBasicAccountingInformation
        {
            public long TotalUserTime;
            public long TotalKernelTime;
            public long ThisPeriodTotalUserTime;
            public long ThisPeriodTotalKernelTime;
            public uint TotalPageFaultCount;
            public uint TotalProcesses;
            public uint ActiveProcesses;
            public uint TotalTerminatedProcesses;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct JobObjectBasicLimitInformation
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
        private struct JobObjectExtendedLimitInformation
        {
            public JobObjectBasicLimitInformation BasicLimitInformation;
            public IoCounters IoInfo;
            public UIntPtr ProcessMemoryLimit;
            public UIntPtr JobMemoryLimit;
            public UIntPtr PeakProcessMemoryUsed;
            public UIntPtr PeakJobMemoryUsed;
        }

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        private struct ProcessEntry32
        {
            public uint dwSize;
            public uint cntUsage;
            public uint th32ProcessID;
            public UIntPtr th32DefaultHeapID;
            public uint th32ModuleID;
            public uint cntThreads;
            public uint th32ParentProcessID;
            public int pcPriClassBase;
            public uint dwFlags;

            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)]
            public string szExeFile;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct ProcessInformation
        {
            public IntPtr hProcess;
            public IntPtr hThread;
            public uint dwProcessId;
            public uint dwThreadId;
        }

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        private struct StartupInfo
        {
            public int cb;
            public string lpReserved;
            public string lpDesktop;
            public string lpTitle;
            public uint dwX;
            public uint dwY;
            public uint dwXSize;
            public uint dwYSize;
            public uint dwXCountChars;
            public uint dwYCountChars;
            public uint dwFillAttribute;
            public uint dwFlags;
            public short wShowWindow;
            public short cbReserved2;
            public IntPtr lpReserved2;
            public IntPtr hStdInput;
            public IntPtr hStdOutput;
            public IntPtr hStdError;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct StartupInfoEx
        {
            public StartupInfo StartupInfo;
            public IntPtr lpAttributeList;
        }

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool CloseHandle(IntPtr handle);

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern bool CreateProcessW(
            string applicationName,
            StringBuilder commandLine,
            IntPtr processAttributes,
            IntPtr threadAttributes,
            bool inheritHandles,
            uint creationFlags,
            IntPtr environment,
            string currentDirectory,
            [In] ref StartupInfoEx startupInfo,
            out ProcessInformation processInformation);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern IntPtr CreateJobObject(IntPtr jobAttributes, string name);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern IntPtr CreateToolhelp32Snapshot(uint flags, uint processId);

        [DllImport("kernel32.dll")]
        private static extern void DeleteProcThreadAttributeList(IntPtr attributeList);

        [DllImport("kernel32.dll")]
        private static extern IntPtr GetCurrentProcess();

        [DllImport("kernel32.dll")]
        private static extern uint GetCurrentProcessId();

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool GetExitCodeProcess(IntPtr process, out uint exitCode);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool GetProcessTimes(
            IntPtr process,
            out FileTime creationTime,
            out FileTime exitTime,
            out FileTime kernelTime,
            out FileTime userTime);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern IntPtr GetStdHandle(int standardHandle);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool InitializeProcThreadAttributeList(
            IntPtr attributeList,
            int attributeCount,
            int flags,
            ref IntPtr size);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool IsProcessInJob(
            IntPtr processHandle,
            IntPtr jobHandle,
            [MarshalAs(UnmanagedType.Bool)] out bool result);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern IntPtr OpenProcess(uint desiredAccess, bool inheritHandle, uint processId);

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern bool Process32First(IntPtr snapshot, ref ProcessEntry32 entry);

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern bool Process32Next(IntPtr snapshot, ref ProcessEntry32 entry);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool QueryInformationJobObject(
            IntPtr jobHandle,
            int informationClass,
            IntPtr information,
            uint informationLength,
            out uint returnLength);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool ReadFile(
            IntPtr handle,
            [Out] byte[] buffer,
            uint bytesToRead,
            out uint bytesRead,
            IntPtr overlapped);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern uint ResumeThread(IntPtr threadHandle);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool SetHandleInformation(IntPtr handle, uint mask, uint flags);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool SetInformationJobObject(
            IntPtr jobHandle,
            int informationClass,
            IntPtr information,
            uint informationLength);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool TerminateJobObject(IntPtr jobHandle, int exitCode);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool TerminateProcess(IntPtr processHandle, int exitCode);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool UpdateProcThreadAttribute(
            IntPtr attributeList,
            uint flags,
            IntPtr attribute,
            IntPtr value,
            IntPtr size,
            IntPtr previousValue,
            IntPtr returnSize);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern uint WaitForMultipleObjects(
            uint count,
            [In] IntPtr[] handles,
            bool waitAll,
            uint milliseconds);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern uint WaitForSingleObject(IntPtr handle, uint milliseconds);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool WriteFile(
            IntPtr handle,
            byte[] buffer,
            uint bytesToWrite,
            out uint bytesWritten,
            IntPtr overlapped);
    }
}
