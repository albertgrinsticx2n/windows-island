[Console]::InputEncoding = [System.Text.Encoding]::UTF8
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = 'SilentlyContinue'

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

# Load pre-compiled LiquidWinHost.dll directly (ZERO Add-Type / ZERO csc.exe console flash!)
$dllPath = $env:LIQUID_HOST_DLL
if ($dllPath -and (Test-Path -LiteralPath $dllPath)) {
  [System.Reflection.Assembly]::LoadFrom($dllPath) | Out-Null
} else {
  $csPath = Join-Path $PSScriptRoot 'LiquidWinHost.cs'
  if (Test-Path -LiteralPath $csPath) {
    Add-Type -ReferencedAssemblies System.Drawing -Path $csPath
  }
}

$script:WinRtReady = $false
$script:AsTaskGeneric = $null
function Ensure-WinRt {
  if ($script:WinRtReady) { return $true }
  try {
    Add-Type -AssemblyName System.Runtime.WindowsRuntime
    $script:AsTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
      $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
    })[0]
    [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType=WindowsRuntime] | Out-Null
    $script:WinRtReady = $true
    return $true
  } catch {
    return $false
  }
}

function Await-WinRt($WinRtTask, $ResultType) {
  $asTask = $script:AsTaskGeneric.MakeGenericMethod($ResultType)
  $netTask = $asTask.Invoke($null, @($WinRtTask))
  if (-not $netTask.Wait(1500)) { return $null }
  return $netTask.Result
}

function Get-SmtcJson {
  if (-not (Ensure-WinRt)) { return $null }
  try {
    $mgr = Await-WinRt ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
    if ($null -eq $mgr) { return $null }
    $session = $mgr.GetCurrentSession()
    if ($null -eq $session) { return $null }
    $props = Await-WinRt ($session.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
    if ($null -eq $props -or [string]::IsNullOrWhiteSpace($props.Title)) { return $null }
    $pb = $session.GetPlaybackInfo()
    $tl = $session.GetTimelineProperties()
    $isPlaying = ($null -ne $pb -and $pb.PlaybackStatus.ToString() -eq 'Playing')
    $pos = if ($null -ne $tl) { [Math]::Max(0, $tl.Position.TotalSeconds) } else { 0 }
    $dur = if ($null -ne $tl) { [Math]::Max(0, $tl.EndTime.TotalSeconds) } else { 0 }
    return @{
      title = [string]$props.Title
      artist = [string]$props.Artist
      album = [string]$props.AlbumTitle
      isPlaying = [bool]$isPlaying
      positionSec = [Math]::Round($pos, 2)
      durationSec = [Math]::Round($dur, 2)
      sourceApp = [string]$session.SourceAppUserModelId
    }
  } catch {
    return $null
  }
}

# Release initial startup CLR memory back to Windows immediately
[LiquidWinHost]::TrimWorkingSet()

[Console]::Out.WriteLine('{"ready":true}')
[Console]::Out.Flush()

$script:CmdCounter = 0

while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line) { break }
  if ([string]::IsNullOrWhiteSpace($line)) { continue }

  $id = 0
  try {
    $req = $line | ConvertFrom-Json
    $id = $req.id
    $cmd = [string]$req.cmd
    $data = $null

    switch ($cmd) {
      'windows' {
        $exPid = if ($req.excludePid) { [int]$req.excludePid } else { 0 }
        $wins = [LiquidWinHost]::ListVisibleWindows($exPid)
        $arr = @()
        foreach ($w in $wins) {
          $arr += @{
            id = $w.id; pid = $w.pid; title = $w.title; processName = $w.processName;
            displayName = $w.displayName; exePath = $w.exePath; iconDataUrl = $w.iconDataUrl;
            isActive = $w.isActive; isMinimized = $w.isMinimized;
            isMaximized = $w.isMaximized; isTopMost = $w.isTopMost; memoryMb = $w.memoryMb
          }
        }
        $data = $arr
      }
      'processes' {
        $exPid = if ($req.excludePid) { [int]$req.excludePid } else { 0 }
        $procs = [LiquidWinHost]::ListTopUserProcesses($exPid)
        $arr = @()
        foreach ($p in $procs) {
          $arr += @{
            pid = $p.pid; name = $p.name; displayName = $p.displayName;
            exePath = $p.exePath; iconDataUrl = $p.iconDataUrl; windowTitle = $p.windowTitle;
            memoryMb = $p.memoryMb; instanceCount = $p.instanceCount; hasWindow = $p.hasWindow
          }
        }
        $data = $arr
      }
      'window_action' {
        $data = [LiquidWinHost]::WindowAction([long]$req.hwnd, [string]$req.action)
      }
      'kill_process' {
        $data = [LiquidWinHost]::KillProcessById([int]$req.pid)
      }
      'kill_process_group' {
        $exPid = if ($req.excludePid) { [int]$req.excludePid } else { 0 }
        $data = [LiquidWinHost]::KillProcessGroup([string]$req.name, $exPid)
      }
      'battery_audio' {
        $ps = [System.Windows.Forms.SystemInformation]::PowerStatus
        $hasBattery = ($ps.BatteryChargeStatus -band [System.Windows.Forms.BatteryChargeStatus]::NoSystemBattery) -eq 0
        $batPct = if ($hasBattery) { [int][Math]::Round($ps.BatteryLifePercent * 100) } else { $null }
        $charging = ($ps.PowerLineStatus -eq [System.Windows.Forms.PowerLineStatus]::Online)
        $data = @{
          batteryPercent = $batPct
          isCharging = $charging
          volumePercent = [LiquidWinHost]::GetVolumePercent()
          isMuted = [LiquidWinHost]::GetMuted()
        }
      }
      'set_volume' {
        [LiquidWinHost]::SetVolumePercent([int]$req.percent)
        $data = $true
      }
      'toggle_mute' {
        $data = [LiquidWinHost]::ToggleMute()
      }
      'focus' {
        [LiquidWinHost]::FocusHwnd([long]$req.hwnd)
        $data = $true
      }
      'taskbar' {
        [LiquidWinHost]::SetTaskbarVisible([bool]$req.visible)
        $data = $true
      }
      'show_desktop' {
        $sh = New-Object -ComObject Shell.Application
        $sh.ToggleDesktop()
        [System.Runtime.InteropServices.Marshal]::ReleaseComObject($sh) | Out-Null
        $data = $true
      }
      'power' {
        if ($req.action -eq 'lock') {
          [LiquidWinHost]::LockWorkStation() | Out-Null
        } elseif ($req.action -eq 'sleep') {
          [System.Windows.Forms.Application]::SetSuspendState([System.Windows.Forms.PowerState]::Suspend, $false, $false) | Out-Null
        }
        $data = $true
      }
      'media' {
        $data = Get-SmtcJson
      }
      'media_control' {
        $act = [string]$req.action
        $vk = if ($act -eq 'next') { 0xB0 } elseif ($act -eq 'previous') { 0xB1 } else { 0xB3 }
        [LiquidWinHost]::TapKey([byte]$vk)
        $data = $true
      }
      'start_apps' {
        $list = @()
        try {
          foreach ($a in (Get-StartApps)) {
            if ($a.Name -and $a.AppID) {
              $list += @{ name = [string]$a.Name; appId = [string]$a.AppID }
            }
          }
        } catch { }
        $data = $list
        [LiquidWinHost]::TrimWorkingSet()
      }
      'extract_icons' {
        $map = @{}
        if ($req.paths) {
          foreach ($fp in $req.paths) {
            $s = [string]$fp
            if ($s) {
              $ico = [LiquidWinHost]::ExtractIconForPath($s)
              if ($ico) { $map[$s] = $ico }
            }
          }
        }
        $data = $map
      }
      'system_search' {
        $q = ([string]$req.query).Replace("'", "''").Replace("%", "").Replace("[", "").Trim()
        $limit = if ($req.limit) { [Math]::Min(24, [int]$req.limit) } else { 18 }
        $rows = @()
        if ($q.Length -ge 2) {
          $conn = $null
          $rs = $null
          try {
            $conn = New-Object -ComObject ADODB.Connection
            $conn.Open("Provider=Search.CollatorDSO;Extended Properties='Application=Windows';")
            $sql = "SELECT TOP $limit System.ItemName, System.ItemPathDisplay, System.ItemType, System.Size FROM SystemIndex WHERE System.ItemName LIKE '%$q%' AND System.ItemName <> 'desktop.ini'"
            $rs = $conn.Execute($sql)
            while (-not $rs.EOF) {
              $itemName = [string]$rs.Fields.Item("System.ItemName").Value
              $itemPath = [string]$rs.Fields.Item("System.ItemPathDisplay").Value
              $itemType = [string]$rs.Fields.Item("System.ItemType").Value
              $itemSize = $rs.Fields.Item("System.Size").Value
              if ($itemName -and $itemPath) {
                $rows += @{
                  name = $itemName
                  path = $itemPath
                  itemType = $itemType
                  size = if ($null -ne $itemSize) { [long]$itemSize } else { 0 }
                }
              }
              $rs.MoveNext()
            }
          } catch { }
          finally {
            if ($rs) { try { $rs.Close(); [System.Runtime.InteropServices.Marshal]::ReleaseComObject($rs) | Out-Null } catch { } }
            if ($conn) { try { $conn.Close(); [System.Runtime.InteropServices.Marshal]::ReleaseComObject($conn) | Out-Null } catch { } }
          }
        }
        $data = $rows
      }
      default {
        $data = $null
      }
    }

    $resp = @{ id = $id; ok = $true; data = $data } | ConvertTo-Json -Compress -Depth 6
    [Console]::Out.WriteLine($resp)
    [Console]::Out.Flush()

    $script:CmdCounter++
    if (($script:CmdCounter % 40) -eq 0) {
      [LiquidWinHost]::TrimWorkingSet()
    }
  } catch {
    $errResp = @{ id = $id; ok = $false; error = $_.Exception.Message } | ConvertTo-Json -Compress
    [Console]::Out.WriteLine($errResp)
    [Console]::Out.Flush()
  }
}
