param([switch]$Test)
$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
[void][IO.Directory]::CreateDirectory("$PSScriptRoot\build")
if (!(Test-Path build/webview.zip)) {
    Invoke-WebRequest 'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.2903.40/microsoft.web.webview2.1.0.2903.40.nupkg' -OutFile build/webview.zip
}
if ((Get-FileHash build/webview.zip).Hash -ne 'EF128016DD1E51C59178C827ED5B8AA3322C57AFA8675D930F8109505542AD74') {throw 'SDK checksum mismatch'}
if (!(Test-Path build/sdk/LICENSE.txt)) { Expand-Archive build/webview.zip build/sdk -Force }
# PDF.js нужен только при сборке. В приложении оба модуля загружаются из ресурсов exe.
$pdf = 'build/pdfjs'
$files = @{
    'build/pdf.min.mjs'='2221020EA508479DCC1221F36F2731656339230097C69BA1F78802832C0AD685'
    'build/pdf.worker.min.mjs'='51A2FD1EA47F1A9B0814E65E0C336C739C54957795EE774E8F93CB81E8028DD1'
    'LICENSE'='0D542E0C8804E39AA7F37EB00DA5A762149DC682D7829451287E11B938E94594'
}
if ($files.Keys | Where-Object { !(Test-Path "$pdf/$_") }) {
    [void][IO.Directory]::CreateDirectory("$PSScriptRoot/$pdf/build")
    $local = ($env:NODE_PATH -split ';' | Where-Object { $_ -and (Test-Path "$_/pdfjs-dist/build/pdf.min.mjs") } | Select-Object -First 1)
    if ($local -and (Get-FileHash "$local/pdfjs-dist/build/pdf.min.mjs").Hash -eq $files['build/pdf.min.mjs']) {
        foreach ($name in $files.Keys) { Copy-Item "$local/pdfjs-dist/$name" "$pdf/$name" }
    } else {
        Invoke-WebRequest 'https://registry.npmjs.org/pdfjs-dist/-/pdfjs-dist-5.6.205.tgz' -OutFile build/pdfjs.tgz
        & tar.exe -xzf build/pdfjs.tgz -C $pdf --strip-components 1 package/build/pdf.min.mjs package/build/pdf.worker.min.mjs package/LICENSE
        if ($LASTEXITCODE) {throw 'Cannot extract PDF.js'}
    }
}
foreach ($name in $files.Keys) {
    if ((Get-FileHash "$pdf/$name").Hash -ne $files[$name]) { throw "PDF.js checksum mismatch: $name" }
}
$lib='build/sdk/lib/net462'
$flags=@('/nologo','/platform:x64','/target:winexe','/optimize+','/codepage:65001','/win32icon:src/ritm.ico','/resource:src/app.html,app','/resource:CHANGELOG.md,changes','/resource:build/sdk/runtimes/win-x64/native/WebView2Loader.dll,Loader')
$flags+="/resource:src/statement.mjs,statement.mjs"
foreach ($module in 'pdf.min.mjs','pdf.worker.min.mjs') { $flags+="/resource:$pdf/build/$module,$module" }
foreach ($component in 'Core','WinForms'){
    $name="Microsoft.Web.WebView2.$component"
    $flags+="/reference:$lib/$name.dll"
    $flags+="/resource:$lib/$name.dll,$name"
}
if ($Test) { $flags+=@('/define:TEST','/out:build/Test.exe','/resource:tests/native.js,test','/resource:tests/sample.cjs,sample') }
else {
    $dist = "build\portable"
    [void][IO.Directory]::CreateDirectory("$PSScriptRoot\$dist\licenses")
    Copy-Item src/WebView2-*.txt -Destination "$dist\licenses"
    Copy-Item "$pdf/LICENSE" -Destination "$dist\licenses\PDF.js-LICENSE.txt"
    $flags+="/out:$dist\Ritm.exe"
}
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /utf8output @flags src\Ritm.cs
if ($LASTEXITCODE) {throw 'Compilation failed'}
