param([string]$OutputDirectory = 'native/tests/2d-poc/build/native-director-stage3/r0-candidate-baseline-20261201')
$ErrorActionPreference = 'Stop'
$workspace = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../../..')).Path
Set-Location -LiteralPath $workspace
$outputPath = [IO.Path]::GetFullPath((Join-Path $workspace $OutputDirectory))
$buildRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot 'build')) + [IO.Path]::DirectorySeparatorChar
if (-not $outputPath.StartsWith($buildRoot, [StringComparison]::OrdinalIgnoreCase) -or (Test-Path -LiteralPath $outputPath)) { throw 'Use a new output directory within the PoC build root.' }
$sourceDirty = @(& git diff HEAD --name-only -- native/cocos cocos exports pal cc.config.json)
if ($sourceDirty.Count) { throw 'Baseline requires clean product sources.' }
New-Item -ItemType Directory -Path $outputPath | Out-Null
$sourceCommit = (& git rev-parse HEAD).Trim()
$tree = (& git rev-parse HEAD:native/cocos).Trim()
$vcvars = 'C:/Program Files/Microsoft Visual Studio/18/Community/VC/Auxiliary/Build/vcvars64.bat'
$include = (Resolve-Path -LiteralPath 'native/tests/2d-poc/component-perf-player.cmake').Path.Replace('\', '/')
$playerSource = 'native/tests/2d-poc/build/graphics-gpu-project/native/engine/win64'
$builds = @()
function Save-Json($File, $Value) { [IO.File]::WriteAllText($File, (($Value | ConvertTo-Json -Depth 8).Replace("`r`n", "`n") + "`n")) }
foreach ($row in @(
    @('component-lifecycle-player-release', 'ON', 'ON', $true, 'signed-ON'),
    @('frame-probe-release', 'OFF', 'OFF', $true, 'signed-OFF'),
    @('gpu-win-trace-lifecycle-release', 'ON', 'OFF', $true, 'signed-components-only'),
    @('gpu-win-release', 'ON', 'ON', $false, 'release-ON'),
    @('gpu-win-release-m6-mask-fresh', 'OFF', 'OFF', $false, 'release-OFF')
)) {
    $cache = 'native/tests/2d-poc/build/' + $row[0]
    $stage = Join-Path $outputPath $row[4]
    New-Item -ItemType Directory -Path $stage | Out-Null
    $flags = '/O2 /Ob2 /DNDEBUG'
    if ($row[3]) { $flags += ' /DRECORD_JSB_INVOKING' }
    $command = 'call "' + $vcvars + '" >nul && cmake -S "' + $playerSource + '" -B "' + $cache + '" -DCC_NATIVE_COMPONENT_API=' + $row[1] + ' -DCC_NATIVE_DIRECTOR=' + $row[2] + ' -DCC_DEBUG_FORCE=OFF "-DCMAKE_CXX_FLAGS_RELEASE:STRING=' + $flags + '" "-DCMAKE_PROJECT_INCLUDE:FILEPATH=' + $include + '" && cmake --build "' + $cache + '" --target native-2d-m6-gpu -j 6'
    $started = [DateTime]::UtcNow.ToString('o')
    cmd /d /c $command *> (Join-Path $stage 'build.log')
    $status = $LASTEXITCODE
    $record = [ordered]@{ sourceCommit=$sourceCommit; nativeTree=$tree; command=$command; cache=$cache; component=$row[1]; director=$row[2]; diagnostic=$row[3]; startedUTC=$started; finishedUTC=[DateTime]::UtcNow.ToString('o'); exitCode=$status }
    if ($status -eq 0) {
        Get-ChildItem -LiteralPath $cache -File | Where-Object { $_.Extension -eq '.dll' -or $_.Name -in @('native-2d-m6-gpu.exe', 'CMakeCache.txt', 'build.ninja') } | Copy-Item -Destination $stage
        $record.player = (Get-FileHash -LiteralPath (Join-Path $stage 'native-2d-m6-gpu.exe') -Algorithm SHA256).Hash.ToLowerInvariant()
    }
    Save-Json (Join-Path $stage 'build-result.json') $record
    $builds += $record
    Save-Json (Join-Path $outputPath 'builds.json') $builds
    if ($status -ne 0) { Get-Content -LiteralPath (Join-Path $stage 'build.log') -Tail 12; throw "Build failed: $($row[4])" }
    Write-Output ('R0_BUILD_PASS ' + $row[4])
}
$core = 'native/tests/2d-poc/build/native-director-stage3/frame-runtime-cohort-after-prefab/core'
$targets = @('native_poc','root_object_pools','director_state','runtime_events','pointer_dispatcher','node_pointer','touch','touch_claims','pointer_input','widget_core','button_core','button_input','toggle_core','richtext_component_core','richtext_input_core','label_component_core','mask_component_core','node_lifetime','component_model','node_clone_core','prefab_core') | ForEach-Object { 'cc2d_' + $_ }
foreach ($row in @(@($core, 'ON', 'core-ON'), @('native/tests/2d-poc/build/component-enable-release', 'OFF', 'core-OFF'))) {
    $stage = Join-Path $outputPath $row[2]
    New-Item -ItemType Directory -Path $stage | Out-Null
    $requestedTargets = if ($row[1] -eq 'ON') { $targets -join ' ' } else { 'cc2d_native_poc' }
    $command = 'call "' + $vcvars + '" >nul && cmake -S native/tests/2d-poc/native -B "' + $row[0] + '" -DCMAKE_BUILD_TYPE=Release -DCMAKE_TRY_COMPILE_CONFIGURATION=Release -DCC_NATIVE_COMPONENT_API=' + $row[1] + ' -DCC_NATIVE_DIRECTOR=OFF && cmake --build "' + $row[0] + '" --target ' + $requestedTargets + ' -j 6'
    $started = [DateTime]::UtcNow.ToString('o')
    cmd /d /c $command *> (Join-Path $stage 'build.log')
    $status = $LASTEXITCODE
    $record = [ordered]@{ sourceCommit=$sourceCommit; nativeTree=$tree; command=$command; cache=$row[0]; component=$row[1]; director='OFF'; startedUTC=$started; finishedUTC=[DateTime]::UtcNow.ToString('o'); exitCode=$status }
    Save-Json (Join-Path $stage 'build-result.json') $record
    $builds += $record
    Save-Json (Join-Path $outputPath 'builds.json') $builds
    if ($status -ne 0) { Get-Content -LiteralPath (Join-Path $stage 'build.log') -Tail 12; throw "Build failed: $($row[2])" }
    Write-Output ('R0_BUILD_PASS ' + $row[2])
}
Write-Output ('R0_BASELINE_BUILDS_READY ' + $outputPath)
