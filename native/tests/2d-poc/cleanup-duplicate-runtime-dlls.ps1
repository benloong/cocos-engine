param(
    [Parameter(Mandatory = $true)][string]$ReferenceDirectory,
    [double]$TargetFreeGiB = 40,
    [switch]$DryRun
)

$ErrorActionPreference = 'Stop'
$buildRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot 'build')).Path
$referenceRoot = (Resolve-Path -LiteralPath $ReferenceDirectory).Path
$separator = [IO.Path]::DirectorySeparatorChar
if (-not $referenceRoot.StartsWith($buildRoot + $separator, [StringComparison]::OrdinalIgnoreCase)) { throw 'Reference must be inside the PoC build directory' }
if ((Get-Item -LiteralPath $referenceRoot).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Reference directory must not be a reparse point' }
$cutoff = (Get-Item -LiteralPath (Join-Path $referenceRoot 'CMakeCache.txt')).LastWriteTimeUtc
$liveDirectories = @(Get-Process -Name native-2d-m6-gpu -ErrorAction SilentlyContinue | ForEach-Object {
    if (-not $_.Path) { throw 'Cannot inspect a running player' }
    Split-Path -Parent $_.Path
})
$references = @{}
foreach ($file in (Get-ChildItem -LiteralPath $referenceRoot -File -Filter '*.dll')) {
    if ($file.Attributes -band [IO.FileAttributes]::ReparsePoint) { continue }
    $references[$file.Name] = @{ bytes = $file.Length; sha256 = (Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash; path = $file.FullName }
}
if ($references.Count -eq 0) { throw 'No reference DLLs found' }
$evidenceRoot = Join-Path $buildRoot 'cleanup-records'
New-Item -ItemType Directory -Force $evidenceRoot | Out-Null
$label = (Get-Date).ToUniversalTime().ToString('yyyyMMdd-HHmmss-ffff')
$journal = Join-Path $evidenceRoot ($label + '.jsonl')
$reportFile = Join-Path $evidenceRoot ($label + '.json')
$deletedCount = 0
$bytes = [long]0
$folders = 0
$freeBefore = ([IO.DriveInfo]::new([IO.Path]::GetPathRoot($buildRoot))).AvailableFreeSpace
$reachedTarget = $false
foreach ($folder in (Get-ChildItem -LiteralPath $buildRoot -Directory)) {
    if (-not $DryRun -and ([IO.DriveInfo]::new([IO.Path]::GetPathRoot($buildRoot))).AvailableFreeSpace -ge $TargetFreeGiB * 1GB) { $reachedTarget = $true; break }
    if ($folder.Name -notmatch '^[a-z][a-z0-9-]*-[A-Za-z0-9]{6}$' -or $folder.Name -match '^(toggle-child-events|button-pointer|button-bindings)-') { continue }
    if (($folder.Attributes -band [IO.FileAttributes]::ReparsePoint) -or ($liveDirectories -contains $folder.FullName)) { continue }
    if ($folder.CreationTimeUtc -ge $cutoff -or $folder.LastWriteTimeUtc -ge $cutoff) { continue }
    if ((Test-Path -LiteralPath (Join-Path $folder.FullName 'CMakeCache.txt')) -or (Test-Path -LiteralPath (Join-Path $folder.FullName 'build.ninja'))) { continue }
    if (-not (Test-Path -LiteralPath (Join-Path $folder.FullName 'Resources/main.js') -PathType Leaf) -or -not (Test-Path -LiteralPath (Join-Path $folder.FullName 'native-2d-m6-gpu.exe') -PathType Leaf)) { continue }
    ++$folders
    foreach ($file in (Get-ChildItem -LiteralPath $folder.FullName -File -Filter '*.dll')) {
        $reference = $references[$file.Name]
        if (-not $reference -or $file.Length -ne $reference.bytes -or ($file.Attributes -band [IO.FileAttributes]::ReparsePoint)) { continue }
        $resolved = (Resolve-Path -LiteralPath $file.FullName).Path
        if (-not $resolved.StartsWith($buildRoot + $separator, [StringComparison]::OrdinalIgnoreCase) -or -not $resolved.StartsWith($folder.FullName + $separator, [StringComparison]::OrdinalIgnoreCase)) { throw 'Deletion target escaped the temporary run directory' }
        if ((Get-FileHash -LiteralPath $resolved -Algorithm SHA256).Hash -ne $reference.sha256) { continue }
        if (-not $DryRun) { Remove-Item -LiteralPath $resolved }
        @{ path = $resolved; bytes = $file.Length; sha256 = $reference.sha256; reference = $reference.path; dryRun = [bool]$DryRun } | ConvertTo-Json -Compress | Add-Content -LiteralPath $journal
        ++$deletedCount
        $bytes += $file.Length
    }
    if ($folders % 50 -eq 0) { Write-Output "Checked $folders old run directories; matched $deletedCount DLLs ($([Math]::Round($bytes / 1GB, 2)) GiB)" }
}
$freeAfter = ([IO.DriveInfo]::new([IO.Path]::GetPathRoot($buildRoot))).AvailableFreeSpace
@{ buildRoot = $buildRoot; reference = $referenceRoot; cutoffUtc = $cutoff; dryRun = [bool]$DryRun; checkedFolders = $folders;
    matchedFiles = $deletedCount; matchedBytes = $bytes; freeBefore = $freeBefore; freeAfter = $freeAfter; targetFreeGiB = $TargetFreeGiB;
    reachedTarget = $reachedTarget; journal = $journal; liveDirectories = $liveDirectories;
    preserved = @('CMake build caches', 'staged players and baseline snapshots', 'Resources, SDKs, executables and acceptance logs', 'current Button and Toggle run directories')
} | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath $reportFile
Write-Output "Cleanup report: $reportFile"
Write-Output "Matched DLLs: $deletedCount; bytes: $bytes; free GiB: $([Math]::Round($freeAfter / 1GB, 2)); dry run: $DryRun"
