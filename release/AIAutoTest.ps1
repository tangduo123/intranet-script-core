[CmdletBinding()]
param(
    [Parameter(Position = 0)]
    [string]$Command,

    [string]$PayloadRoot,

    [string]$InstallRoot,

    [string]$ConfigFile,

    [string]$Scope,

    [string]$Port,

    [string]$BackupRoot,

    [string]$BackupPath,

    [string]$ReleaseId,

    [string]$InputFile,

    [string]$OutputRoot,

    [string]$PlanFile,

    [string]$ConfirmReviewDigest,

    [string]$ProfileFile,

    [string]$Provider,

    [string]$Model,

    [string]$ProjectId,

    [string]$TargetClass
)

Set-StrictMode -Version 2.0
$ErrorActionPreference = "Stop"

function Exit-LifecycleFailure {
    param(
        [int]$ExitCode,
        [string]$LifecycleCommand,
        [string]$FailureCode
    )

    [Console]::Out.WriteLine("INTRANET_LIFECYCLE=FAIL")
    [Console]::Out.WriteLine("COMMAND={0}" -f $LifecycleCommand)
    [Console]::Out.WriteLine("CODE={0}" -f $FailureCode)
    exit $ExitCode
}

$bootstrapNativeSource = @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;

public static class AIAutoTestBootstrapNative
{
    [StructLayout(LayoutKind.Sequential)]
    private struct BY_HANDLE_FILE_INFORMATION
    {
        public uint FileAttributes;
        public System.Runtime.InteropServices.ComTypes.FILETIME CreationTime;
        public System.Runtime.InteropServices.ComTypes.FILETIME LastAccessTime;
        public System.Runtime.InteropServices.ComTypes.FILETIME LastWriteTime;
        public uint VolumeSerialNumber;
        public uint FileSizeHigh;
        public uint FileSizeLow;
        public uint NumberOfLinks;
        public uint FileIndexHigh;
        public uint FileIndexLow;
    }

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool GetFileInformationByHandle(
        SafeFileHandle handle,
        out BY_HANDLE_FILE_INFORMATION information);

    private static BY_HANDLE_FILE_INFORMATION Read(SafeFileHandle handle)
    {
        BY_HANDLE_FILE_INFORMATION information;
        if (!GetFileInformationByHandle(handle, out information))
        {
            throw new Win32Exception(Marshal.GetLastWin32Error());
        }
        return information;
    }

    public static uint GetLinkCount(SafeFileHandle handle)
    {
        return Read(handle).NumberOfLinks;
    }

    public static string GetStableIdentity(SafeFileHandle handle)
    {
        BY_HANDLE_FILE_INFORMATION value = Read(handle);
        return String.Join(":", new string[] {
            value.VolumeSerialNumber.ToString("X8"),
            value.FileIndexHigh.ToString("X8"),
            value.FileIndexLow.ToString("X8"),
            value.FileSizeHigh.ToString("X8"),
            value.FileSizeLow.ToString("X8"),
            value.LastWriteTime.dwHighDateTime.ToString("X8"),
            value.LastWriteTime.dwLowDateTime.ToString("X8"),
            value.NumberOfLinks.ToString("X8")
        });
    }
}
'@

try {
    Add-Type -TypeDefinition $bootstrapNativeSource -Language CSharp
} catch {
    Exit-LifecycleFailure 12 "bootstrap" "LIFECYCLE_BUNDLE_RUNTIME_INTEGRITY_FAILURE"
}

function Test-BundlePathWithoutReparse {
    param(
        [string]$Root,
        [string]$RelativePath
    )

    try {
        $rootPath = [IO.Path]::GetFullPath($Root)
        $rootAttributes = [IO.File]::GetAttributes($rootPath)
        if (($rootAttributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) {
            return $false
        }
        $currentPath = $rootPath
        foreach ($segment in ($RelativePath -split "[\\/]")) {
            if ([string]::IsNullOrWhiteSpace($segment) -or $segment -eq "." -or $segment -eq "..") {
                return $false
            }
            $currentPath = [IO.Path]::GetFullPath((Join-Path -Path $currentPath -ChildPath $segment))
            $requiredPrefix = $rootPath.TrimEnd([IO.Path]::DirectorySeparatorChar) + [IO.Path]::DirectorySeparatorChar
            if (-not $currentPath.StartsWith($requiredPrefix, [StringComparison]::OrdinalIgnoreCase)) {
                return $false
            }
            $attributes = [IO.File]::GetAttributes($currentPath)
            if (($attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) {
                return $false
            }
        }
        return $true
    } catch {
        return $false
    }
}

function Get-StreamSha256 {
    param([IO.FileStream]$Stream)

    $algorithm = [Security.Cryptography.SHA256]::Create()
    try {
        $Stream.Position = 0
        $hash = $algorithm.ComputeHash($Stream)
        return ([BitConverter]::ToString($hash)).Replace("-", "").ToLowerInvariant()
    } finally {
        $algorithm.Dispose()
    }
}

function Open-BundleFileLease {
    param(
        [string]$Root,
        [string]$RelativePath,
        [long]$MaximumBytes
    )

    if (-not (Test-BundlePathWithoutReparse $Root $RelativePath)) {
        throw "unsafe bundle path"
    }
    $filePath = [IO.Path]::GetFullPath((Join-Path -Path $Root -ChildPath $RelativePath))
    $stream = $null
    try {
        $stream = [IO.File]::Open(
            $filePath,
            [IO.FileMode]::Open,
            [IO.FileAccess]::Read,
            [IO.FileShare]::Read
        )
        $identityBefore = [AIAutoTestBootstrapNative]::GetStableIdentity($stream.SafeFileHandle)
        if ([AIAutoTestBootstrapNative]::GetLinkCount($stream.SafeFileHandle) -ne 1 -or
            $stream.Length -lt 1 -or
            $stream.Length -gt $MaximumBytes) {
            throw "unsafe bundle file identity"
        }
        $digest = Get-StreamSha256 $stream
        $identityAfter = [AIAutoTestBootstrapNative]::GetStableIdentity($stream.SafeFileHandle)
        if ($identityBefore -cne $identityAfter -or
            -not (Test-BundlePathWithoutReparse $Root $RelativePath)) {
            throw "unstable bundle file identity"
        }
        return [PSCustomObject]@{
            Stream = $stream
            Path = $filePath
            Size = [long]$stream.Length
            Sha256 = $digest
            Identity = $identityAfter
        }
    } catch {
        if ($null -ne $stream) {
            $stream.Dispose()
        }
        throw
    }
}

function Read-Utf8LeaseText {
    param([PSCustomObject]$Lease)

    $bytes = New-Object byte[] $Lease.Size
    $Lease.Stream.Position = 0
    $offset = 0
    while ($offset -lt $bytes.Length) {
        $count = $Lease.Stream.Read($bytes, $offset, $bytes.Length - $offset)
        if ($count -lt 1) {
            throw "short bundle file read"
        }
        $offset += $count
    }
    $encoding = New-Object Text.UTF8Encoding($false, $true)
    return $encoding.GetString($bytes)
}

function Close-BundleLeases {
    param([object[]]$Leases)

    foreach ($lease in $Leases) {
        if ($null -ne $lease -and $null -ne $lease.Stream) {
            $lease.Stream.Dispose()
        }
    }
}

function ConvertTo-NativeArgument {
    param([AllowEmptyString()][string]$Value)

    if ($null -eq $Value -or $Value.Length -eq 0) {
        return '""'
    }
    if ($Value -notmatch '[\s"]') {
        return $Value
    }
    $builder = New-Object Text.StringBuilder
    $null = $builder.Append([char]34)
    $backslashes = 0
    for ($index = 0; $index -lt $Value.Length; $index++) {
        $character = $Value[$index]
        if ($character -eq [char]92) {
            $backslashes++
            continue
        }
        if ($character -eq [char]34) {
            if ($backslashes -gt 0) {
                $null = $builder.Append([char]92, 2 * $backslashes)
            }
            $null = $builder.Append([char]92)
            $null = $builder.Append([char]34)
            $backslashes = 0
            continue
        }
        if ($backslashes -gt 0) {
            $null = $builder.Append([char]92, $backslashes)
            $backslashes = 0
        }
        $null = $builder.Append($character)
    }
    if ($backslashes -gt 0) {
        $null = $builder.Append([char]92, 2 * $backslashes)
    }
    $null = $builder.Append([char]34)
    return $builder.ToString()
}

function Invoke-StartResultRecovery {
    param(
        [string]$RuntimeNode,
        [string]$LifecycleCli,
        [string]$InstallationRoot
    )

    try {
        $recoveryArguments = @(
            $LifecycleCli,
            "stop",
            "--install-root",
            $InstallationRoot
        )
        $recoveryOutput = @(& $RuntimeNode @recoveryArguments 2>&1)
        $recoveryExitCode = $LASTEXITCODE
        $recoveryText = [string]::Join("`n", @($recoveryOutput | ForEach-Object {
            [string]$_
        }))
        $statePath = [IO.Path]::GetFullPath((Join-Path -Path $InstallationRoot -ChildPath "lifecycle-state.json"))
        return $recoveryExitCode -eq 0 -and
            $recoveryText -match '(?m)^INTRANET_LIFECYCLE=(PASS|NOOP)$' -and
            $recoveryText -match '(?m)^COMMAND=stop$' -and
            $recoveryText -notmatch '(?m)^CODE=' -and
            -not (Test-Path -LiteralPath $statePath)
    } catch {
        return $false
    }
}

function Test-StartLifecycleResultProtocol {
    param(
        [AllowEmptyString()][string]$Text,
        [int]$ChildExitCode
    )

    if ([string]::IsNullOrEmpty($Text) -or
        -not $Text.EndsWith("`n", [StringComparison]::Ordinal) -or
        $Text.Contains("`r")) {
        return $false
    }
    $body = $Text.Substring(0, $Text.Length - 1)
    if ([string]::IsNullOrEmpty($body)) {
        return $false
    }
    $lines = @($body.Split([char]10))
    if (@($lines | Where-Object { [string]::IsNullOrEmpty($_) }).Count -ne 0) {
        return $false
    }

    if ($lines[0] -ceq "INTRANET_LIFECYCLE=PASS" -or
        $lines[0] -ceq "INTRANET_LIFECYCLE=NOOP") {
        if ($ChildExitCode -ne 0 -or
            $lines.Count -ne 6 -or
            $lines[1] -cne "COMMAND=start" -or
            $lines[2] -cnotmatch '^RELEASE_DIGEST=[a-fA-F0-9]{64}$' -or
            $lines[3] -cnotmatch '^OPENCODE_MODEL_CONFIGURED=(?:true|false|unknown)$' -or
            $lines[4] -cnotmatch '^PID=[1-9][0-9]*$' -or
            $lines[5] -cnotmatch '^PORT=[1-9][0-9]*$') {
            return $false
        }
        [long]$startPid = 0
        [int]$startPort = 0
        return [long]::TryParse($lines[4].Substring(4), [ref]$startPid) -and
            $startPid -gt 0 -and
            [int]::TryParse($lines[5].Substring(5), [ref]$startPort) -and
            $startPort -ge 1 -and
            $startPort -le 65535
    }

    $supportedFailureExitCodes = @(2, 10, 11, 12, 13, 14, 15)
    if ($lines.Count -lt 3 -or
        $lines[0] -cne "INTRANET_LIFECYCLE=FAIL" -or
        $lines[1] -cne "COMMAND=start" -or
        $lines[2] -cnotmatch '^CODE=LIFECYCLE_[A-Z0-9]+(?:_[A-Z0-9]+)*$' -or
        $supportedFailureExitCodes -notcontains $ChildExitCode) {
        return $false
    }
    if ($lines.Count -eq 3) {
        return $lines[2] -cne "CODE=LIFECYCLE_RUNTIME_ENVIRONMENT_NOT_READY"
    }
    if ($lines.Count -ne 5 -or
        $lines[2] -cne "CODE=LIFECYCLE_RUNTIME_ENVIRONMENT_NOT_READY" -or
        $ChildExitCode -ne 10 -or
        -not $lines[3].StartsWith("MISSING_ENVIRONMENT_REFERENCES=", [StringComparison]::Ordinal) -or
        $lines[4] -cne "RECOVERY_ACTION=Set each listed environment variable in this PowerShell process, then rerun the same start command.") {
        return $false
    }
    $referenceText = $lines[3].Substring("MISSING_ENVIRONMENT_REFERENCES=".Length)
    if ([string]::IsNullOrEmpty($referenceText)) {
        return $false
    }
    $references = @($referenceText.Split([char]44))
    $previousReference = $null
    foreach ($reference in $references) {
        if ($reference.Length -gt 128 -or
            $reference -cnotmatch '^[A-Z_][A-Z0-9_]*$' -or
            ($null -ne $previousReference -and
                [string]::CompareOrdinal($previousReference, $reference) -ge 0)) {
            return $false
        }
        $previousReference = $reference
    }
    return $true
}

$selectedCommand = if ([string]::IsNullOrWhiteSpace($Command)) {
    "unknown"
} else {
    $Command.ToLowerInvariant()
}

if (@("install", "setup", "configure", "doctor", "verify", "start", "stop", "backup", "restore", "rollback", "generation-init", "generation-plan", "generation-seal", "generation-verify") -notcontains $selectedCommand) {
    Exit-LifecycleFailure 2 $selectedCommand "LIFECYCLE_COMMAND_INVALID"
}

if ([string]::IsNullOrWhiteSpace($InstallRoot)) {
    Exit-LifecycleFailure 2 $selectedCommand "LIFECYCLE_ARGUMENT_INVALID"
}

if ($selectedCommand -ne "install" -and -not [string]::IsNullOrWhiteSpace($PayloadRoot)) {
    Exit-LifecycleFailure 2 $selectedCommand "LIFECYCLE_ARGUMENT_INVALID"
}

if (@("setup", "start") -notcontains $selectedCommand -and -not [string]::IsNullOrWhiteSpace($Port)) {
    Exit-LifecycleFailure 2 $selectedCommand "LIFECYCLE_ARGUMENT_INVALID"
}

if ($selectedCommand -ne "configure" -and -not [string]::IsNullOrWhiteSpace($ConfigFile)) {
    Exit-LifecycleFailure 2 $selectedCommand "LIFECYCLE_ARGUMENT_INVALID"
}

if ($selectedCommand -eq "configure" -and [string]::IsNullOrWhiteSpace($ConfigFile)) {
    Exit-LifecycleFailure 2 $selectedCommand "LIFECYCLE_ARGUMENT_INVALID"
}

if ($selectedCommand -ne "doctor" -and -not [string]::IsNullOrWhiteSpace($Scope)) {
    Exit-LifecycleFailure 2 $selectedCommand "LIFECYCLE_ARGUMENT_INVALID"
}

if ($selectedCommand -eq "doctor" -and [string]::IsNullOrWhiteSpace($Scope)) {
    Exit-LifecycleFailure 2 $selectedCommand "LIFECYCLE_ARGUMENT_INVALID"
}

if ($selectedCommand -ne "backup" -and -not [string]::IsNullOrWhiteSpace($BackupRoot)) {
    Exit-LifecycleFailure 2 $selectedCommand "LIFECYCLE_ARGUMENT_INVALID"
}

if ($selectedCommand -eq "backup" -and [string]::IsNullOrWhiteSpace($BackupRoot)) {
    Exit-LifecycleFailure 2 $selectedCommand "LIFECYCLE_ARGUMENT_INVALID"
}

if ($selectedCommand -ne "restore" -and -not [string]::IsNullOrWhiteSpace($BackupPath)) {
    Exit-LifecycleFailure 2 $selectedCommand "LIFECYCLE_ARGUMENT_INVALID"
}

if ($selectedCommand -eq "restore" -and [string]::IsNullOrWhiteSpace($BackupPath)) {
    Exit-LifecycleFailure 2 $selectedCommand "LIFECYCLE_ARGUMENT_INVALID"
}

if ($selectedCommand -ne "rollback" -and -not [string]::IsNullOrWhiteSpace($ReleaseId)) {
    Exit-LifecycleFailure 2 $selectedCommand "LIFECYCLE_ARGUMENT_INVALID"
}

if ($selectedCommand -eq "rollback" -and [string]::IsNullOrWhiteSpace($ReleaseId)) {
    Exit-LifecycleFailure 2 $selectedCommand "LIFECYCLE_ARGUMENT_INVALID"
}

if ($selectedCommand -ne "generation-plan" -and -not [string]::IsNullOrWhiteSpace($InputFile)) {
    Exit-LifecycleFailure 2 $selectedCommand "LIFECYCLE_ARGUMENT_INVALID"
}

if ($selectedCommand -eq "generation-plan" -and [string]::IsNullOrWhiteSpace($InputFile)) {
    Exit-LifecycleFailure 2 $selectedCommand "LIFECYCLE_ARGUMENT_INVALID"
}

if (@("generation-init", "generation-plan", "generation-seal") -notcontains $selectedCommand -and -not [string]::IsNullOrWhiteSpace($OutputRoot)) {
    Exit-LifecycleFailure 2 $selectedCommand "LIFECYCLE_ARGUMENT_INVALID"
}

if (@("generation-init", "generation-plan", "generation-seal") -contains $selectedCommand -and [string]::IsNullOrWhiteSpace($OutputRoot)) {
    Exit-LifecycleFailure 2 $selectedCommand "LIFECYCLE_ARGUMENT_INVALID"
}

if ($selectedCommand -ne "generation-seal" -and (-not [string]::IsNullOrWhiteSpace($PlanFile) -or
    -not [string]::IsNullOrWhiteSpace($ConfirmReviewDigest))) {
    Exit-LifecycleFailure 2 $selectedCommand "LIFECYCLE_ARGUMENT_INVALID"
}

if ($selectedCommand -eq "generation-seal" -and ([string]::IsNullOrWhiteSpace($PlanFile) -or
    [string]::IsNullOrWhiteSpace($ConfirmReviewDigest))) {
    Exit-LifecycleFailure 2 $selectedCommand "LIFECYCLE_ARGUMENT_INVALID"
}

if ($selectedCommand -ne "generation-verify" -and -not [string]::IsNullOrWhiteSpace($ProfileFile)) {
    Exit-LifecycleFailure 2 $selectedCommand "LIFECYCLE_ARGUMENT_INVALID"
}

if ($selectedCommand -eq "generation-verify" -and [string]::IsNullOrWhiteSpace($ProfileFile)) {
    Exit-LifecycleFailure 2 $selectedCommand "LIFECYCLE_ARGUMENT_INVALID"
}

if ($selectedCommand -ne "generation-init" -and (
    -not [string]::IsNullOrWhiteSpace($Provider) -or
    -not [string]::IsNullOrWhiteSpace($Model) -or
    -not [string]::IsNullOrWhiteSpace($ProjectId) -or
    -not [string]::IsNullOrWhiteSpace($TargetClass))) {
    Exit-LifecycleFailure 2 $selectedCommand "LIFECYCLE_ARGUMENT_INVALID"
}

if ($selectedCommand -eq "generation-init" -and (
    [string]::IsNullOrWhiteSpace($Provider) -or
    [string]::IsNullOrWhiteSpace($Model) -or
    [string]::IsNullOrWhiteSpace($ProjectId))) {
    Exit-LifecycleFailure 2 $selectedCommand "LIFECYCLE_ARGUMENT_INVALID"
}

try {
    $bundleRoot = [IO.Path]::GetFullPath((Join-Path -Path $PSScriptRoot -ChildPath ".."))
    $runtimeNode = [IO.Path]::GetFullPath((Join-Path -Path $bundleRoot -ChildPath "runtime\node\node.exe"))
    $lifecycleCli = [IO.Path]::GetFullPath((Join-Path -Path $bundleRoot -ChildPath "scripts\intranet-lifecycle-cli.mjs"))
} catch {
    Exit-LifecycleFailure 12 $selectedCommand "LIFECYCLE_BUNDLE_INTEGRITY_FAILURE"
}

$bundleLeases = @()
try {
    $manifestLease = Open-BundleFileLease $bundleRoot "release\payload-manifest.json" (16 * 1024 * 1024)
    $bundleLeases += $manifestLease
    $payloadManifest = (Read-Utf8LeaseText $manifestLease) | ConvertFrom-Json
    if ($payloadManifest.schemaVersion -cne "intranet-release-payload-manifest.v1" -or
        $null -eq $payloadManifest.files) {
        throw "invalid payload manifest"
    }
    $runtimeEntries = @($payloadManifest.files | Where-Object {
        $_.path -ceq "runtime/node/node.exe"
    })
    $lifecycleEntries = @($payloadManifest.files | Where-Object {
        $_.path -ceq "scripts/intranet-lifecycle-cli.mjs"
    })
    $onboardingEntries = @($payloadManifest.files | Where-Object {
        $_.path -ceq "scripts/lib/intranet-generation-onboarding.mjs"
    })
    $purityEntries = @($payloadManifest.files | Where-Object {
        $_.path -ceq "scripts/intranet-release-purity.mjs"
    })
    if ($runtimeEntries.Count -ne 1 -or
        $lifecycleEntries.Count -ne 1 -or
        $onboardingEntries.Count -ne 1 -or
        $purityEntries.Count -ne 1 -or
        $runtimeEntries[0].role -cne "runtime-node" -or
        $runtimeEntries[0].sourceId -cne "runtime-node" -or
        $lifecycleEntries[0].role -cne "lifecycle-bootstrap" -or
        $lifecycleEntries[0].sourceId -cne "lifecycle-cli" -or
        $onboardingEntries[0].role -cne "product-module" -or
        $onboardingEntries[0].sourceId -cne "module-generation-onboarding" -or
        $purityEntries[0].role -cne "lifecycle-bootstrap" -or
        $purityEntries[0].sourceId -cne "release-purity-verifier" -or
        [string]$runtimeEntries[0].sha256 -cnotmatch "^[a-f0-9]{64}$" -or
        [string]$lifecycleEntries[0].sha256 -cnotmatch "^[a-f0-9]{64}$" -or
        [string]$onboardingEntries[0].sha256 -cnotmatch "^[a-f0-9]{64}$" -or
        [string]$purityEntries[0].sha256 -cnotmatch "^[a-f0-9]{64}$") {
        throw "invalid bootstrap manifest identity"
    }
    $runtimeLease = Open-BundleFileLease $bundleRoot "runtime\node\node.exe" (1024L * 1024L * 1024L)
    $bundleLeases += $runtimeLease
    $lifecycleLease = Open-BundleFileLease $bundleRoot "scripts\intranet-lifecycle-cli.mjs" (16 * 1024 * 1024)
    $bundleLeases += $lifecycleLease
    $onboardingLease = Open-BundleFileLease $bundleRoot "scripts\lib\intranet-generation-onboarding.mjs" (16 * 1024 * 1024)
    $bundleLeases += $onboardingLease
    $purityLease = Open-BundleFileLease $bundleRoot "scripts\intranet-release-purity.mjs" (16 * 1024 * 1024)
    $bundleLeases += $purityLease
    if ($runtimeLease.Size -ne [long]$runtimeEntries[0].size -or
        $runtimeLease.Sha256 -cne [string]$runtimeEntries[0].sha256 -or
        $lifecycleLease.Size -ne [long]$lifecycleEntries[0].size -or
        $lifecycleLease.Sha256 -cne [string]$lifecycleEntries[0].sha256 -or
        $onboardingLease.Size -ne [long]$onboardingEntries[0].size -or
        $onboardingLease.Sha256 -cne [string]$onboardingEntries[0].sha256 -or
        $purityLease.Size -ne [long]$purityEntries[0].size -or
        $purityLease.Sha256 -cne [string]$purityEntries[0].sha256) {
        throw "bootstrap file drift"
    }
} catch {
    Close-BundleLeases $bundleLeases
    Exit-LifecycleFailure 12 $selectedCommand "LIFECYCLE_BUNDLE_RUNTIME_INTEGRITY_FAILURE"
}

$cliArguments = @($lifecycleCli, $selectedCommand)
if ($selectedCommand -eq "install") {
    $selectedPayloadRoot = if ([string]::IsNullOrWhiteSpace($PayloadRoot)) {
        $bundleRoot
    } else {
        $PayloadRoot
    }
    $cliArguments += @("--payload-root", $selectedPayloadRoot)
}
$cliArguments += @("--install-root", $InstallRoot)
if ($selectedCommand -eq "configure") {
    $cliArguments += @("--config-file", $ConfigFile)
}
if ($selectedCommand -eq "doctor") {
    $cliArguments += @("--scope", $Scope)
}
if (@("setup", "start") -contains $selectedCommand -and -not [string]::IsNullOrWhiteSpace($Port)) {
    $cliArguments += @("--port", $Port)
}
if ($selectedCommand -eq "backup") {
    $cliArguments += @("--backup-root", $BackupRoot)
}
if ($selectedCommand -eq "restore") {
    $cliArguments += @("--backup-path", $BackupPath)
}
if ($selectedCommand -eq "rollback") {
    $cliArguments += @("--release-id", $ReleaseId)
}
if ($selectedCommand -eq "generation-plan") {
    $cliArguments += @("--input-file", $InputFile, "--output-root", $OutputRoot)
}
if ($selectedCommand -eq "generation-init") {
    $cliArguments += @(
        "--output-root", $OutputRoot,
        "--provider", $Provider,
        "--model", $Model,
        "--project-id", $ProjectId
    )
    if (-not [string]::IsNullOrWhiteSpace($TargetClass)) {
        $cliArguments += @("--target-class", $TargetClass)
    }
}
if ($selectedCommand -eq "generation-seal") {
    $cliArguments += @(
        "--plan-file", $PlanFile,
        "--confirm-review-digest", $ConfirmReviewDigest,
        "--output-root", $OutputRoot
    )
}
if ($selectedCommand -eq "generation-verify") {
    $cliArguments += @("--profile-file", $ProfileFile)
}

$startChildCreated = $false
try {
    if ($selectedCommand -eq "start") {
        $processArguments = (($cliArguments | ForEach-Object {
            ConvertTo-NativeArgument ([string]$_)
        }) -join " ")
        $resultPath = Join-Path -Path ([IO.Path]::GetTempPath()) -ChildPath (
            "AIAutoTest-start-{0}.out" -f ([Guid]::NewGuid().ToString("N"))
        )
        $previousResultPath = [Environment]::GetEnvironmentVariable(
            "INTRANET_LIFECYCLE_START_RESULT_PATH",
            [EnvironmentVariableTarget]::Process
        )
        $nativeProcess = $null
        $resultStream = $null
        try {
            [Environment]::SetEnvironmentVariable(
                "INTRANET_LIFECYCLE_START_RESULT_PATH",
                $resultPath,
                [EnvironmentVariableTarget]::Process
            )
            $nativeProcess = Start-Process `
                -FilePath $runtimeNode `
                -ArgumentList $processArguments `
                -WindowStyle Hidden `
                -PassThru
            $startChildCreated = $true
            $nativeProcess.WaitForExit()
            $childExitCode = [int]$nativeProcess.ExitCode
            if (-not (Test-Path -LiteralPath $resultPath -PathType Leaf) -or
                ([IO.File]::GetAttributes($resultPath) -band [IO.FileAttributes]::ReparsePoint) -ne 0) {
                throw "lifecycle result channel is unavailable"
            }
            $resultStream = [IO.File]::Open(
                $resultPath,
                [IO.FileMode]::Open,
                [IO.FileAccess]::Read,
                [IO.FileShare]::Read
            )
            $identityBefore = [AIAutoTestBootstrapNative]::GetStableIdentity($resultStream.SafeFileHandle)
            if ([AIAutoTestBootstrapNative]::GetLinkCount($resultStream.SafeFileHandle) -ne 1 -or
                $resultStream.Length -lt 1 -or
                $resultStream.Length -gt (64 * 1024)) {
                throw "lifecycle result channel is unsafe"
            }
            $bytes = New-Object byte[] $resultStream.Length
            $offset = 0
            while ($offset -lt $bytes.Length) {
                $count = $resultStream.Read($bytes, $offset, $bytes.Length - $offset)
                if ($count -lt 1) {
                    throw "short lifecycle result read"
                }
                $offset += $count
            }
            $identityAfter = [AIAutoTestBootstrapNative]::GetStableIdentity($resultStream.SafeFileHandle)
            if ($identityBefore -cne $identityAfter) {
                throw "unstable lifecycle result channel"
            }
            $encoding = New-Object Text.UTF8Encoding($false, $true)
            $stdoutText = $encoding.GetString($bytes)
            if (-not (Test-StartLifecycleResultProtocol $stdoutText $childExitCode)) {
                throw "lifecycle result channel protocol is invalid"
            }
            [Console]::Out.Write($stdoutText)
        } finally {
            [Environment]::SetEnvironmentVariable(
                "INTRANET_LIFECYCLE_START_RESULT_PATH",
                $previousResultPath,
                [EnvironmentVariableTarget]::Process
            )
            if ($null -ne $resultStream) {
                $resultStream.Dispose()
            }
            if ($null -ne $nativeProcess) {
                $nativeProcess.Dispose()
            }
            Remove-Item -LiteralPath $resultPath -Force -ErrorAction SilentlyContinue
        }
    } else {
        & $runtimeNode @cliArguments
        $childExitCode = $LASTEXITCODE
    }
} catch {
    if ($selectedCommand -eq "start" -and $startChildCreated) {
        $recoverySucceeded = Invoke-StartResultRecovery $runtimeNode $lifecycleCli $InstallRoot
        if (-not $recoverySucceeded) {
            Exit-LifecycleFailure 14 $selectedCommand "LIFECYCLE_START_RESULT_CHANNEL_RECOVERY_REQUIRED"
        }
    }
    Exit-LifecycleFailure 15 $selectedCommand "LIFECYCLE_INTERNAL_ERROR"
} finally {
    Close-BundleLeases $bundleLeases
}

if ($null -eq $childExitCode) {
    Exit-LifecycleFailure 15 $selectedCommand "LIFECYCLE_INTERNAL_ERROR"
}

exit ([int]$childExitCode)
