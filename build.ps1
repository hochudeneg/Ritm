param([switch]$Test)
$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
[void][IO.Directory]::CreateDirectory("$PSScriptRoot\build")
if (!(Test-Path build/webview.zip)) {
    Invoke-WebRequest 'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.2903.40/microsoft.web.webview2.1.0.2903.40.nupkg' -OutFile build/webview.zip
}
if ((Get-FileHash build/webview.zip).Hash -ne 'EF128016DD1E51C59178C827ED5B8AA3322C57AFA8675D930F8109505542AD74') {throw 'SDK checksum mismatch'}
if (!(Test-Path build/sdk/LICENSE.txt)) { Expand-Archive build/webview.zip build/sdk -Force }
$lib='build/sdk/lib/net462'
$flags=@('/nologo','/platform:x64','/target:winexe','/optimize+','/codepage:65001','/win32icon:src/ritm.ico','/resource:src/app.html,app','/resource:CHANGELOG.md,changes','/resource:build/sdk/runtimes/win-x64/native/WebView2Loader.dll,Loader')
foreach ($component in 'Core','WinForms'){
    $name="Microsoft.Web.WebView2.$component"
    $flags+="/reference:$lib/$name.dll"
    $flags+="/resource:$lib/$name.dll,$name"
}
if ($Test) { $flags+=@('/define:TEST','/out:build/Test.exe','/resource:tests/native.js,test') }
else {
    $dist = "build\portable"
    [void][IO.Directory]::CreateDirectory("$PSScriptRoot\$dist\licenses")
    Copy-Item src/WebView2-*.txt -Destination "$dist\licenses"
    $flags+="/out:$dist\Ritm.exe"
}
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /utf8output @flags src\Ritm.cs
if ($LASTEXITCODE) {throw 'Compilation failed'}
