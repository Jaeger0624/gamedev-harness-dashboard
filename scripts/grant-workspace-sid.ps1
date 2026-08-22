# grant-workspace-sid.ps1 - grant the current dsh workspace S-1-4 write SID to a target dir tree.
# Purpose: the dsh host process runs with a restricted token that only honors the
# workspace S-1-4 write SID; adding that same ACE to the harness dir lets the host
# write the global skeleton. MUST run under an independent token (scheduled task).
param(
  [Parameter(Mandatory = $true)][string]$Target,
  [string]$WorkspaceRoot = 'E:\Vibe-Projects\GameDev-Skeleton'
)
$sidValue = (Get-Acl $WorkspaceRoot).Access |
  Where-Object { $_.IdentityReference.Value -like 'S-1-4-*' } |
  Select-Object -First 1 -ExpandProperty IdentityReference
if (-not $sidValue) { Write-Output "NO_SID in $WorkspaceRoot"; exit 1 }
$sid = New-Object System.Security.Principal.SecurityIdentifier($sidValue.Value)
$acl = Get-Acl -Path $Target
$rule = New-Object System.Security.AccessControl.FileSystemAccessRule(
  $sid, 'Write,Delete,DeleteSubdirectoriesAndFiles',
  'ContainerInherit,ObjectInherit', 'None', 'Allow')
$acl.AddAccessRule($rule)
Set-Acl -Path $Target -AclObject $acl
Write-Output "GRANTED sid=$($sidValue.Value) target=$Target"
