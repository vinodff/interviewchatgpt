' Runs the latest InterviewWin desktop app (from source) against this folder's website code, before it is
' deployed, with NO console windows: nothing extra shows on screen, in screen shares or in recordings.
'   1) starts the website on http://127.0.0.1:3001 (hidden), unless it is already running
'   2) opens the desktop app pointed at it
'   3) when you close the app, stops the website it started
' Output goes to local-test-logs\website.log and local-test-logs\desktop-app.log. Safe to delete this file.
Option Explicit

Const SITE_URL = "http://127.0.0.1:3001/desktop"
Const TITLE = "InterviewWin (local test)"

Dim shell, fso, root, logDir, siteLog, appLog, startedSite, waited
Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
root = fso.GetParentFolderName(WScript.ScriptFullName)
logDir = root & "\local-test-logs"
If Not fso.FolderExists(logDir) Then fso.CreateFolder logDir
siteLog = logDir & "\website.log"
appLog = logDir & "\desktop-app.log"

' True when the local website answers. The first request compiles the page, so it may take a while.
Function SiteReady()
  Dim http
  SiteReady = False
  On Error Resume Next
  Set http = CreateObject("MSXML2.ServerXMLHTTP.6.0")
  http.setTimeouts 2000, 2000, 10000, 120000
  http.open "GET", SITE_URL, False
  http.send
  If Err.Number = 0 Then
    If http.status = 200 Then SiteReady = True
  End If
  Err.Clear
  On Error GoTo 0
End Function

' Stop the website this script started: the process listening on port 3001 and the hidden window it runs in.
Sub StopSite()
  shell.Run "powershell -NoProfile -ExecutionPolicy Bypass -Command ""$c = Get-NetTCPConnection -LocalPort 3001 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1; " & _
    "if ($c) { $p = Get-CimInstance Win32_Process -Filter ('ProcessId=' + $c.OwningProcess); " & _
    "while ($p) { $up = Get-CimInstance Win32_Process -Filter ('ProcessId=' + $p.ParentProcessId) -ErrorAction SilentlyContinue; " & _
    "if ($up -and @('node.exe','cmd.exe') -contains $up.Name) { $p = $up } else { break } }; " & _
    "if ($p) { taskkill /f /t /pid $p.ProcessId | Out-Null } }""", 0, True
End Sub

' The installed app would be a second InterviewWin on screen; close it (it can be reopened any time).
shell.Run "cmd /c taskkill /im InterviewWin.exe >nul 2>&1", 0, True

startedSite = False
If Not SiteReady() Then
  shell.Run "cmd /c cd /d """ & root & "\frontend"" && npm run dev -- --port 3001 > """ & siteLog & """ 2>&1", 0, False
  startedSite = True
  waited = 0
  Do While Not SiteReady()
    WScript.Sleep 2000
    waited = waited + 2
    If waited > 300 Then
      StopSite
      MsgBox "The local website did not start within 5 minutes." & vbCrLf & "Details: " & siteLog, vbExclamation, TITLE
      WScript.Quit 1
    End If
  Loop
End If

' Waits here until the app is closed.
shell.Run "cmd /c cd /d """ & root & "\desktop"" && npm run dev > """ & appLog & """ 2>&1", 0, True

If startedSite Then StopSite
