' Task Scheduler entry point: runs collect-local.cmd without showing a window.
Set fso = CreateObject("Scripting.FileSystemObject")
dir = fso.GetParentFolderName(WScript.ScriptFullName)
CreateObject("WScript.Shell").Run """" & dir & "\collect-local.cmd""", 0, True
