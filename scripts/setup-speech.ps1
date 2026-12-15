$ErrorActionPreference='Stop'
Set-Location (Join-Path $PSScriptRoot '..')
New-Item -ItemType Directory -Force runtime/whisper | Out-Null
function Get-VerifiedSpeechFile($url,$name,$hash){
  curl.exe --retry 2 -fsSL $url -o "$name.part"
  if($LASTEXITCODE -or (Get-FileHash "$name.part").Hash -ne $hash){throw 'Speech download failed integrity check'}
  Move-Item -LiteralPath "$name.part" -Destination $name -Force
}
Get-VerifiedSpeechFile https://github.com/ggml-org/whisper.cpp/releases/download/b5907/whisper-bin-x64.zip runtime/whisper.zip ecca07b277d943e9b9f4712856a144b857271a6b333104e511e1988e80db582b
Expand-Archive runtime/whisper.zip runtime/whisper -Force
Get-VerifiedSpeechFile https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.en.bin runtime/whisper/small.en.bin c6138d6d58ecc8322097e0f987c32f1be8bb0a18532a3f88f734d1bbf9c41e5d
