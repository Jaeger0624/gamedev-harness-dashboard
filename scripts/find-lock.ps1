# Find processes holding an exclusive handle on a given file (Restart Manager).
param([Parameter(Mandatory = $true)][string]$Path)
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class RmProbe {
  [StructLayout(LayoutKind.Sequential)]
  public struct RM_UNIQUE_PROCESS { public int dwProcessId; public System.Runtime.InteropServices.ComTypes.FILETIME ProcessStartTime; }
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public struct RM_PROCESS_INFO {
    public RM_UNIQUE_PROCESS Process;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 256)] public string strAppName;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 64)] public string strServiceShortName;
    public int ApplicationType; public uint AppStatus; public uint TSSessionId; public bool bRestartable;
  }
  [DllImport("rstrtmgr.dll", CharSet = CharSet.Unicode)] public static extern int RmStartSession(out uint handle, int flags, string key);
  [DllImport("rstrtmgr.dll")] public static extern int RmEndSession(uint handle);
  [DllImport("rstrtmgr.dll", CharSet = CharSet.Unicode)] public static extern int RmRegisterResources(uint handle, uint nFiles, string[] files, uint nApps, int[] apps, uint nServices, string[] services);
  [DllImport("rstrtmgr.dll")] public static extern int RmGetList(uint handle, out uint nProcInfoNeeded, ref uint nProcInfo, [In, Out] RM_PROCESS_INFO[] rgAffectedApps, ref uint rebootReasons);
}
"@
$key = [Guid]::NewGuid().ToString()
$handle = 0
$code = [RmProbe]::RmStartSession([ref]$handle, 0, $key)
if ($code -ne 0) { Write-Output "RmStartSession failed: $code"; exit 1 }
try {
  $files = @($Path)
  $code = [RmProbe]::RmRegisterResources($handle, [uint32]$files.Length, $files, 0, $null, 0, $null)
  if ($code -ne 0) { Write-Output "RmRegisterResources failed: $code"; exit 1 }
  $needed = 0
  $count = 0
  $reboot = 0
  $code = [RmProbe]::RmGetList($handle, [ref]$needed, [ref]$count, $null, [ref]$reboot)
  if ($needed -eq 0) { Write-Output "NO_HOLDERS: $Path"; exit 0 }
  $infos = New-Object RmProbe+RM_PROCESS_INFO[] $needed
  $count = $needed
  $code = [RmProbe]::RmGetList($handle, [ref]$needed, [ref]$count, $infos, [ref]$reboot)
  for ($i = 0; $i -lt $count; $i++) {
    $p = $infos[$i]
    $proc = Get-Process -Id $p.Process.dwProcessId -ErrorAction SilentlyContinue
    Write-Output ("HOLDER pid={0} name={1} app={2}" -f $p.Process.dwProcessId, $proc.ProcessName, $p.strAppName)
  }
} finally {
  [RmProbe]::RmEndSession($handle) | Out-Null
}
