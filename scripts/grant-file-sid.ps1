# grant-file-sid.ps1 - explicitly grant the S-1-4 write SID on ONE existing file.
param(
  [Parameter(Mandatory = $true)][string]$File,
  [Parameter(Mandatory = $true)][string]$Sid
)
$sid = New-Object System.Security.Principal.SecurityIdentifier($Sid)
$acl = Get-Acl -Path $File
$rule = New-Object System.Security.AccessControl.FileSystemAccessRule($sid, 'Write,Delete', 'None', 'None', 'Allow')
$acl.AddAccessRule($rule)
Set-Acl -Path $File -AclObject $acl
Write-Output "GRANTED file=$File sid=$Sid"
