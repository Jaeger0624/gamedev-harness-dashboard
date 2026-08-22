# grant-tree.ps1 - recursively grant an arbitrary SID write access using raw .NET ACL APIs.
# Works for custom S-1-4 SIDs that PowerShell's AddAccessRule refuses to map.
param(
  [Parameter(Mandatory = $true)][string]$Root,
  [Parameter(Mandatory = $true)][string]$Sid
)
Add-Type -TypeDefinition @"
using System;
using System.IO;
using System.Security.AccessControl;
using System.Security.Principal;
public static class AclRaw {
  public static int Grant(string path, string sid) {
    var identity = new SecurityIdentifier(sid);
    var rights = FileSystemRights.WriteData | FileSystemRights.AppendData |
      FileSystemRights.Delete | FileSystemRights.DeleteSubdirectoriesAndFiles;
    // Directories take inheritance flags; plain files must use None.
    var rule = Directory.Exists(path)
      ? new FileSystemAccessRule(identity, rights,
          InheritanceFlags.ContainerInherit | InheritanceFlags.ObjectInherit,
          PropagationFlags.None, AccessControlType.Allow)
      : new FileSystemAccessRule(identity, rights,
          InheritanceFlags.None, PropagationFlags.None, AccessControlType.Allow);
    if (Directory.Exists(path)) {
      var acl = Directory.GetAccessControl(path);
      acl.AddAccessRule(rule);
      Directory.SetAccessControl(path, acl);
    } else if (File.Exists(path)) {
      var acl = File.GetAccessControl(path);
      acl.AddAccessRule(rule);
      File.SetAccessControl(path, acl);
    } else {
      return -1;
    }
    return 0;
  }
}
"@
$ok = 0; $fail = 0
foreach ($item in Get-ChildItem -Path $Root -Recurse -Force -ErrorAction SilentlyContinue) {
  $code = [AclRaw]::Grant($item.FullName, $Sid)
  if ($code -eq 0) { $ok++ } else { $fail++ }
}
$code = [AclRaw]::Grant($Root, $Sid)
if ($code -eq 0) { $ok++ } else { $fail++ }
Write-Output "DONE ok=$ok fail=$fail root=$Root"
