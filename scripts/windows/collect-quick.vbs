' Task Scheduler entry point: runs collect-quick.cmd without showing a window.
Set fso = CreateObject("Scripting.FileSystemObject")
dir = fso.GetParentFolderName(WScript.ScriptFullName)
CreateObject("WScript.Shell").Run """" & dir & "\collect-quick.cmd""", 0, True
